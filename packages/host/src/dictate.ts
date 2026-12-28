/**
 * Dictation on the desktop: speech the phone recorded, words back.
 *
 * ── Why this is local and not a service ─────────────────────────────────────
 *
 * It was measured before it was written, on the machine that runs it (M4 Max,
 * `ggml-large-v3-turbo`, Metal): **15.1 s of English in 0.79–1.06 s, 28.6 s of
 * German in 0.95 s** — about 30× realtime, with punctuation and with mixed-
 * language technical words ("OpenAI", "GCP") intact. A hosted API cannot beat
 * that, because the round trip alone is most of a second and this path does not
 * pay one; it also cannot be cheaper than free, and it is the only version
 * where a prompt full of somebody's source code does not leave the desktop.
 *
 * The same reasoning as `ocrlocal.ts`' picture reader: it DECIDES nothing. The sentence it returns is shown to the person who
 * pressed the microphone, who edits or drops it before it can reach an agent.
 * There is no repo in this module, nothing is written anywhere, and the audio
 * exists only as a buffer and a file under `tmpdir()` that is removed in a
 * `finally`.
 *
 * ── Degrades to a reason, never to a guess ──────────────────────────────────
 *
 * No binary, no model, switched off, a clip that is not the format, a clip too
 * long, silence, a whisper run that failed and a whisper run that read no audio
 * out of the clip are EIGHT different sentences. None of them is a partial
 * transcription presented as a whole one, and none is a transport error — they
 * all come back as a 200 the phone shows, because "install whisper-cpp" is an
 * answer and not something to retry.
 *
 * The last of those is the one that is easy to get wrong, and was: whisper.cpp
 * reads its audio BEFORE it loads the model, and **exits 0 when it cannot read
 * it** — leaving nothing behind but the JSON it never wrote. Answering that
 * with the `readFile` failure sent the phone `ENOENT … /var/folders/…/out.json`
 * about a 61.4 s recording, after 250 ms: a temp path, for a file that was
 * never the problem, naming neither the cause nor anything to do about it.
 *
 * ── The artifacts are refused, not cleaned up ───────────────────────────────
 *
 * Handed audio with no speech in it, whisper emits its training corpus's
 * subtitle boilerplate ("Untertitelung des ZDF für funk, 2017"). Measured in
 * the Tiptoi service over a 501-clip book; it is stable, documented text rather
 * than a guess, so matching it needs no threshold. Only the unmistakable ones
 * are listed: "Vielen Dank." is also a perfectly ordinary thing to dictate.
 *
 * ── whisperd first, whisper-cli when it cannot answer ───────────────────────
 *
 * `whisper-cli` loads the 1.6 GB model on EVERY dictation. whisperd
 * (a local whisper server, 127.0.0.1:8777 by default) keeps one whisper-server per model resident,
 * shared with the Tiptoi service, and unloads it after ten idle minutes. Same
 * model, same decoding, same words; the load is paid once per idle period
 * instead of once per clip. It is an accelerator, never a dependency: not
 * running, busy, or failing, and the clip goes to `whisper-cli` exactly as
 * before. Only "that is not audio" (a 400) is final, because the CLI would
 * refuse the same bytes. `WATERPLANE_WHISPERD_URL=off` turns it off.
 *
 * ── A clip past one 30 s window decodes differently ───────────────────────────
 *
 * whisper reads 30 s at a time and, by default, primes each window with the
 * text it decoded so far. On a long dictation that is what turns one misheard
 * stretch into a loop — the same sentence fifteen times, measured on the phone
 * 2026-11-18 after about two minutes of speech. With timestamps off (`-nt`) it
 * also loses where a window ended: ~2 min of TTS lost 15% of its words (50 of
 * 408) that the same clip kept with timestamps on. So past `LONG_CLIP_S` both
 * paths decode with timestamps on and no carried context (`longClip`). A short
 * clip never reaches a second window and is sent exactly as before.
 *
 * ── Keeping dictations is opt-in, and off by default ────────────────────────
 *
 * `WATERPLANE_DICTATE_KEEP=1` saves each successful clip and the text returned for
 * it (`<ts>.wav` + `<ts>.json`) into `~/.local/share/waterplane/dictations`
 * (`WATERPLANE_DICTATE_KEEP_DIR`), outside every repo, so real samples accumulate for
 * re-running the model benchmark (whisperd/bench). It is the one exception to
 * "nothing is written anywhere", which is why it is a flag nobody sets by
 * accident, and why the log line still never carries the words.
 */

import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { cpus, homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { 
  applyDictateTerms, dictateAutoLangs, dictateMisheard, dictateMostSure, dictatePrompt, dictateRefusal, isPromptEcho,
  parseDictateTerms, wavFacts, whisperLang,
  type DictateAnswer, type DictateStatus, logTag, BRAND, envName } from "@waterplane/shared";
import { pathHas } from "./claudebin.js";
import { automaticCliFile, chosenCliFile, cliModelFiles, dictateChoice, WHISPERD_AUTOMATIC, whisperdOptions } from "./dictatechoice.js";
import { env } from "./env.js";
import { expandHome } from "./pathx.js";

const DEFAULT_BIN = "whisper-cli";

/** Where a model lives when nobody said. XDG, because a 1.6 GB weights file is
 *  machine state and not repo state — nothing under `.waterplane/` is the right home
 *  for it, and a second copy per repo is 1.6 GB per repo. */
export function modelDir(): string {
  const xdg = (process.env.XDG_DATA_HOME || "").trim();
  return xdg ? join(resolve(xdg), BRAND.configDirName, "models") : join(homedir(), ".local", "share", BRAND.configDirName, "models");
}

export function binary(): string {
  return (env("WHISPER_BIN") || "").trim() || DEFAULT_BIN;
}

/** The model `WATERPLANE_WHISPER_MODEL` names, or null when it is not set. */
export function cliPinned(): string | null {
  return (env("WHISPER_MODEL") || "").trim() || null;
}

/** The model file, or null. An explicit `WATERPLANE_WHISPER_MODEL` is taken as said —
 *  including its absence, which is a misconfiguration worth naming rather than
 *  papering over with a scan that finds something else. Without it: the model a
 *  person chose while its file is there, else the automatic rule (`dictatechoice.ts`). */
export function modelPath(): string | null {
  const named = cliPinned();
  if (named) {
    const p = named.startsWith("~/") ? expandHome(named) : resolve(named);
    return existsSync(p) ? p : null;
  }
  const files = cliModelFiles(modelDir());
  const file = chosenCliFile(files) ?? automaticCliFile(files);
  return file ? join(modelDir(), file) : null;
}

/** Where Homebrew puts binaries: a launchd daemon's PATH usually lacks both. */
const BREW_BIN_DIRS = ["/opt/homebrew/bin", "/usr/local/bin"];

let whichCache: { bin: string; resolved: string | null } | null = null;
/** The command to run for `bin`: itself when the OS finds it (or it is a path), else an
 *  absolute path inside a brew dir, else null. Cached until `resetEngineCache`. */
export function resolveBin(bin: string): string | null {
  if (whichCache && whichCache.bin === bin) return whichCache.resolved;
  // A PATH scan (`claudebin.ts`' `pathHas`, `.exe`/`.cmd` on Windows), never a spawned `which`:
  // this is asked per dictation status read, per session spawn (`tmuxreq.ts`) and by the doctor,
  // on the loop that pumps every PTY (`tools/hostsyncpins.test.mjs`). A path is taken as named.
  let resolved: string | null = null;
  if (bin.includes("/") || bin.includes("\\") ? existsSync(bin) : pathHas(bin, process.platform)) {
    resolved = bin;
  } else if (process.platform === "darwin" && !bin.includes("/")) {
    const hit = BREW_BIN_DIRS.map((d) => join(d, bin)).find((p) => existsSync(p));
    resolved = hit ?? null;
  }
  whichCache = { bin, resolved };
  return resolved;
}

export function onPath(bin: string): boolean { return resolveBin(bin) !== null; }

/** Forget the cached PATH lookup — after a setup installed the binary. */
export function resetEngineCache(): void { whichCache = null; }

/** What to say about a missing engine: brew on macOS, a generic line elsewhere. */
export function whisperInstallHint(platform: string = process.platform): string {
  return platform === "darwin"
    ? " (brew install whisper-cpp)"
    : " (install whisper.cpp, the whisper-cli binary, and put it on PATH)";
}

/**
 * Whether this desktop can transcribe, asked BEFORE the microphone is opened.
 *
 * The phone draws no button where the answer is no (`Unavailable.tsx`'s rule —
 * a dimmed control explains nothing on a phone), so the reason has to be a
 * sentence somebody can act on, naming the thing to install.
 */
export function dictateStatus(): DictateStatus {
  if (env("DICTATE") === "0") {
    return { available: false, reason: `dictation is off on this host (${envName("DICTATE")}=0)` };
  }
  const bin = binary();
  if (!onPath(bin)) {
    return { available: false, reason: `${bin} is not on this desktop's PATH${whisperInstallHint()}` };
  }
  const model = modelPath();
  if (!model) {
    const named = cliPinned();
    return {
      available: false,
      reason: named
        ? `${envName("WHISPER_MODEL")} points at ${named}, which does not exist`
        : `no whisper model in ${modelDir()} — put a ggml-*.bin there or set ${envName("WHISPER_MODEL")}`,
    };
  }
  return { available: true, engine: "whisper.cpp", model: model.split("/").pop() };
}

/** Threads for one run. One core is left for the daemon, which is pumping every
 *  PTY while this runs; below two threads the decode is slower than the upload. */
function threads(): number {
  const override = Number((env("WHISPER_THREADS") || "").trim());
  if (Number.isFinite(override) && override >= 1) return Math.floor(override);
  const cores = Math.max(1, (cpus()?.length || 4) - 1);
  return Math.max(2, Math.min(cores, 8));
}

/** Whisper's subtitle-corpus artifacts, matched as a PREFIX because each
 *  carries a varying tail (a year, a channel) and none occurs in real speech. */
const BOILERPLATE_PREFIX = [
  "untertitelung des zdf",
  "untertitel der amara.org-community",
  "untertitel im auftrag des zdf",
  "untertitelung im auftrag des zdf",
  "copyright wdr",
  "amara.org",
  "subtitles by the amara.org community",
];

function isArtifact(text: string): boolean {
  const line = text.trim().toLowerCase().replace(/^[\s."'!?,-]+|[\s."'!?,-]+$/g, "");
  return BOILERPLATE_PREFIX.some((p) => line.startsWith(p));
}

/**
 * What whisper complained about, as one line fit to show somebody.
 *
 * Its `error:` line names its subject in quotes, and that subject is sometimes
 * the input PATH — a temp file this module made and is about to remove, of no
 * use to anybody reading a toast on a phone. So a quoted PATH is replaced and
 * everything else quoted is kept: `unknown language 'de-de'` is the whole
 * diagnosis, and scrubbing every quoted run turned it into "unknown language
 * the clip", which names nothing and was its own small bug.
 */
export function whisperSaid(stderr: string): string {
  const lines = stderr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const line = lines.find((l) => l.startsWith("error:")) || lines.find((l) => /fail|error|invalid/i.test(l)) || "";
  return line
    .replace(/^error:\s*/, "")
    .replace(/'[^']*\/[^']*'/g, "the clip")
    .slice(0, 160);
}

/** Where whisperd listens, or null when it is switched off. Loopback by
 *  default: whisperd refuses every other interface, and so should this. */
export function whisperdUrl(): string | null {
  const raw = env("WHISPERD_URL");
  if (raw === undefined) return "http://127.0.0.1:8777";
  const v = raw.trim();
  return !v || /^(0|off|none|false|no)$/i.test(v) ? null : v.replace(/\/+$/, "");
}

/** The model `WATERPLANE_WHISPERD_MODEL` names, or null when it is not set. */
export function whisperdPinned(): string | null {
  return (env("WHISPERD_MODEL") || "").trim() || null;
}

/** The whisperd model a dictation asks for (`turbo`, `small`, …): the host's setting,
 *  else the one a person chose, else the automatic one. */
export function whisperdModel(): string {
  return whisperdPinned() ?? dictateChoice("whisperd") ?? WHISPERD_AUTOMATIC;
}

/** Whether whisperd is running. */
export async function whisperdUp(base: string): Promise<boolean> {
  try { return (await fetch(`${base}/health`, { signal: AbortSignal.timeout(500) })).ok; } catch { return false; }
}

/** Past this, a clip spans more than one whisper window (see the header). */
export const LONG_CLIP_S = 30;
export function longClip(seconds: number): boolean { return seconds > LONG_CLIP_S; }

/** What whisperd said, reduced to what this module needs — or null when the
 *  clip should go to `whisper-cli` instead (unreachable, busy, failing). */
type DaemonAnswer = { text: string; model: string; noSpeech: boolean; language?: string; avgLogprob?: number } | { error: string };

type ClipOpts = { lang: string; prompt: string; seconds: number };

/** One clip to whisperd with one model; null when no answer came. */
async function postClip(base: string, model: string, wav: Buffer, opts: ClipOpts): Promise<{ res: Response; body: any } | null> {
  const q = new URLSearchParams({ model, lang: opts.lang });
  if (opts.prompt) q.set("prompt", opts.prompt);
  if (longClip(opts.seconds)) { q.set("timestamps", "1"); q.set("context", "0"); }
  try {
    const res = await fetch(`${base}/v1/transcribe?${q}`, {
      method: "POST",
      body: wav,
      headers: { "content-type": "audio/wav" },
      // The CLI's own ceiling, so the daemon is never allowed longer than the
      // path it replaces.
      signal: AbortSignal.timeout(Math.round(20_000 + opts.seconds * 4_000)),
    });
    return { res, body: await res.json().catch(() => null) };
  } catch {
    return null;
  }
}

export async function viaWhisperd(wav: Buffer, opts: ClipOpts): Promise<DaemonAnswer | null> {
  const base = whisperdUrl();
  if (!base) return null;
  let model = whisperdModel();
  let said = await postClip(base, model, wav, opts);
  // Chosen by a person and no longer on whisperd: the automatic model reads the clip.
  if (said?.res.status === 404 && !whisperdPinned() && model !== WHISPERD_AUTOMATIC) {
    model = WHISPERD_AUTOMATIC;
    said = await postClip(base, model, wav, opts);
  }
  if (!said) return null; // not running, restarting, or too slow: the CLI answers.
  const { res, body } = said;
  if (res.ok && body && typeof body.text === "string") {
    return {
      text: body.text,
      model: typeof body.model_file === "string" ? body.model_file : `whisperd:${model}`,
      noSpeech: body.heard_no_speech === true,
      ...(typeof body.language === "string" && body.language ? { language: body.language } : {}),
      ...(typeof body.avg_logprob === "number" && Number.isFinite(body.avg_logprob) ? { avgLogprob: body.avg_logprob } : {}),
    };
  }
  // About the audio itself: whisper-cli would refuse the same bytes.
  if (res.status === 400 || res.status === 413) {
    return { error: `the transcriber read no audio out of that recording — ${String(body?.message || res.status).slice(0, 160)}` };
  }
  console.log(`${logTag} dictate: whisperd answered ${res.status} (${String(body?.error || "no reason")}); using whisper-cli`);
  return null;
}

/** Where kept dictations go (`WATERPLANE_DICTATE_KEEP=1`). XDG, outside every repo. */
export function keepDir(): string {
  const named = (env("DICTATE_KEEP_DIR") || "").trim();
  if (named) return named.startsWith("~/") ? expandHome(named) : resolve(named);
  const xdg = (process.env.XDG_DATA_HOME || "").trim();
  return xdg ? join(resolve(xdg), BRAND.configDirName, "dictations") : join(homedir(), ".local", "share", BRAND.configDirName, "dictations");
}

/** Save one clip and what it was heard as, when the person opted in. Never
 *  fatal: a disk that is full must not turn a transcript into an error. */
export async function keepDictation(wav: Buffer, answer: { text: string; ms: number; model?: string; via: string; lang: string; long?: boolean }): Promise<string | null> {
  if (env("DICTATE_KEEP") !== "1") return null;
  try {
    const dir = keepDir();
    await mkdir(dir, { recursive: true, mode: 0o700 });
    // mkdir's mode is masked by the umask and ignored for a directory that
    // already exists: somebody's voice is kept owner-only regardless.
    await chmod(dir, 0o700);
    const stem = new Date().toISOString().replace(/[:.]/g, "-");
    await writeFile(join(dir, `${stem}.wav`), wav, { mode: 0o600 });
    await writeFile(join(dir, `${stem}.json`), JSON.stringify({ ...answer, at: new Date().toISOString() }, null, 1), { mode: 0o600 });
    return join(dir, stem);
  } catch (e: any) {
    console.log(`${logTag} dictate: could not keep the clip: ${String(e?.message || e).slice(0, 120)}`);
    return null;
  }
}

/**
 * Whether dictation can run and with which model, for the GET the phone asks before
 * opening the microphone: a running whisperd answers first, as it does for a clip, so it
 * is a yes even with no `whisper-cli` model on disk. Else `dictateStatus()`. Separate and
 * async because asking whisperd is a request, and `dictateStatus()` stays synchronous.
 */
export async function dictateStatusLive(): Promise<DictateStatus> {
  const s = dictateStatus();
  const base = whisperdUrl();
  if (env("DICTATE") === "0" || !base || !(await whisperdUp(base))) return s;
  const listed = await whisperdOptions(base);
  if (listed?.length === 0) return s; // running with no model: a clip goes to the CLI
  const gone = !whisperdPinned() && listed !== null && !listed.some((o) => o.id === whisperdModel());
  return { available: true, engine: "whisper.cpp", model: `whisperd:${gone ? WHISPERD_AUTOMATIC : whisperdModel()}` };
}

type CliText = { text: string; language?: string; avgLogprob?: number };
type CliRead = CliText | { error: string };

/**
 * whisper-cli's `-ojf` JSON reduced to the words, the language it detected and
 * the mean log-probability of its text tokens (the closest it prints to
 * whisperd's `avg_logprob`; special tokens such as `[_BEG_]` are skipped).
 * A missing or odd field is ABSENT, never a made-up score.
 */
export function cliParse(raw: string): CliText {
  const payload = JSON.parse(raw) as { result?: { language?: unknown }; transcription?: { text?: unknown; tokens?: { text?: unknown; p?: unknown }[] }[] };
  const segs = payload.transcription || [];
  const text = segs.map((s) => (typeof s.text === "string" ? s.text : "")).join("").replace(/\s+/g, " ").trim();
  let sum = 0, n = 0;
  for (const seg of segs) for (const t of seg.tokens || []) {
    if (typeof t.text !== "string" || t.text.startsWith("[_") || typeof t.p !== "number" || !(t.p > 0) || t.p > 1) continue;
    sum += Math.log(t.p); n++;
  }
  const language = typeof payload.result?.language === "string" && payload.result.language ? payload.result.language : undefined;
  return { text, ...(language ? { language } : {}), ...(n ? { avgLogprob: sum / n } : {}) };
}

/**
 * One clip in, one answer out.
 *
 * `lang` is `auto` unless told otherwise: this is dictated in German and
 * English in the same breath, and pinning a language makes whisper translate
 * the other one rather than transcribe it.
 *
 * `terms` is the person's vocabulary as Settings holds it (`shared/dictateterms.ts`):
 * handed to whisper as its initial prompt, which is what moves the spelling,
 * then put back into whatever still came out wrong.
 */
export async function transcribe(wav: Buffer, opts: { lang?: string; terms?: string; langs?: string } = {}): Promise<DictateAnswer> {
  if (env("DICTATE") === "0") {
    return { error: `dictation is off on this host (${envName("DICTATE")}=0)` };
  }
  const facts = wavFacts(wav);
  const refusal = dictateRefusal(facts);
  if (refusal) return { error: refusal };
  const seconds = facts!.seconds;

  // NORMALISED, never passed through. The phone sends `navigator.language`,
  // which is a BCP-47 tag (`de-DE`); whisper takes ISO-639-1, refuses anything
  // else, and — having checked the language before it loads the model — exits 0
  // with no transcript. That is what made every dictation from a phone with a
  // regional locale fail, invisibly (`shared/dictate.ts`'s `whisperLang`).
  const lang = whisperLang(opts.lang || env("WHISPER_LANG"));
  const terms = parseDictateTerms(opts.terms);
  const prompt = dictatePrompt(terms);
  const t0 = Date.now();

  // whisperd first: a resident model, no load per clip. null = use the CLI.
  const allowed = lang === "auto" ? dictateAutoLangs(opts.langs) : [];
  let daemon = await viaWhisperd(wav, { lang, prompt, seconds });
  if (daemon && "error" in daemon) return daemon;
  // `auto` heard a language the person does not dictate in (short clips are
  // heard as Icelandic): read it again pinned to each language they DO use and
  // keep the one whisper was surest of. Never the misheard read — its words
  // are fluent nonsense. A re-read that fails keeps the first answer.
  if (daemon && dictateMisheard(daemon.language, allowed)) {
    const reads = [];
    for (const l of allowed) {
      const r = await viaWhisperd(wav, { lang: l, prompt, seconds });
      if (r && !("error" in r)) reads.push(r);
    }
    const best = dictateMostSure(reads);
    console.log(`${logTag} dictate: auto heard '${daemon.language}', not one of ${allowed.join(",")}; ${best ? `re-read pinned, kept the surest of ${reads.length}` : "re-reads failed, first answer kept"}`);
    if (best) daemon = best;
  }
  if (daemon) {
    const text = daemon.text.replace(/\s+/g, " ").trim();
    if (!text) return { error: "nothing was said" };
    if (daemon.noSpeech || isArtifact(text) || isPromptEcho(text, terms)) return { error: "no speech in that recording" };
    const answer = { text: applyDictateTerms(text, terms), seconds: Math.round(seconds * 10) / 10, ms: Date.now() - t0, engine: "whisper.cpp", model: daemon.model };
    await keepDictation(wav, { text: answer.text, ms: answer.ms, model: answer.model, via: "whisperd", lang, long: longClip(seconds) });
    return answer;
  }

  const status = dictateStatus();
  if (!status.available) return { error: status.reason || "dictation is not available on this host" };
  const model = modelPath()!;
  const dir = await mkdtemp(join(tmpdir(), `${BRAND.slug}-dictate-`));
  try {
    const input = join(dir, "clip.wav");
    await writeFile(input, wav);
    // A run is ~1 s for 30 s of speech. The ceiling is four times realtime plus
    // a floor, which is CPU-only territory on a machine with no GPU — slow
    // enough to be worth saying, not slow enough to be a hang.
    const timeout = Math.round(20_000 + seconds * 4_000);
    // One whisper-cli run in one language. `-ojf` adds per-token
    // probabilities and the detected language — what the auto re-read needs.
    //
    // stderr is KEPT, because a clean exit is not a transcription. whisper.cpp
    // reads its audio before it loads the model and **exits 0 when it cannot
    // read it** — the only trace is the JSON it then never writes. Answering
    // that with the `readFile` error handed the phone
    // `ENOENT … /var/folders/…/out.json`: a temp path nobody can act on, about
    // a file that was never the problem. What whisper SAID is the answer.
    const cliRead = async (l: string, stem: string): Promise<CliRead> => {
      const said = await new Promise<string>((ok, fail) => {
        const child = execFile(resolveBin(binary()) ?? binary(), [
          "-m", model,
          "-l", l,
          "-t", String(threads()),
          "-oj", "-ojf", "-of", stem,
          "-np",
          ...(longClip(seconds) ? ["-mc", "0"] : ["-nt"]),
          ...(prompt ? ["--prompt", prompt] : []),
          input,
        ], { timeout, killSignal: "SIGKILL", maxBuffer: 4 << 20 },
          (err, _out, errOut) => (err ? fail(err) : ok(String(errOut || ""))));
        child.on("error", fail);
      });
      let raw: string;
      try {
        raw = await readFile(`${stem}.json`, "utf8");
      } catch {
        // Never the tmp path: it names a directory this function is about to
        // delete, and the reader has no use for it. The facts DO go to the log —
        // shape and duration, never the audio and never the words — because a
        // clip the transcriber refuses is diagnosable from its header alone.
        console.log(`${logTag} dictate: no transcript for ${seconds.toFixed(1)}s of ${facts!.rate}Hz ${facts!.channels}ch ${facts!.bits}-bit fmt${facts!.format} audio (${wav.length}B): ${whisperSaid(said) || "no reason given"}`);
        return { error: `the transcriber read no audio out of that recording — ${whisperSaid(said) || `${binary()} exited without writing a transcript`}` };
      }
      return cliParse(raw);
    };
    let read = await cliRead(lang, join(dir, "out"));
    if ("error" in read) return read;
    // The same re-read whisperd gets (see `transcribe`'s daemon branch).
    if (dictateMisheard(read.language, allowed)) {
      const reads: CliText[] = [];
      for (const l of allowed) {
        const r = await cliRead(l, join(dir, `out-${l}`)).catch(() => null);
        if (r && !("error" in r)) reads.push(r);
      }
      const best = dictateMostSure(reads);
      console.log(`${logTag} dictate: auto heard '${read.language}', not one of ${allowed.join(",")}; ${best ? `re-read pinned (cli), kept the surest of ${reads.length}` : "re-reads failed, first answer kept"}`);
      if (best) read = best;
    }
    const text = read.text;
    if (!text) return { error: "nothing was said" };
    if (isArtifact(text) || isPromptEcho(text, terms)) return { error: "no speech in that recording" };
    const answer = { text: applyDictateTerms(text, terms), seconds: Math.round(seconds * 10) / 10, ms: Date.now() - t0, engine: "whisper.cpp", model: model.split("/").pop() };
    await keepDictation(wav, { text: answer.text, ms: answer.ms, model: answer.model, via: "whisper-cli", lang, long: longClip(seconds) });
    return answer;
  } catch (e: any) {
    const why = String(e?.killed ? `it took longer than ${Math.round((20_000 + seconds * 4_000) / 1000)}s` : (e?.message || e));
    // Never the transcript, never the audio: this is the one place a log line
    // could carry what somebody said out of the process that heard it.
    console.log(`${logTag} dictate failed after ${Date.now() - t0}ms on ${seconds.toFixed(1)}s of audio: ${why.slice(0, 200)}`);
    return { error: `the transcriber failed — ${why.slice(0, 160)}` };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
