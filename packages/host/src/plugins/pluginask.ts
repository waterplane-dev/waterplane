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
import { BRAND, type PluginAskModelAnswer, type PluginAskModelRequest, type PluginModelInfo } from "@waterplane/shared";
import { DEFAULT_BACKEND, knownBackend, resolveBackend, type OneShotRoute } from "../backends/index.js";
import { claudeCallGoes } from "../billing.js";
import { claudeConfigDir } from "../claudeconfig.js";
import { haltRefusal } from "../halt.js";
import { isLoopbackUrl, ollamaUrl } from "../localrt.js";
import { SUMMARY_MODEL } from "../sessions/knobs.js";
import { runCompletionTask, sidecarPlan, type CompletionRequest, type CompletionRun, type SidecarPlan } from "../sidecar.js";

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
  meter(e: { service: string; model: string; kind: string; inTok: number; outTok: number; cacheRead?: number; cacheWrite?: number; usd?: number; ts: number }): void;
  /** Halt refusal sentence, or null. Absent ⇒ `halt.ts`. */
  halted?(): string | null;
  /** The session a question may name. Absent ⇒ there is none, and naming one is refused. */
  session?(id: string): AskedSession | null;
  /** The cwd. Absent ⇒ a private folder under the OS temp dir. */
  cwd?(): string;
}

const neutral: { dir: string | null } = { dir: null };
/** One private folder per process (mkdtemp: fresh, 0700), made on first use: a shared /tmp cannot pre-create it. */
export function neutralDir(): string {
  neutral.dir ??= mkdtempSync(join(tmpdir(), `${BRAND.slug}-plugin-ask-`));
  return neutral.dir;
}

/** The session a question names, as far as this needs to know it. Null: no such session here. */
export interface AskedSession { readonly backend?: string; readonly model?: string }

/** Who answers for a session (2.25): `claude`'s questions go the summary route, another backend's to its own model. */
function routeFor(s: AskedSession | null): { readonly to: "summary" } | OneShotRoute | { readonly refused: string } {
  if (!s) return { refused: "That session is not on this desktop any more." };
  if (!knownBackend(s.backend ?? DEFAULT_BACKEND.id)) return { refused: "The assistant of that session is not on this desktop any more." };
  const b = resolveBackend(s.backend);
  if (b.id === DEFAULT_BACKEND.id) return { to: "summary" };
  return b.oneShot?.(s.model) ?? { refused: `${b.label} cannot be asked a question outside its session.` };
}

/** `api.modelInfo(sessionId)` (2.25). */
export function sessionModelInfo(s: AskedSession | null): PluginModelInfo {
  const r = routeFor(s);
  if ("to" in r) return modelInfo();
  return "refused" in r ? { by: "none", why: r.refused } : { by: "server", model: r.model, origin: r.origin, ...(r.passesOn ? { passesOn: true } : {}) };
}

/** `api.modelInfo()` (2.24): who answers a question that names no local model. Reads the route, asks nobody. */
export function modelInfo(plan: SidecarPlan = sidecarPlan("summary")): PluginModelInfo {
  if (plan.engine === "refused") return { by: "none", why: plan.reason };
  if (plan.engine === "openai-compat") {
    // Ollama is known to run its models itself; any other server at a loopback address may be a gateway to a cloud.
    const { origin, port } = new URL(plan.baseURL), ollama = ollamaUrl();
    // By port: `localhost` and `127.0.0.1` are the same Ollama.
    const isOllama = isLoopbackUrl(ollama) && port === new URL(ollama).port;
    return { by: "server", model: plan.model, origin, ...(isLoopbackUrl(plan.baseURL) && !isOllama ? { passesOn: true } : {}) };
  }
  const goes = claudeCallGoes({ ...process.env, ...DEFAULT_BACKEND.spawnEnv }, claudeConfigDir());
  return { by: "claude", model: SUMMARY_MODEL, ...(goes ? { goes } : {}) };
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
    if (req.sessionId !== undefined && req.local !== undefined) return { ok: false, why: "A model question names a session or a local model, not both." };
    const route = req.sessionId === undefined ? { to: "summary" as const } : routeFor(deps.session?.(String(req.sessionId)) ?? null);
    if ("refused" in route) return { ok: false, why: route.refused };
    const own = "to" in route ? null : route, model = own?.model ?? SUMMARY_MODEL;
    const t0 = Date.now();
    const busy = takeSlot(pluginId, t0);
    if (busy) return { ok: false, why: busy };
    let run: CompletionRun;
    try {
      run = await (deps.complete ?? runCompletionTask)({
        cwd: (deps.cwd ?? neutralDir)(), system, prompt, model,
        ...(typeof req.maxChars === "number" ? { maxChars: req.maxChars } : {}),
        // Named at all means only there: a malformed one is refused by the seam, never sent to the summary model.
        ...(req.local === undefined ? {} : { local: { baseURL: String(req.local?.baseURL ?? ""), model: String(req.local?.model ?? "") } }),
        ...(own?.via === "local" ? { local: { baseURL: own.baseURL, model } } : {}),
        ...(own?.via === "claude" ? { via: { env: own.env, origin: own.origin, ...(own.settings ? { settings: own.settings } : {}) } } : {}),
      });
    } finally { release(pluginId); }
    const ms = Date.now() - t0;
    if (!run.ok) return { ok: false, why: run.why };
    if (run.usage) {
      const u = run.usage;
      deps.meter({ service: own ? own.origin : "claude", model, kind: `plugin:${pluginId}`, inTok: u.inTok + u.cacheRead + u.cacheWrite, outTok: u.outTok, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite, ...(run.usd != null ? { usd: run.usd } : {}), ts: Date.now() });
    }
    return { ok: true, text: run.text, ms };
  } catch (e) {
    console.error(`[${BRAND.slug}] plugin ${pluginId}: askModel failed: ${(e as Error)?.message ?? String(e)}`.slice(0, 400));
    return { ok: false, why: "The model call failed on the desktop; its log says why." };
  }
}
