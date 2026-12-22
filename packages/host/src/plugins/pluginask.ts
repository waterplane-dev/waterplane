/**
 * `api.askModel` (plugin API 2.22): a plugin's cheap one-shot completion, bought through the ONE
 * sidecar seam (`sidecar.ts`'s `runCompletionTask`) on `SUMMARY_MODEL`, with `runSummaryTask`'s flags.
 *
 * - **Halted ⇒ refused in a sentence** before anything is spawned (`halt.ts`); the seam asks again.
 * - **A neutral folder** under the OS temp dir is the cwd, never a repo, so no project's CLAUDE.md or
 *   settings ride along (`--setting-sources user` already drops the project's settings).
 * - **Metered as the plugin** (`kind: "plugin:<id>"`) whenever the envelope carried token counts.
 * - **Never rejects**: every failure, a thrown one included, is `{ ok:false, why }`.
 * - **The words are never logged, and the CLI keeps no transcript** (`--no-session-persistence`, in
 *   `runCompletionTask`). It decides nothing and applies nothing: the answer is the plugin's.
 * - **Bounded**: each call is a fresh `claude -p` of up to 60 s, so a plugin may have `ASK_MAX_IN_FLIGHT`
 *   at once and `ASK_MAX_PER_MINUTE` a minute, the whole host `ASK_MAX_TOTAL_IN_FLIGHT` at once; past
 *   that is a refusal sentence before anything is spawned. A looping plugin or a mashed ask box can
 *   neither pile up processes nor spend without end (`ackId`s differ per tap, so no ledger dedupes it).
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BRAND, type PluginAskModelAnswer, type PluginAskModelRequest } from "@waterplane/shared";
import { haltRefusal } from "../halt.js";
import { SUMMARY_MODEL } from "../sessions/knobs.js";
import { runCompletionTask, type CompletionRequest, type CompletionRun } from "../sidecar.js";

/** Longest system prompt / prompt passed on; longer is refused in words, never cut. */
export const ASK_MODEL_MAX_INPUT = 64_000;

/** Calls one plugin may have running at once. */
export const ASK_MAX_IN_FLIGHT = 2;
/** Calls the whole host may have running at once, across plugins. */
export const ASK_MAX_TOTAL_IN_FLIGHT = 4;
/** Calls one plugin may START in any 60 seconds. */
export const ASK_MAX_PER_MINUTE = 12;

const inFlight = new Map<string, number>();
const started = new Map<string, number[]>();
const total = { inFlight: 0 };

/** Forget every count (tests only). */
export function resetAskLimits(): void { inFlight.clear(); started.clear(); total.inFlight = 0; }

/** A refusal sentence, or null after taking a slot for `pluginId` (the caller must `release` it). */
function takeSlot(pluginId: string, now: number): string | null {
  const mine = inFlight.get(pluginId) ?? 0;
  if (mine >= ASK_MAX_IN_FLIGHT || total.inFlight >= ASK_MAX_TOTAL_IN_FLIGHT) return "The model is still busy with earlier questions; try again in a moment.";
  const recent = (started.get(pluginId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= ASK_MAX_PER_MINUTE) { started.set(pluginId, recent); return `That is more than ${ASK_MAX_PER_MINUTE} model questions in a minute; nothing was sent. Try again in a minute.`; }
  recent.push(now);
  started.set(pluginId, recent);
  inFlight.set(pluginId, mine + 1);
  total.inFlight++;
  return null;
}

function release(pluginId: string): void {
  const n = (inFlight.get(pluginId) ?? 1) - 1;
  if (n <= 0) inFlight.delete(pluginId); else inFlight.set(pluginId, n);
  total.inFlight = Math.max(0, total.inFlight - 1);
}

export interface AskModelDeps {
  /** The paid call. Absent ⇒ the real seam. */
  complete?(req: CompletionRequest): Promise<CompletionRun>;
  meter(e: { service: string; model: string; kind: string; inTok: number; outTok: number; ts: number }): void;
  /** Halt refusal sentence, or null. Absent ⇒ `halt.ts`. */
  halted?(): string | null;
  /** The cwd. Absent ⇒ a private folder under the OS temp dir. */
  cwd?(): string;
}

const neutral: { dir: string | null } = { dir: null };
/** One private folder per process (mkdtemp: fresh, 0700), made on first use: a shared /tmp cannot pre-create it. */
function neutralDir(): string {
  neutral.dir ??= mkdtempSync(join(tmpdir(), `${BRAND.slug}-plugin-ask-`));
  return neutral.dir;
}

export async function askModelFor(pluginId: string, deps: AskModelDeps, req: PluginAskModelRequest): Promise<PluginAskModelAnswer> {
  try {
    const system = req?.system, prompt = req?.prompt;
    if (typeof system !== "string" || typeof prompt !== "string") return { ok: false, why: "A model question needs a system prompt and a prompt, both text." };
    if (!prompt.trim()) return { ok: false, why: "There is nothing to ask: the prompt is empty." };
    if (system.length > ASK_MODEL_MAX_INPUT || prompt.length > ASK_MODEL_MAX_INPUT) {
      return { ok: false, why: `The question is longer than ${ASK_MODEL_MAX_INPUT} characters; nothing was sent.` };
    }
    const halt = (deps.halted ?? haltRefusal)();
    if (halt) return { ok: false, why: halt };
    const t0 = Date.now();
    const busy = takeSlot(pluginId, t0);
    if (busy) return { ok: false, why: busy };
    let run: CompletionRun;
    try {
      run = await (deps.complete ?? runCompletionTask)({
        cwd: (deps.cwd ?? neutralDir)(), system, prompt, model: SUMMARY_MODEL,
        ...(typeof req.maxChars === "number" ? { maxChars: req.maxChars } : {}),
      });
    } finally { release(pluginId); }
    const ms = Date.now() - t0;
    if (!run.ok) return { ok: false, why: run.why };
    if (run.usage) {
      const u = run.usage;
      deps.meter({ service: "claude", model: SUMMARY_MODEL, kind: `plugin:${pluginId}`, inTok: u.inTok + u.cacheRead + u.cacheWrite, outTok: u.outTok, ts: Date.now() });
    }
    return { ok: true, text: run.text, ms };
  } catch (e) {
    console.error(`[${BRAND.slug}] plugin ${pluginId}: askModel failed: ${(e as Error)?.message ?? String(e)}`.slice(0, 400));
    return { ok: false, why: "The model call failed on the desktop; its log says why." };
  }
}
