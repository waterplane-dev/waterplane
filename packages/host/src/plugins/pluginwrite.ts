/**
 * `api.write` and `api.writerInfo` (plugin API 2.26): one long text by a careful model, bought through the ONE sidecar seam
 * (`sidecar.ts`'s `runCompletionTask`, its `long` variant). `pluginask.ts`'s rules hold: refused in a sentence before
 * anything is spent, a neutral folder as cwd, metered as the plugin, never logged, never rejects. On top of them:
 *
 * - **Claude writes, or nobody does.** Where this desktop's short texts go to another server, or the route is refused,
 *   `write` says so and sends nothing; `writerInfo` says the same before the tap.
 * - **One at a time per plugin, `WRITES_PER_HOUR` started an hour**: a call may take minutes and a dollar. A call a person waits
 *   for (`onText`, 2.28) is short, so it has a count of its own (`LIVE_PER_HOUR`) and does not wait for a long one.
 * - `best` is `WATERPLANE_WRITER_MODEL` (default opus), `cheaper` is sonnet.
 */
import { BRAND, PLUGIN_WRITE_MAX_INPUT, type PluginWriteAnswer, type PluginWriteRequest } from "@waterplane/shared";
import { DEFAULT_BACKEND } from "../backends/index.js";
import { claudeCallGoes } from "../billing.js";
import { claudeConfigDir } from "../claudeconfig.js";
import { env } from "../env.js";
import { haltRefusal } from "../halt.js";
import { runCompletionTask, sidecarPlan, writeRefusal, type SidecarPlan } from "../sidecar.js";
import { ASK_MODEL_MAX_INPUT, neutralDir, type AskModelDeps } from "./pluginask.js";

/** Calls one plugin may START in any hour. */
export const WRITES_PER_HOUR = 6;
export const LIVE_PER_HOUR = 40;
const HOUR = 3_600_000;

const writing = new Set<string>();
const started = new Map<string, number[]>();
/** Forget every count (tests only). */
export function resetWriteLimits(): void { writing.clear(); started.clear(); }

export const writerModel = (writer: "best" | "cheaper"): string => (writer === "cheaper" ? "sonnet" : env("WRITER_MODEL")?.trim() || "opus");

const GOES = {
  login: "The words go to Anthropic, on this desktop's Claude sign-in.",
  key: "The words go to Anthropic, on this desktop's API key, paid per use.",
  elsewhere: "The words go to the cloud or address this desktop's Claude is set to.",
} as const;

/** `api.writerInfo`: who would write and where the words go, or why nobody can. Reads the set-up, asks nobody. */
export function writerInfoOf(writer: "best" | "cheaper", plan: SidecarPlan = sidecarPlan("summary")): { model: string; goes: string } | { why: string } {
  const no = writeRefusal(plan);
  if (no) return { why: no };
  return { model: writerModel(writer), goes: GOES[claudeCallGoes({ ...process.env, ...DEFAULT_BACKEND.spawnEnv }, claudeConfigDir()) ?? "login"] };
}

/** A refusal sentence, or null after noting that `lane` (a plugin, or its answers) started one (the caller must give it back). */
function takeTurn(lane: string, most: number, now: number): string | null {
  if (writing.has(lane)) return "A text is being written already; this one was not started.";
  const recent = (started.get(lane) ?? []).filter((t) => now - t < HOUR);
  started.set(lane, recent);
  if (recent.length >= most) {
    const min = Math.max(1, Math.ceil((recent[0]! + HOUR - now) / 60_000));
    return `${most} ${most === LIVE_PER_HOUR ? "answers" : "long texts"} were started in the last hour, which is the most this desktop allows; nothing was sent. Try again in ${min} ${min === 1 ? "minute" : "minutes"}.`;
  }
  recent.push(now);
  writing.add(lane);
  return null;
}

export async function writeFor(pluginId: string, deps: Pick<AskModelDeps, "complete" | "meter" | "halted" | "cwd">, req: PluginWriteRequest): Promise<PluginWriteAnswer> {
  try {
    const system = req?.system, prompt = req?.prompt;
    if (typeof system !== "string" || typeof prompt !== "string") return { ok: false, why: "A text to write needs a system prompt and a prompt, both text." };
    if (req.writer !== "best" && req.writer !== "cheaper") return { ok: false, why: "A text to write names its writer: best or cheaper." };
    if (!prompt.trim()) return { ok: false, why: "There is nothing to write from: the prompt is empty." };
    // The system prompt is an argument of the process, the prompt goes on stdin: only the second may be long.
    if (system.length > ASK_MODEL_MAX_INPUT) return { ok: false, why: `The instructions are longer than ${ASK_MODEL_MAX_INPUT} characters; nothing was sent.` };
    if (prompt.length > PLUGIN_WRITE_MAX_INPUT) return { ok: false, why: `The material is longer than ${PLUGIN_WRITE_MAX_INPUT} characters; nothing was sent.` };
    if (req.signal?.aborted) return { ok: false, why: "The writing was stopped." };
    const no = (deps.halted ?? haltRefusal)() ?? writeRefusal();
    if (no) return { ok: false, why: no };
    const t0 = Date.now(), model = writerModel(req.writer);
    const onText = typeof req.onText === "function" ? req.onText : null, lane = onText ? `${pluginId} live` : pluginId;
    const busy = takeTurn(lane, onText ? LIVE_PER_HOUR : WRITES_PER_HOUR, t0);
    if (busy) return { ok: false, why: busy };
    try {
      const run = await (deps.complete ?? runCompletionTask)({
        cwd: (deps.cwd ?? neutralDir)(), system, prompt, model, long: { ...(req.signal ? { signal: req.signal } : {}), ...(onText ? { onText } : {}) },
      });
      if (!run.ok) return { ok: false, why: run.why };
      const u = run.usage;
      if (u) deps.meter({ service: "claude", model, kind: `plugin:${pluginId}`, inTok: u.inTok + u.cacheRead + u.cacheWrite, outTok: u.outTok, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite, ...(run.usd != null ? { usd: run.usd } : {}), ts: Date.now() });
      return { ok: true, text: run.text, ms: Date.now() - t0, model, usd: run.usd ?? null };
    } finally { writing.delete(lane); }
  } catch (e) {
    console.error(`[${BRAND.slug}] plugin ${pluginId}: write failed: ${(e as Error)?.message ?? String(e)}`.slice(0, 400));
    return { ok: false, why: "The writing failed on the desktop; its log says why." };
  }
}
