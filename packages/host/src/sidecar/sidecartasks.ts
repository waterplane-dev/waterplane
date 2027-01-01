/**
 * The tasks slice of `sidecar.ts` — see that file's header for the seam's rules.
 */
import { HALT_REFUSAL, PLUGIN_WRITE_MAX_OUTPUT } from "@waterplane/shared";
import { detectHeadlessSignedOut } from "../headlessauth.js";
import { detectHeadlessLimit } from "../limit.js";
import { isHalted } from "../halt.js";
import { SIDECAR_ENV, sayOnce, sidecarPlan, type SidecarPlan } from "./sidecarroute.js";
import { envelopeUsage, runHeadlessClaude, type EnvelopeUsage } from "./sidecarclaude.js";
import { chatCompletion } from "./sidecaropenai.js";
import { LOCAL_ASK_MS, askLocalModel, type LocalServer } from "./sidecarlocal.js";
import { createTextStream } from "./sidecarstream.js";

// ── The summary task ───────────────────────────────────────────────────────

export interface SummaryRequest {
  readonly cwd: string;
  /** The whole prompt, transcript included — as `sessions/record.ts` assembles it. */
  readonly prompt: string;
  /** The system prompt that replaces Claude Code's own. */
  readonly system: string;
  /** The model the claude engine runs on (`WATERPLANE_SUMMARY_MODEL`). */
  readonly model: string;
}

/** One line, normalised the way the session row stores it. */
const tidy = (s: string): string => s.replace(/\s+/g, " ").trim().slice(0, 240);

/**
 * The tab name call (`sessions/record.ts`'s `nameTab`/`nameNow`) — the cheap
 * toolless completion every other unattended call copies its flags from. (The
 * identifiers keep the name of the per-turn summary it was written for.)
 *
 * Returns "" on every failure, which the callers read as "leave the existing
 * name alone". That contract is older than this file and is not being
 * changed: it is the reason a broken sidecar costs an absent name rather than
 * a wrong one.
 */
export async function runSummaryTask(req: SummaryRequest): Promise<string> {
  const plan = sidecarPlan("summary");
  if (plan.engine === "refused") { sayOnce(plan.reason); return ""; }
  if (plan.engine === "openai-compat") {
    return tidy(await chatCompletion(plan, { prompt: req.prompt, system: req.system }));
  }
  // ── claude engine: the call as it has always been ──────────────────────
  const run = await runHeadlessClaude({
    feature: "tabname",
    cwd: req.cwd,
    args: [
      "-p", "--output-format", "json",
      "--model", req.model,
      // Skip the PROJECT's settings — this is where its CLAUDE.md comes from.
      "--setting-sources", "user",
      // Nothing to read: the transcript is in the prompt.
      "--tools", "",
      "--system-prompt", req.system,
    ],
    prompt: req.prompt,
    timeoutMs: 60_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  // A run the account refused summarised nothing: its "summary" would be the
  // quota banner, which is both false as a summary and the last text that
  // should be paraphrased back onto a session's screen.
  if (detectHeadlessLimit(run.stdout, run.stderr).blocked) return "";
  let text = run.stdout;
  try {
    const env = JSON.parse(text);
    // An errored run's `result` is the error ("Failed to authenticate: OAuth
    // session expired…"), not an answer — it once became a tab's name.
    if (env && env.is_error === true) return "";
    if (env && typeof env.result === "string") text = env.result;
  } catch { /* raw */ }
  return tidy(text);
}

// ── The completion task (a plugin's cheap one-shot completion) ─────────────

export interface CompletionRequest extends SummaryRequest {
  /** Longest answer handed back, in chars (default 4000, clamped to 1..16000). */
  readonly maxChars?: number;
  /** Ask this server on this desktop instead of the summary route, with no way back to it (`sidecarlocal.ts`). */
  readonly local?: LocalServer;
  /** Ask through the CLI pointed at another server, as that server's own sessions are, with no way back to the route. */
  readonly via?: { readonly env: Readonly<Record<string, string>>; readonly settings?: string; readonly origin: string };
  /** A long piece of writing (the plugin API's `write`): `WRITE_MS` instead of a minute, up to `PLUGIN_WRITE_MAX_OUTPUT`
   *  characters back, and `signal` ends the process. Always Claude: where the summary route names another engine it is
   *  refused in words, so a person's words never go somewhere they were not told of. `onText`: somebody waits for it, so
   *  the text so far is handed over as it is written, and `LIVE_MS` is all the time there is. */
  readonly long?: { readonly signal?: AbortSignal; readonly onText?: (soFar: string) => void };
  /** Somebody waits for a short answer (`routewords.ts`): answered within `timeoutMs` whatever the engine, and the
   *  process group ended then. `image` goes along to Claude; another engine is asked with the words alone. Not together
   *  with `local`, `via` or `long`. */
  readonly quick?: { readonly timeoutMs: number; readonly image?: { readonly mime: string; readonly b64: string } };
}

/** A completion's outcome: the answer kept whole, or a sentence for a person saying why there is none. */
export type CompletionRun =
  | { readonly ok: true; readonly text: string; readonly engine: "claude-p" | "openai-compat"; readonly usage?: EnvelopeUsage; /** List price, as the CLI reported it. */ readonly usd?: number }
  | { readonly ok: false; readonly why: string };

export const COMPLETION_DEFAULT_CHARS = 4000;
const COMPLETION_MAX_CHARS = 16_000;
/** How long a `long` completion may take. */
export const WRITE_MS = 6 * 60_000;
/** The same for one a person is waiting for (`long.onText`). */
const LIVE_MS = 90_000;

/** Why a `long` completion cannot be asked of Claude on this desktop, or null. Reads the route, asks nobody. */
export function writeRefusal(plan: SidecarPlan = sidecarPlan("summary")): string | null {
  if (plan.engine === "refused") return plan.reason;
  if (plan.engine !== "openai-compat") return null;
  return `This desktop sends its short texts to the server at ${new URL(plan.baseURL).origin} (${SIDECAR_ENV.summary}), and a long text is only ever written by Claude. Nothing was sent.`;
}
const WRITE_STOPPED = "The writing was stopped.";
const SIGNED_OUT = "Claude Code is signed out on the desktop; sign in from any session.";

/** One user message with a picture, as `--input-format stream-json` reads it. */
const withImage = (prompt: string, image: { readonly mime: string; readonly b64: string }): string => `${JSON.stringify({
  type: "user",
  message: { role: "user", content: [{ type: "image", source: { type: "base64", media_type: image.mime, data: image.b64 } }, { type: "text", text: prompt }] },
})}\n`;
const completionCap = (n: unknown): number =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(COMPLETION_MAX_CHARS, Math.max(1, Math.floor(n))) : COMPLETION_DEFAULT_CHARS;

/**
 * `runSummaryTask`'s sibling for an answer that must stay intact (the plugin API's `askModel`): the
 * same routing knob (`summary`, so a desktop that sends its tab names to a local model sends these
 * there too), the same flags, the same refusals — but the answer comes back trimmed and capped, never
 * whitespace-collapsed to one 240-char line (`tidy` turns a JSON document into something `JSON.parse`
 * refuses), and every failure is a SENTENCE rather than "".
 *
 * Flags: all of `runSummaryTask`'s, none dropped, plus `--thinking disabled` — measured for a short
 * toolless job in `sidecarname.ts` (0 thinking tokens, ~10x faster, same answer), and a person is
 * usually waiting on this one. Plus `--no-session-persistence`: the prompt is a plugin's, often a
 * person's own words, and leaves no transcript on disk (`sidecarname.ts`'s `persist: false`).
 */
export async function runCompletionTask(req: CompletionRequest): Promise<CompletionRun> {
  const long = req.long, quick = req.quick, cap = long ? PLUGIN_WRITE_MAX_OUTPUT : completionCap(req.maxChars);
  const keep = (s: string): string => s.trim().slice(0, cap);
  if (isHalted()) return { ok: false, why: HALT_REFUSAL };
  if (long) {
    const no = writeRefusal();
    if (no) return { ok: false, why: no };
    if (long.signal?.aborted) return { ok: false, why: WRITE_STOPPED };
  } else if (req.local) return askLocalModel(req.local, { system: req.system, prompt: req.prompt, maxChars: cap });
  const via = long ? undefined : req.via, plan = via ? { engine: "claude-p" as const } : sidecarPlan("summary");
  if (plan.engine === "refused") { sayOnce(plan.reason); return { ok: false, why: plan.reason }; }
  if (plan.engine === "openai-compat") {
    const text = keep(await chatCompletion(plan, { prompt: req.prompt, system: req.system, ...(quick ? { timeoutMs: quick.timeoutMs } : {}) }));
    return text
      ? { ok: true, text, engine: "openai-compat" }
      : { ok: false, why: "The local model gave no answer; the desktop's log says why." };
  }
  const live = long?.onText ? createTextStream(long.onText) : null, image = quick?.image;
  // A picture only goes in as stream-json, and then the CLI prints stream-json too.
  const lines = live ?? (image ? createTextStream(() => {}) : null);
  const timeoutMs = quick ? quick.timeoutMs : live ? LIVE_MS : long ? WRITE_MS : via ? LOCAL_ASK_MS : 60_000;
  const run = await runHeadlessClaude({
    cwd: req.cwd,
    args: [
      // Printed word by word, the last line is the same envelope (`sidecarstream.ts`).
      "-p", ...(lines ? ["--output-format", "stream-json", ...(live ? ["--include-partial-messages"] : []), "--verbose"] : ["--output-format", "json"]),
      ...(image ? ["--input-format", "stream-json"] : []),
      "--model", req.model,
      // The person's own settings may name another server or key; for `via` only its own count. The cwd has none.
      "--setting-sources", via ? "project" : "user",
      ...(via?.settings ? ["--settings", via.settings] : []),
      "--tools", "",
      "--thinking", "disabled",
      "--system-prompt", req.system,
      // A plugin's words are the person's own (it may be a dictated request with a PIN in it). Without
      // this the CLI saves a transcript of the prompt and the answer under ~/.claude/projects/, one
      // file per ask, forever. This call never resumes anything, so nothing is lost by not keeping it.
      "--no-session-persistence",
    ],
    prompt: image ? withImage(req.prompt, image) : req.prompt,
    // Another server may have to load the model first, as one on this desktop may.
    timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
    ...(via ? { env: via.env } : {}),
    // The streamed branch for its `signal` and for a deadline that answers at once, both reaching the whole process group; its chunks are read only where lines are.
    ...(long || quick ? { onOut: lines ? lines.push : () => {}, keepBytes: 4 * 1024 * 1024, ...(long?.signal ? { signal: long.signal } : {}) } : {}),
  });
  if (run.failed && (run.stderr === HALT_REFUSAL || isHalted())) return { ok: false, why: HALT_REFUSAL };
  if (long?.signal?.aborted) return { ok: false, why: WRITE_STOPPED };
  const printed = lines ? lines.end() : run.stdout;
  let env: { is_error?: unknown; result?: unknown } | null = null;
  try { env = JSON.parse(printed); } catch { /* not an envelope */ }
  // A long text that came through is about the person's own work, which may well speak of limits: the detector reads
  // for those words, so it is only asked about a `long` run that did not come through. A `quick` answer repeats titles.
  const written = !!(long || quick) && !run.failed && env?.is_error !== true && typeof env?.result === "string";
  // Asked FIRST: an account block's envelope parses, and its `result` is the block's banner.
  if (!written && detectHeadlessLimit(printed, run.stderr).blocked) {
    return { ok: false, why: via ? `${via.origin} turned the call down for now; try again later.` : "The Claude account turned the call down for now; try again later." };
  }
  if (!written && detectHeadlessSignedOut(printed, run.stderr)) return { ok: false, why: SIGNED_OUT };
  let text = "";
  let cost: ReturnType<typeof envelopeUsage> = {};
  // An errored run's `result` is the error, not an answer.
  if (env && env.is_error === true) return { ok: false, why: "The model call failed; the CLI reported an error." };
  if (env && typeof env.result === "string") { text = env.result; cost = envelopeUsage(printed); }
  if (run.failed && !text.trim()) {
    const killed = (run.err as { killed?: boolean } | null)?.killed === true || /^timed out/.test(run.err?.message ?? "");
    return { ok: false, why: killed ? `The model did not answer within ${long && !live ? `${WRITE_MS / 60_000} minutes` : `${timeoutMs / 1000} seconds`}.` : "The model call failed to start or ended early." };
  }
  // Stdout that is no envelope (or one without a string `result`) is not an answer; never hand raw stdout on.
  if (!env || typeof env.result !== "string") return { ok: false, why: "The model call gave no usable answer." };
  const answer = keep(text);
  if (!answer) return { ok: false, why: "The model gave an empty answer." };
  return { ok: true, text: answer, engine: "claude-p", ...cost };
}
