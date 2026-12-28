/**
 * The two methods for another extension on this desktop (`ReadAloudInProcess` in `shared/wire.mts`): `render`, many
 * lines into one sound file, and `prepare`, the lines there are to say about one turn. A phone is refused both.
 *
 * `render` takes the voice one piece at a time and behind every ask of a person (`queue.behind`), so a reading on a
 * phone waits for one piece at most. Renders run side by side, their pieces taking turns, `MAX_RENDERS` at most. It
 * keeps the samples in memory and writes once, at the end: a file beside `out`, renamed. A render that is stopped
 * (its `signal`, or the extension going off) or fails leaves nothing.
 */
import { randomBytes } from "node:crypto";
import { lstat, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import type { PluginCaller } from "@waterplane/shared";
import { answerOf, answerText, closingQuestion, looksEnglish } from "../shared/answer.mjs";
import { plainSegments, spokenWords, toSegments } from "../shared/segments.mjs";
import type { PocketVoice } from "../shared/voices.mjs";
import { GIST_MIN_WORDS, RENDER_MAX_CHARS, RENDER_MAX_LINES, type ReadAloudInProcess, type ReadAloudMethods, type RenderLine, type Segment, type ServerVoice } from "../shared/wire.mjs";
import type { ConfigStore } from "./config.mjs";
import type { Encoder } from "./encode.mjs";
import type { ClipQueue } from "./queue.mjs";
import { Refusal } from "./refusal.mjs";
import { trimEdges, writeWav, type Sound } from "./wav.mjs";

export const OFF = "Read aloud was switched off on this desktop.";
const LINE_GAP_MS = 250, LINE_GAP_MAX_MS = 10_000;
const MAX_RENDERS = 4;
const STOPPED = "The sound file was stopped before it was finished.";

type Render = ReadAloudInProcess["render"];
type Prepare = ReadAloudInProcess["prepare"];

export interface Deps {
  readonly dataDir: string;
  readonly config: Pick<ConfigStore, "get">;
  readonly queue: ClipQueue;
  readonly encoder: Encoder;
  readonly voices: readonly PocketVoice[];
  /** Aborted when the extension goes off. */
  readonly signal: AbortSignal;
  /** Throws while the voice's files are being removed. */
  available(): void;
  knownVoice(id: unknown): PocketVoice;
  /** Why Pocket cannot speak with one of these voices, or null. */
  why(voiceIds: readonly string[]): Promise<string | null>;
  pocket(voice: PocketVoice, text: string, signal: AbortSignal): Promise<Sound>;
  server(server: ServerVoice, text: string, o: { signal: AbortSignal }): Promise<Sound>;
  reword(args: ReadAloudMethods["reword"]["args"], caller: PluginCaller): Promise<ReadAloudMethods["reword"]["result"]>;
}

const fields = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;

function inProcessOnly(caller: PluginCaller | undefined): void {
  if (!caller || caller.kind !== "unknown" || caller.deviceId || caller.deviceName) {
    throw new Refusal("Only another extension on this desktop can ask read aloud for that, not a phone or a browser.");
  }
}

function linesOf(v: unknown): RenderLine[] {
  if (!Array.isArray(v) || !v.length) throw new Refusal("There are no lines to say.");
  if (v.length > RENDER_MAX_LINES) throw new Refusal(`One sound file is made of at most ${RENDER_MAX_LINES} lines; this has ${v.length}.`);
  let chars = 0;
  const out = v.map((raw, i): RenderLine => {
    const { text, voice, gapMs } = fields(raw);
    if (typeof text !== "string") throw new Refusal(`Line ${i + 1} has no text.`);
    if (voice !== undefined && typeof voice !== "string") throw new Refusal(`Line ${i + 1} names no voice that can be read.`);
    if (gapMs !== undefined && (typeof gapMs !== "number" || !(gapMs >= 0 && gapMs <= LINE_GAP_MAX_MS))) {
      throw new Refusal(`The pause after line ${i + 1} has to be between 0 and ${LINE_GAP_MAX_MS} ms.`);
    }
    chars += text.length;
    return { text, ...(voice === undefined ? {} : { voice }), ...(gapMs === undefined ? {} : { gapMs }) };
  });
  if (chars > RENDER_MAX_CHARS) throw new Refusal(`One sound file is made of at most ${RENDER_MAX_CHARS.toLocaleString("en-US")} characters; these lines have more.`);
  return out;
}

const OUTSIDE = "The sound file can only be written into another extension's folder under this desktop's plugins folder.";

/** Where `out` really is, or a refusal. Folders are compared as the disk knows them, not by their spelling. */
async function targetOf(out: unknown, dataDir: string): Promise<string> {
  if (typeof out !== "string" || !isAbsolute(out) || out.includes("\0") || out.endsWith("/") || [".", "..", ""].includes(basename(out))) throw new Refusal(OUTSIDE);
  const parent = await realpath(dirname(out)).catch(() => { throw new Refusal("The folder for the sound file does not exist."); });
  const idOf = async (path: string) => { const s = await stat(path, { bigint: true }); return `${s.dev}:${s.ino}`; };
  const plugins = await idOf(dirname(resolve(dataDir))), own = await idOf(dataDir);
  let inside = false;
  for (let at = parent; ; at = dirname(at)) {
    const id = await idOf(at);
    if (id === own) throw new Refusal(OUTSIDE);
    if (id === plugins) inside = true;
    if (dirname(at) === at) break;
  }
  if (!inside) throw new Refusal(OUTSIDE);
  const target = join(parent, basename(out));
  const there = await lstat(target).catch((e: NodeJS.ErrnoException) => { if (e.code === "ENOENT") return null; throw e; });
  if (there && !there.isFile()) throw new Refusal("The sound file's name is taken by a link or a folder.");
  return target;
}

function joined(parts: readonly Int16Array[]): Int16Array {
  const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Sentences as paragraphs: a segment with a pause after it ends one. */
function paragraphs(segments: readonly Segment[]): string[] {
  const out: string[] = [];
  let open: string[] = [];
  for (const s of segments) {
    open.push(s.say);
    if (s.gapMs !== undefined) { out.push(open.join(" ")); open = []; }
  }
  if (open.length) out.push(open.join(" "));
  return out;
}

export function createInProcess(d: Deps) {
  let renders = 0;
  const on = () => { if (d.signal.aborted) throw new Refusal(OFF); d.available(); };

  async function make(lines: readonly RenderLine[], out: unknown, signal: AbortSignal | undefined): Promise<Render["result"]> {
    // The queue rejects with the reason, so the reason is the sentence.
    const cancel = new AbortController();
    const stopped = () => cancel.abort(new Refusal(STOPPED));
    if (signal?.aborted) stopped(); else signal?.addEventListener("abort", stopped, { once: true });
    try { return await say(lines, out, cancel.signal); }
    finally { signal?.removeEventListener("abort", stopped); }
  }

  async function say(lines: readonly RenderLine[], out: unknown, cancel: AbortSignal): Promise<Render["result"]> {
    const wanted = () => { cancel.throwIfAborted(); on(); };
    wanted();
    await targetOf(out, d.dataDir);
    const c = d.config.get();
    // With the server engine the voice is the server's: the ids are Pocket's and say nothing to it.
    const voiceOf = (line: RenderLine): PocketVoice | null => {
      if (c.engine !== "pocket") return null;
      const id = line.voice ?? c.voice, v = d.voices.find((x) => x.id === id);
      if (!v && line.voice !== undefined) throw new Refusal(`This desktop does not know the voice "${id.slice(0, 40)}".`);
      return v ?? d.knownVoice(id);
    };
    const voices = lines.map(voiceOf);
    const used = [...new Set(voices.flatMap((v) => (v ? [v.id] : [])))];
    if (used.length) { const why = await d.why(used); if (why) throw new Refusal(why); }

    const parts: Int16Array[] = [], starts: number[] = [];
    let rate = 0, samples = 0, pause = 0;
    /** Lines that begin with the next sound. */
    let waiting = 0;
    const msAt = (n: number) => (rate ? Math.round((n / rate) * 1000) : 0);
    for (const [i, line] of lines.entries()) {
      const segments = plainSegments(line.text), voice = voices[i] ?? null;
      waiting++;
      for (const [n, segment] of segments.entries()) {
        wanted();
        const sound = trimEdges(await d.queue.behind((signal) => (voice ? d.pocket(voice, segment.say, signal) : d.server(c.server, segment.say, { signal })), cancel));
        if (rate && sound.rate !== rate) throw new Refusal(`The voice changed from ${rate} to ${sound.rate} samples a second between two sentences, so they cannot be joined.`);
        rate = sound.rate;
        if (pause) { const quiet = new Int16Array(Math.round((rate * pause) / 1000)); parts.push(quiet); samples += quiet.length; }
        for (; waiting; waiting--) starts.push(msAt(samples));
        parts.push(sound.samples);
        samples += sound.samples.length;
        pause = (segment.gapMs ?? 0) + (n === segments.length - 1 ? line.gapMs ?? LINE_GAP_MS : 0);
      }
      // A line with nothing to say only lengthens the pause by what it asked for.
      if (!segments.length) pause += line.gapMs ?? 0;
    }
    if (!rate) throw new Refusal("There is nothing to say in these lines.");
    for (; waiting; waiting--) starts.push(msAt(samples));

    const sound: Sound = { samples: joined(parts), rate };
    wanted();
    // Looked at again: saying it all took a while.
    const target = await targetOf(out, d.dataDir);
    const tmp = join(dirname(target), `.${randomBytes(8).toString("hex")}.part.m4a`);
    try {
      const aac = await d.encoder.file(sound, tmp, AbortSignal.any([d.signal, cancel]));
      wanted();
      if (!aac) {
        await rm(tmp, { force: true });
        await writeFile(tmp, writeWav(sound), { mode: 0o600, flag: "wx" });
      }
      const bytes = (await stat(tmp)).size;
      wanted();
      await rename(tmp, target);
      return { mime: aac ? "audio/mp4" : "audio/wav", bytes, ms: msAt(samples), starts };
    } finally { await rm(tmp, { force: true }).catch(() => undefined); }
  }

  const methods = {
    async render(args: unknown, caller: PluginCaller): Promise<Render["result"]> {
      inProcessOnly(caller);
      const a = fields(args), lines = linesOf(a.lines);
      if (renders >= MAX_RENDERS) throw new Refusal(`Read aloud is already making ${MAX_RENDERS} sound files. Try again when one is done.`);
      renders++;
      try { return await make(lines, a.out, a.signal instanceof AbortSignal ? a.signal : undefined); } finally { renders--; }
    },

    async prepare(args: unknown, caller: PluginCaller): Promise<Prepare["result"]> {
      inProcessOnly(caller);
      const a = fields(args), turn = fields(a.turn);
      if (a.mode !== "short" && a.mode !== "full") throw new Refusal("Read aloud can prepare an answer short or in full, and was asked for neither.");
      if (typeof a.sessionId !== "string" || !Array.isArray(a.told)) throw new Refusal("It was not said which session this is, or whom the person was told about.");
      if (!Array.isArray(turn.blocks)) throw new Refusal("There is no answer to prepare.");
      const parts = answerOf({
        blocks: turn.blocks.map((b) => { const { type, text } = fields(b); return type === "text" ? { kind: "text", text } : { kind: "tool" }; }),
      });
      const markdown = answerText(parts);
      const question = looksEnglish(markdown) ? closingQuestion(markdown) : null;
      const written = parts.flatMap((p) => toSegments(p.text));
      if (a.mode === "full" || spokenWords(written) <= GIST_MIN_WORDS) return { lines: paragraphs(written), question, by: null };
      const got = await d.reword({ sessionId: a.sessionId, mode: "gist", text: markdown, question, told: a.told as string[], places: true }, caller);
      return "tell" in got ? got : { lines: paragraphs(plainSegments(got.text)), question, by: got.by };
    },
  };
  return { methods, busy: () => renders > 0 };
}
