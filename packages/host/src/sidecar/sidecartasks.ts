/**
 * The tasks slice of `sidecar.ts` — see that file's header for the seam's rules.
 */
import { HALT_REFUSAL } from "@waterplane/shared";
import { detectHeadlessLimit } from "../limit.js";
import { isHalted } from "../halt.js";
import { sayOnce, sidecarPlan } from "./sidecarroute.js";
import { envelopeUsage, runHeadlessClaude, type EnvelopeUsage } from "./sidecarclaude.js";
import { chatCompletion } from "./sidecaropenai.js";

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
}

/** A completion's outcome: the answer kept whole, or a sentence for a person saying why there is none. */
export type CompletionRun =
  | { readonly ok: true; readonly text: string; readonly engine: "claude-p" | "openai-compat"; readonly usage?: EnvelopeUsage }
  | { readonly ok: false; readonly why: string };

export const COMPLETION_DEFAULT_CHARS = 4000;
const COMPLETION_MAX_CHARS = 16_000;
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
  const cap = completionCap(req.maxChars);
  const keep = (s: string): string => s.trim().slice(0, cap);
  if (isHalted()) return { ok: false, why: HALT_REFUSAL };
  const plan = sidecarPlan("summary");
  if (plan.engine === "refused") { sayOnce(plan.reason); return { ok: false, why: plan.reason }; }
  if (plan.engine === "openai-compat") {
    const text = keep(await chatCompletion(plan, { prompt: req.prompt, system: req.system }));
    return text
      ? { ok: true, text, engine: "openai-compat" }
      : { ok: false, why: "The local model gave no answer; the desktop's log says why." };
  }
  const run = await runHeadlessClaude({
    cwd: req.cwd,
    args: [
      "-p", "--output-format", "json",
      "--model", req.model,
      "--setting-sources", "user",
      "--tools", "",
      "--thinking", "disabled",
      "--system-prompt", req.system,
      // A plugin's words are the person's own (it may be a dictated request with a PIN in it). Without
      // this the CLI saves a transcript of the prompt and the answer under ~/.claude/projects/, one
      // file per ask, forever. This call never resumes anything, so nothing is lost by not keeping it.
      "--no-session-persistence",
    ],
    prompt: req.prompt,
    timeoutMs: 60_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (run.stderr === HALT_REFUSAL && run.failed) return { ok: false, why: HALT_REFUSAL };
  // Asked FIRST: an account block's envelope parses, and its `result` is the block's banner.
  if (detectHeadlessLimit(run.stdout, run.stderr).blocked) {
    return { ok: false, why: "The Claude account turned the call down for now; try again later." };
  }
  let text = "";
  let usage: EnvelopeUsage | undefined;
  let env: { is_error?: unknown; result?: unknown } | null = null;
  try { env = JSON.parse(run.stdout); } catch { /* not an envelope */ }
  // An errored run's `result` is the error, not an answer.
  if (env && env.is_error === true) return { ok: false, why: "The model call failed; the CLI reported an error." };
  if (env && typeof env.result === "string") { text = env.result; usage = envelopeUsage(run.stdout).usage; }
  if (run.failed && !text.trim()) {
    const killed = (run.err as { killed?: boolean } | null)?.killed === true;
    return { ok: false, why: killed ? "The model did not answer within 60 seconds." : "The model call failed to start or ended early." };
  }
  // Stdout that is no envelope (or one without a string `result`) is not an answer; never hand raw stdout on.
  if (!env || typeof env.result !== "string") return { ok: false, why: "The model call gave no usable answer." };
  const answer = keep(text);
  if (!answer) return { ok: false, why: "The model gave an empty answer." };
  return { ok: true, text: answer, engine: "claude-p", ...(usage ? { usage } : {}) };
}
