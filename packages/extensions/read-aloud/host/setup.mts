/**
 * Setting Pocket up on a person's tap: the program, the model and a voice, downloaded from where their makers
 * publish them, each checked against its pinned size and sha256, then one spoken sentence as proof.
 *
 * Nothing starts itself: only `start` begins work, a failure is a sentence that stands until the next tap, and a
 * daemon that was restarted in the middle waits for a tap too. What is finished stays and is not fetched again.
 * ONE job at a time; a tap while it runs joins it, and adds its voice when it named another one.
 *
 * "It has spoken" is a file beside the program, named after the model it spoke with. Without it a program this
 * processor cannot run would look ready after a restart, because its files are all there.
 */
import { join } from "node:path";
import { rm, writeFile } from "node:fs/promises";
import type { PinnedFile, PocketVoice } from "../shared/voices.mjs";
import type { SetupState } from "../shared/wire.mjs";
import { diskRefusal, downloadVerified, freeBytes, hasFile, modelPath, privateDir, programDir, programPath, sweepUnpinned, unpackProgram, voicePath, type Layout } from "./files.mjs";
import type { PocketFiles } from "./pocket.mjs";
import type { Programs } from "./proc.mjs";
import { Refusal, sentenceOf } from "./refusal.mjs";

export interface Catalogue extends PocketFiles { readonly voices: readonly PocketVoice[] }

export interface Installed {
  readonly program: boolean;
  readonly model: boolean;
  readonly tokenizer: boolean;
  /** Has this program spoken once with this model here? */
  readonly spoke: boolean;
  readonly voices: readonly string[];
}

const spokePath = (l: Layout, c: PocketFiles): string => join(programDir(l, c.program), `spoke.${c.model.sha256.slice(0, 8)}`);

/** Read off the disk, by name and size. Runs nothing. */
export async function installed(l: Layout, c: Catalogue): Promise<Installed> {
  const [program, model, tokenizer, spoke, ...voices] = await Promise.all([
    hasFile(programPath(l, c.program)), hasFile(modelPath(l, c.model), c.model.bytes), hasFile(modelPath(l, c.tokenizer), c.tokenizer.bytes), hasFile(spokePath(l, c)),
    ...c.voices.map((v) => hasFile(voicePath(l, v), v.bytes)),
  ]);
  return { program: program!, model: model!, tokenizer: tokenizer!, spoke: spoke!, voices: c.voices.filter((_, i) => voices[i]).map((v) => v.id) };
}

interface Need { readonly file: PinnedFile; readonly label: string; readonly kind: "program" | "model" | "voice" }

/** What is still to fetch for these voices, the small ones first so that a wrong start shows early. */
export function needs(have: Installed, c: Catalogue, voices: Iterable<string>): Need[] {
  const out: Need[] = [];
  if (!have.program) out.push({ file: c.program, label: "the program", kind: "program" });
  if (!have.tokenizer) out.push({ file: c.tokenizer, label: "the word list", kind: "model" });
  for (const id of voices) {
    const v = c.voices.find((x) => x.id === id);
    if (v && !have.voices.includes(id)) out.push({ file: v, label: `${v.name}'s voice`, kind: "voice" });
  }
  if (!have.model) out.push({ file: c.model, label: "the English model", kind: "model" });
  return out;
}
export const needBytes = (list: readonly Need[]): number => list.reduce((n, x) => n + x.file.bytes, 0);

/** Room the unpacked program and its archive take beside each other: about three times the archive. */
const diskNeed = (list: readonly Need[]): number => needBytes(list) + list.filter((n) => n.kind === "program").reduce((n, x) => n + 3 * x.file.bytes, 0);

export interface SetupDeps {
  readonly layout: Layout;
  readonly catalogue: Catalogue;
  readonly programs: Programs;
  /** Say one short sentence with this voice; rejects with a sentence when it cannot. */
  prove(voice: PocketVoice, signal: AbortSignal): Promise<void>;
  /** The state moved: `now` for a change of state, else one more bit of progress. */
  changed(now: boolean): void;
  log(m: string): void;
  free?(path: string): Promise<number>;
  readonly idleMs?: number;
}

export interface Setup {
  /** A tap. Begins the job, or joins the one that runs. `total` is what is known to be needed at this moment. */
  start(voice: string, total: number): void;
  state(): SetupState;
  running(): boolean;
  /** Forget a failure: what it was about has been removed. */
  clear(): void;
  /** End the job: the extension went off, or the daemon is exiting. */
  stop(): void;
}

export function createSetup(d: SetupDeps): Setup {
  const { layout: l, catalogue: c } = d;
  let state: SetupState = { state: "idle" };
  let job: { wanted: Set<string>; stop: AbortController } | null = null;
  const set = (s: SetupState, now = true) => { state = s; d.changed(now); };

  const fetchOne = async (n: Need, signal: AbortSignal, onProgress: (done: number) => void): Promise<void> => {
    const dest = n.kind === "program" ? join(l.tmp, `${n.file.sha256.slice(0, 16)}.tar.gz`) : n.kind === "voice" ? voicePath(l, n.file) : modelPath(l, n.file);
    await downloadVerified({ file: n.file, dest, tmp: l.tmp, signal, onProgress, ...(d.idleMs ? { idleMs: d.idleMs } : {}) });
    if (n.kind !== "program") return;
    try { await unpackProgram(d.programs, dest, n.file, l, signal); } finally { await rm(dest, { force: true }); }
  };

  const work = async (mine: NonNullable<typeof job>): Promise<void> => {
    const { signal } = mine.stop;
    const known = [spokePath(l, c), programDir(l, c.program), modelPath(l, c.model), modelPath(l, c.tokenizer), join(l.model, "pocket.yaml"), ...c.voices.map((v) => voicePath(l, v))];
    await privateDir(l.root);
    await sweepUnpinned(l, new Set(known));
    let fetched = 0;
    for (;;) {
      if (signal.aborted) throw new Refusal("The set-up was stopped.");
      const have = await installed(l, c);
      const todo = needs(have, c, mine.wanted), total = fetched + needBytes(todo), one = todo[0];
      if (!one) {
        // Together with the look at `wanted`: a tap from here on starts a job of its own.
        if (have.spoke) { job = null; return; }
        const voice = c.voices.find((v) => mine.wanted.has(v.id))!;
        set({ state: "running", label: "a first sentence, to check that it speaks", doneBytes: total, totalBytes: total });
        try { await d.prove(voice, signal); }
        catch (e) { throw new Refusal(`Everything is downloaded, but the voice could not speak on this desktop yet. ${sentenceOf(e)}`); }
        await writeFile(spokePath(l, c), "Pocket has spoken on this desktop with this model.\n", { mode: 0o600 });
        continue;
      }
      // Asked again before each file: other programs write to this disk too.
      const refusal = diskRefusal(await (d.free ?? freeBytes)(l.root), diskNeed(todo));
      if (refusal) throw new Refusal(refusal);
      const base = fetched;
      // A second tap may add a voice while this file comes in; the total then grows with it.
      const at = (done: number): SetupState => ({ state: "running", label: one.label, doneBytes: base + done, totalBytes: base + needBytes(needs(have, c, mine.wanted)) });
      set(at(0));
      await fetchOne(one, signal, (done) => set(at(done), false));
      fetched += one.file.bytes;
    }
  };

  return {
    start(voice, total) {
      if (job) { job.wanted.add(voice); return; }
      const mine = { wanted: new Set([voice]), stop: new AbortController() };
      job = mine;
      set({ state: "running", label: "getting ready", doneBytes: 0, totalBytes: total });
      void work(mine).then(() => ({ state: "idle" }) as const, (e: unknown) => ({ state: "failed", why: sentenceOf(e) }) as const).then((end) => {
        if (job && job !== mine) return;
        job = null;
        if (end.state === "failed" && !mine.stop.signal.aborted) d.log(`the set-up stopped: ${end.why}`);
        set(end);
      });
    },
    state: () => state,
    running: () => job !== null,
    clear() { if (!job) state = { state: "idle" }; },
    stop() { job?.stop.abort(); },
  };
}
