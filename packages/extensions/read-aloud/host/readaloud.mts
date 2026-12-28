/**
 * The host half put together: every method of `shared/wire.mts` over the parts beside this file.
 *
 * Arguments arrive unchecked, so each method validates what it was given and refuses with one sentence. The text
 * to be spoken or reworded is in none of them, and in no log line. `status` looks at the disk and at what is in
 * memory: it starts nothing and waits for nobody. Nothing here spends money but `reword`, one model call for a tap, and
 * that one costs nothing when a model on this desktop writes.
 */
import { readFile, rm } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import type { HostPluginApi, PluginCaller } from "@waterplane/shared";
import { cleanReworded, cutShort, keptTooLittle, replyWords, rewordRequest } from "../shared/reword.mjs";
import { POCKET_MODEL, POCKET_PROGRAMS, POCKET_TOKENIZER, POCKET_VOICES, type PinnedFile, type PocketVoice } from "../shared/voices.mjs";
import { DEFAULT_LOCAL_URL, REWORD_MAX_CHARS, SAY_MAX_CHARS, STATUS_PUSH, type Clip, type LocalWriter, type ReadAloudInProcess, type ReadAloudMethods, type VoiceStatus } from "../shared/wire.mjs";
import { toldKey, type WriterInfo } from "../shared/writerName.mjs";
import { checkChange, createConfig } from "./config.mjs";
import { createEncoder, type EncoderProgram } from "./encode.mjs";
import { folderBytes, layoutOf, ownFolders, sweepTmp } from "./files.mjs";
import { speakPocket } from "./pocket.mjs";
import { Programs } from "./proc.mjs";
import { createInProcess, OFF } from "./inprocess.mjs";
import { createQueue } from "./queue.mjs";
import { Refusal, sentenceOf } from "./refusal.mjs";
import { speakServer } from "./server.mjs";
import { createSetup, installed, needBytes, needs, type Catalogue, type Installed } from "./setup.mjs";
import { isSilent, soundMs, trimEdges, type Sound } from "./wav.mjs";
import { askRunsAt, baseOf, createWhereabouts, type RunsAt } from "./whereabouts.mjs";
import { checkLocalUrl, listModels } from "./writer.mjs";

/** Progress goes to the phones at most this often; a change of state goes at once. */
export const PUSH_EVERY_MS = 500;
const READING_MAX = 100;
/** A second try at a rewording that lost too much is made only this soon, and both end by the second time: the
 *  phone waits 100 s for them. */
const AGAIN_WITHIN_MS = 40_000, REWORD_BY_MS = 90_000;
const PROOF = "Hello. This is the voice that will read to you.";

export interface Options {
  readonly platform?: NodeJS.Platform;
  readonly arch?: string;
  /** The pinned downloads; the program is by platform. A test names its own. */
  readonly programs?: Readonly<Record<string, PinnedFile>>;
  readonly model?: PinnedFile;
  readonly tokenizer?: PinnedFile;
  readonly voices?: readonly PocketVoice[];
  readonly findEncoder?: () => Promise<EncoderProgram | null>;
  /** The daemon's own port, which is no speech server. */
  readonly ownPort?: number | null;
  readonly free?: (path: string) => Promise<number>;
  readonly pocketMs?: number;
  readonly idleMs?: number;
  readonly rewordByMs?: number;
  readonly pushEveryMs?: number;
  /** Asks a model server where a model runs. */
  readonly runsAt?: RunsAt;
  /** `/proc/cpuinfo`, for the x64 check on Linux. */
  readonly cpuinfo?: () => Promise<string>;
}

type Api = Pick<HostPluginApi, "dataDir" | "log" | "push" | "askModel" | "modelInfo">;
type All = ReadAloudMethods & ReadAloudInProcess;
type Methods = { [K in keyof All]: (args: unknown, caller: PluginCaller) => Promise<All[K]["result"]> };

export interface ReadAloud {
  readonly methods: Methods;
  /** Clear what an earlier run left behind. Awaited before the first method is answered. */
  begin(): Promise<void>;
  /** End every program, download and waiting ask, at once. */
  stop(): void;
}

const localBy = (l: LocalWriter): Extract<WriterInfo, { by: "server" }> => ({ by: "server", model: l.model, origin: new URL(l.url).origin });

const OLD_APP = "The app on this phone is older than the desktop. Reload it, or listen to it as written.";
const NO_AVX2 = "Pocket needs a processor with AVX2, which this desktop's does not have. A speech server on this desktop can read instead.";

/** Why Pocket cannot run on this processor, or null; also null when that could not be found out: the first sentence tells. */
export async function processorRefusal(platform: NodeJS.Platform, arch: string, programs: Programs, tmp: string, cpuinfo = () => readFile("/proc/cpuinfo", "utf8")): Promise<string | null> {
  if (arch !== "x64") return null;
  if (platform === "linux") {
    const flags = /^flags\s*:(.*)$/m.exec(await cpuinfo().catch(() => ""))?.[1];
    return flags && !/\bavx2\b/.test(flags) ? NO_AVX2 : null;
  }
  if (platform !== "darwin") return null;
  const r = await programs.run("/usr/sbin/sysctl", ["-n", "hw.optional.avx2_0"], { env: { PATH: "/usr/bin:/bin:/usr/sbin" }, cwd: tmp, timeoutMs: 5000 });
  return r.code === 0 && r.stdout.toString("utf8").trim() === "0" ? NO_AVX2 : null;
}

const fields = (args: unknown): Record<string, unknown> => (args && typeof args === "object" && !Array.isArray(args) ? args : {}) as Record<string, unknown>;
/** Which phone asks: its paired id, else how it is connected (two unpaired phones then share one line). */
const callerKey = (c: PluginCaller | undefined): string => c?.deviceId ?? `:${c?.kind ?? "unknown"}`;

export function createReadAloud(api: Api, o: Options = {}): ReadAloud {
  const platform = o.platform ?? process.platform, arch = o.arch ?? process.arch;
  const l = layoutOf(api.dataDir);
  const programs = new Programs();
  const program = (o.programs ?? POCKET_PROGRAMS)[`${platform}-${arch}`] ?? null;
  const voices = o.voices ?? POCKET_VOICES;
  /** On a desktop without a build of Pocket the catalogue still names one, which is never found on the disk or fetched. */
  const catalogue: Catalogue = { program: program ?? POCKET_PROGRAMS["linux-x64"]!, model: o.model ?? POCKET_MODEL, tokenizer: o.tokenizer ?? POCKET_TOKENIZER, voices };
  const noBuild = program ? null : `Pocket runs on macOS and Linux (arm64 or x64), and this desktop is ${platform} ${arch}. A speech server on this desktop can read instead.`;
  let refusal: string | null = noBuild;

  const config = createConfig(l.config, api.log);
  const queue = createQueue();
  const encoder = createEncoder({ programs, tmp: l.tmp, log: api.log, ...(o.findEncoder ? { find: o.findEncoder } : {}) });
  let removing = false, stopped = false;

  const pocket = async (voice: PinnedFile, text: string, signal: AbortSignal): Promise<Sound> =>
    speakPocket(programs, l, catalogue, voice, text, { signal, ...(o.pocketMs ? { timeoutMs: o.pocketMs } : {}) });

  // ── telling the phones ──
  let timer: NodeJS.Timeout | null = null;
  let telling: Promise<void> = Promise.resolve();
  const tell = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    // One after the other: a status is read off the disk, and an older one must not land last.
    telling = telling.then(async () => { if (!stopped) api.push(STATUS_PUSH, await status()); }).catch(() => undefined);
  };
  const changed = (now: boolean) => {
    if (now) tell();
    else if (!timer) { timer = setTimeout(tell, o.pushEveryMs ?? PUSH_EVERY_MS); timer.unref(); }
  };

  const whereabouts = createWhereabouts(o.runsAt ?? askRunsAt, tell);

  const setup = createSetup({
    layout: l, catalogue, programs, changed, log: api.log,
    ...(o.free ? { free: o.free } : {}), ...(o.idleMs ? { idleMs: o.idleMs } : {}),
    async prove(voice, signal) {
      const s = await pocket(voice, PROOF, signal);
      if (isSilent(s) || soundMs(s) < 300) throw new Refusal("The voice program ran but made no sound.");
    },
  });

  /** Why Pocket cannot say anything with this voice right now, or null. `busy`: was a set-up running when the disk was read. */
  const pocketWhy = (have: Installed, id: string, busy: boolean): string | null => {
    if (refusal) return refusal;
    const nothing = !have.program || !have.model || !have.tokenizer;
    if (!nothing && have.spoke && have.voices.includes(id)) return null;
    if (busy) return "The voice is still being set up on this desktop.";
    if (nothing) return "Read aloud has no voice on this desktop yet. Set it up first.";
    if (!have.voices.includes(id)) return `${voices.find((v) => v.id === id)?.name ?? "That"}'s voice is not on this desktop yet. Download it first.`;
    return "The voice is downloaded but has not spoken on this desktop yet. Set it up once more to try it.";
  };

  /** The chosen local model, with where it runs as far as that is known. Asked about only while it is the one that writes. */
  const localNow = (c: { writer: string; local: LocalWriter | null }): VoiceStatus["local"] => {
    if (!c.local || c.writer !== "local") return c.local;
    const { runsAt, unasked } = whereabouts.known(localBy(c.local), baseOf(c.local.url));
    return { ...c.local, ...(runsAt ? { runsAt } : {}), ...(unasked ? { unasked } : {}) };
  };

  async function status(): Promise<VoiceStatus> {
    const c = config.get();
    // Read before the disk: a set-up that ends in between then shows as running with its files there, which the
    // push at its end corrects; the other way round it would show as over with nothing to show for it.
    const state = setup.state();
    const [have, ...sizes] = await Promise.all([installed(l, catalogue), ...ownFolders(l).map(folderBytes)]);
    // A speech server is only asked when there is something to say, so its being there is not known here.
    const why = c.engine === "server" ? null : pocketWhy(have, c.voice, state.state === "running");
    return {
      engine: c.engine, voice: c.voice, server: c.server, ready: why === null, why, pocketRefusal: refusal,
      pocketInstalled: have.program && have.model && have.tokenizer, voicesInstalled: have.voices,
      needBytes: refusal ? 0 : needBytes(needs(have, catalogue, [c.voice])),
      diskBytes: sizes.reduce((a, b) => a + b, 0), setup: state,
      writer: c.writer, local: localNow(c), desktopWriter: whereabouts.known(api.modelInfo()),
    };
  }

  const available = () => { if (removing) throw new Refusal("Read aloud's files are being removed from this desktop right now."); };
  const knownVoice = (id: unknown): PocketVoice => {
    const v = typeof id === "string" ? voices.find((x) => x.id === id) : undefined;
    if (!v) throw new Refusal("This desktop does not know that voice.");
    return v;
  };

  const say = async (args: unknown, caller: PluginCaller): Promise<Clip> => {
    const a = fields(args);
    if (typeof a.text !== "string" || !/[\p{L}\p{N}]/u.test(a.text)) throw new Refusal("There is nothing to say in that part.");
    if (a.text.length > SAY_MAX_CHARS) throw new Refusal(`One clip is made of at most ${SAY_MAX_CHARS} characters; this part is longer.`);
    if (typeof a.reading !== "string" || !a.reading || a.reading.length > READING_MAX) throw new Refusal("The phone did not say which reading this belongs to. Reload the app and try again.");
    available();
    const text = a.text.replace(/\s+/g, " ").trim();
    const c = config.get();
    // A named voice is always one of Pocket's: "hear it" on the voice list, whatever engine is chosen.
    const voice = a.voice === undefined ? (c.engine === "pocket" ? knownVoice(c.voice) : null) : knownVoice(a.voice);
    if (voice) { const busy = setup.running(), why = pocketWhy(await installed(l, catalogue), voice.id, busy); if (why) throw new Refusal(why); }
    available();
    return queue.ask(callerKey(caller), a.reading, async (signal) => {
      const sound = voice ? await pocket(voice, text, signal) : await speakServer(c.server, text, { signal });
      return encoder.encode(trimEdges(sound), signal);
    }, a.voice !== undefined);
  };

  const off = new AbortController();
  const inProcess = createInProcess({
    dataDir: api.dataDir, config, queue, encoder, voices, signal: off.signal, available, knownVoice,
    async why(ids) {
      const busy = setup.running(), have = await installed(l, catalogue);
      return ids.map((id) => pocketWhy(have, id, busy)).find((why) => why !== null) ?? null;
    },
    pocket,
    server: speakServer,
    reword: (args, caller) => methods.reword(args, caller),
  });

  const methods: Methods = {
    ...inProcess.methods,
    say,
    status: () => status(),
    async setup(args) {
      const a = fields(args);
      const voice = a.voice === undefined ? config.get().voice : knownVoice(a.voice).id;
      available();
      if (refusal) throw new Refusal(refusal);
      const have = await installed(l, catalogue), list = needs(have, catalogue, [voice]);
      available();
      if (list.length || !have.spoke) setup.start(voice, needBytes(list)); else setup.clear();
      return status();
    },
    async configure(args) {
      const change = checkChange(fields(args), o.ownPort ?? null, config.get());
      if (change.engine === "pocket" && refusal) throw new Refusal(refusal);
      config.set(change);
      tell();
      return status();
    },
    async models(args) {
      const a = fields(args);
      const url = checkLocalUrl(a.url ?? config.get().local?.url ?? DEFAULT_LOCAL_URL, o.ownPort ?? null);
      const models = await listModels(url), base = baseOf(url);
      // Behind a path the list came by OpenAI's route, which does not say where a model runs.
      if (base === new URL(url).origin) for (const m of models) whereabouts.learn(base, m.id, m.runsAt);
      return { url, models };
    },
    async remove() {
      available();
      if (setup.running()) throw new Refusal("The voice is being downloaded right now. Remove it when that is done.");
      if (queue.busy() || inProcess.busy()) throw new Refusal("The voice is speaking right now. Stop listening, then remove it.");
      removing = true;
      try { for (const dir of ownFolders(l)) await rm(dir, { recursive: true, force: true }); }
      finally { removing = false; }
      setup.clear();
      tell();
      return status();
    },
    async reword(args) {
      const a = fields(args);
      if (a.mode !== "gist" && a.mode !== "reworded") throw new Refusal("Read aloud can summarise or reword, and was asked for neither.");
      if (typeof a.text !== "string" || !a.text.trim()) throw new Refusal("There is nothing to reword.");
      if (a.text.length > REWORD_MAX_CHARS) throw new Refusal(`This answer is longer than ${REWORD_MAX_CHARS.toLocaleString("en-US")} characters, too long to reword. Listen to it as written.`);
      const question = a.question ?? null;
      if (question !== null && (typeof question !== "string" || question.length > REWORD_MAX_CHARS)) throw new Refusal("The question at the end of this answer could not be read. Listen to it as written.");
      const mode = a.mode, request = rewordRequest(mode, a.text, question);
      // Whoever chose a local model did so to keep their words here: when that cannot be told or used, nobody is asked.
      if (!config.known()) throw new Refusal("The choice of who writes summaries cannot be read on this desktop right now. Listen to it as written, or try again.");
      const { writer, local } = config.get();
      if (writer === "local" && !local) throw new Refusal("No local model is chosen for summaries. Choose who writes them in Settings, Read aloud.");
      if (typeof a.sessionId !== "string" || !Array.isArray(a.told)) throw new Refusal(OLD_APP);
      // Said by the desktop and not the phone's last look: the choice may have changed on another phone since.
      const sessionId = a.sessionId;
      const named = (): WriterInfo => (writer === "local" && local ? localBy(local) : writer === "session" ? api.modelInfo(sessionId) : api.modelInfo());
      /** Named again after its server was asked: `askModel` looks the session's model up anew, and it may have been changed meanwhile. */
      const whoNow = async (): Promise<WriterInfo> => {
        for (let tries = 0; tries < 3; tries++) {
          const asked = named(), placed = await whereabouts.place(asked, writer === "local" && local ? baseOf(local.url) : undefined);
          if (isDeepStrictEqual(asked, named())) return placed;
        }
        throw new Refusal("The model of this session is being changed right now, so nothing was sent. Try again in a moment.");
      };
      const by = await whoNow();
      // An app from before 2026-12-26 does not know that a model listed here may run elsewhere: it would say the wrong place.
      if (by.by === "server" && a.places !== true) throw new Refusal(OLD_APP);
      if (by.by === "none" || !a.told.includes(toldKey(by))) return { tell: by };
      const to = writer === "local" && local ? { local: { baseURL: local.url, model: local.model } } : writer === "session" ? { sessionId } : {};
      let ms = 0, calls = 0;
      const once = async (): Promise<string> => {
        calls++;
        const answer = await api.askModel({ ...request, ...to });
        if (!answer.ok) throw new Refusal(answer.why);
        ms += answer.ms;
        if (cutShort(answer.text, request.maxChars)) throw new Refusal(`The model's ${mode === "gist" ? "summary" : "rewording"} came back cut off. Listen to it as written, or try again.`);
        const text = cleanReworded(answer.text, mode === "gist" ? question : null);
        if (!text) throw new Refusal("The model gave nothing that could be read out. Listen to it as written, or try again.");
        return text;
      };
      let text = await once();
      // Up to 40 s have passed: a session that moved to another model since is not asked again, nobody agreed to that one.
      const same = async (): Promise<boolean> => { const next = await whoNow().catch(() => null); return next !== null && next.by !== "none" && toldKey(next) === toldKey(by); };
      if (mode === "reworded" && ms < AGAIN_WITHIN_MS && keptTooLittle(a.text, text) && await same()) {
        // A second ask that fails, or takes too long, leaves the first reply standing.
        let late: NodeJS.Timeout | undefined;
        const tooLate = new Promise<string>((done) => { late = setTimeout(done, (o.rewordByMs ?? REWORD_BY_MS) - ms, ""); });
        const second = await Promise.race([once().catch(() => ""), tooLate]);
        clearTimeout(late);
        if (replyWords(second) > replyWords(text)) text = second;
      }
      return { text, ms, by, calls };
    },
  };
  /** Only sentences leave: an accident is said by its errno, never by its own text. */
  const spoken = <A extends unknown[], R>(fn: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => {
    try { return await fn(...a); } catch (e) { throw e instanceof Refusal ? e : new Refusal(sentenceOf(e)); }
  };

  return {
    methods: { status: spoken(methods.status), setup: spoken(methods.setup), configure: spoken(methods.configure), models: spoken(methods.models), remove: spoken(methods.remove), reword: spoken(methods.reword), say: spoken(methods.say), render: spoken(methods.render), prepare: spoken(methods.prepare) },
    async begin() {
      await sweepTmp(l);
      refusal ??= await processorRefusal(platform, arch, programs, l.root, o.cpuinfo).catch(() => null);
    },
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      off.abort();
      setup.stop();
      queue.stop(OFF);
      programs.killAll();
    },
  };
}
