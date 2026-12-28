/**
 * Which backend a WORKSPACE session starts on when the person named none (R-workspaces-007).
 *
 * A workspace is for people who may have no Claude account at all, so its default is: claude when
 * `claude auth status` says signed in (`doctorclaude.ts` `claudeSignInState`, cached, the same
 * reading the doctor and the sign-in gate use); claude-local when it says signed OUT and Ollama
 * answers with a model that fits this desktop's memory budget; otherwise claude, whose own sign-in
 * flow then takes over. An unreadable answer is claude too: a wrong guess would start the person's
 * work on the wrong backend. The person's explicit backend ALWAYS wins, no cloud model is asked to
 * decide, and nothing here ever pulls a model.
 *
 * Chosen on a person's OWN create (`routes/session.ts`), never for a backlog, schedule or intent
 * start: those never become a local-model start behind the memory gate that reads `launch.backend`.
 */
import type { LaunchOpts } from "@waterplane/shared";
import { claudeLocalUrl } from "./backends/claude-local.js";
import { claudeSignInState } from "./doctorclaude.js";
import { parsePs, runsElsewhere } from "./localrt.js";

/**
 * The most memory a local model may peak at on this desktop (the owner's rule: one local model job at a
 * time, ≤ 10 GB, after an overload crash took Tailscale down with it). Weights are what the catalogue
 * reports; the runner needs more than that for the context, so `LOCAL_MODEL_HEADROOM` scales them.
 */
export const LOCAL_MODEL_BUDGET_BYTES = 10e9;
export const LOCAL_MODEL_HEADROOM = 1.25;

/** How long the readings may take before the start goes on as claude (the sign-in probe alone can take 15 s). */
export const WORKSPACE_PROBE_MS = 4000;

/** One model Ollama lists: its weights on disk (null when unreported) and whether a runner has it loaded now. */
export interface LocalModelFact {
  readonly id: string;
  readonly sizeBytes: number | null;
  readonly loaded: boolean;
}

export interface WorkspaceBackendFacts {
  /** `claude auth status`: signed in, signed out, or unreadable (null). */
  readonly signedIn: "in" | "out" | null;
  /** The chat models Ollama lists (empty = not reachable or none pulled). */
  readonly localModels: readonly LocalModelFact[];
}

/**
 * The model a workspace session starts on: among those whose weights fit the budget, one already
 * LOADED (no new memory, no load wait) first, else the smallest; ties by id. null when none fits or no
 * size is known: an unknown size is never assumed to fit, and a model is never chosen by list order.
 */
export function pickLocalModel(models: readonly LocalModelFact[]): string | null {
  const fits = models.filter((m) => m.sizeBytes !== null && m.sizeBytes * LOCAL_MODEL_HEADROOM <= LOCAL_MODEL_BUDGET_BYTES);
  fits.sort((a, b) => Number(b.loaded) - Number(a.loaded) || (a.sizeBytes as number) - (b.sizeBytes as number) || a.id.localeCompare(b.id));
  return fits[0]?.id ?? null;
}

/**
 * The policy gate: does THIS create get a workspace default backend? Only a person's own FRESH start in a
 * workspace that named no backend. A resume (any form) belongs to the conversation's own backend, and
 * backlog, schedule and intent starts never reach this (they do not pass through the create route).
 */
export function choosesWorkspaceBackend(
  inWorkspace: boolean, launch: LaunchOpts | undefined,
  msg: { resumeMode?: unknown; resume?: unknown; resumeSessionId?: unknown },
): boolean {
  return inWorkspace && !launch?.backend && !msg.resumeMode && !msg.resume && !msg.resumeSessionId;
}

/** Pure choice: the launch options a workspace session starts with. */
export function chooseWorkspaceLaunch(launch: LaunchOpts, facts: WorkspaceBackendFacts): LaunchOpts {
  if (launch.backend) return launch; // an explicit choice wins, always
  const local = facts.signedIn === "out" ? pickLocalModel(facts.localModels) : null;
  return local ? { ...launch, backend: "claude-local", model: local } : launch; // absent = claude (and its sign-in flow when signed out)
}

/** A name that is an embedding model, not a chat one (Ollama's catalogue lists both). */
const NOT_CHAT = /embed|rerank|bert/i;

/** Ollama's catalogue and loaded set as facts. Throws when Ollama does not answer. */
export async function readLocalModelFacts(): Promise<LocalModelFact[]> {
  const url = claudeLocalUrl();
  const get = async (path: string): Promise<unknown> => {
    const res = await fetch(`${url}${path}`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  const tags = (await get("/api/tags")) as { models?: Array<{ name?: unknown; size?: unknown; remote_host?: unknown; remote_model?: unknown; details?: { family?: unknown } }> };
  const loaded = new Set(parsePs(await get("/api/ps").catch(() => null)).map((m) => m.name));
  const out: LocalModelFact[] = [];
  for (const m of tags.models ?? []) {
    if (typeof m.name !== "string" || !m.name || NOT_CHAT.test(m.name) || NOT_CHAT.test(String(m.details?.family ?? ""))) continue;
    // Listed here and run on Ollama's servers: words are never sent there by a choice nobody made.
    if (runsElsewhere(m)) continue;
    const size = typeof m.size === "number" && Number.isFinite(m.size) && m.size > 0 ? m.size : null;
    out.push({ id: m.name, sizeBytes: size, loaded: loaded.has(m.name) });
  }
  return out;
}

const timedOut = Symbol("timed out");
const within = <T>(p: Promise<T>, ms: number): Promise<T | typeof timedOut> => {
  let timer: NodeJS.Timeout | undefined;
  const t = new Promise<typeof timedOut>((r) => { timer = setTimeout(() => r(timedOut), ms); timer.unref?.(); });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
};

/**
 * Reads the facts, then `chooseWorkspaceLaunch`. Never throws and never waits longer than
 * `deadlineMs`: any failed or slow reading degrades to claude (a late sign-in answer still lands in
 * its cache, so the next start has it).
 */
export async function workspaceLaunch(
  launch: LaunchOpts,
  bin: string,
  deps: {
    signIn?: (bin: string) => Promise<"in" | "out" | null>;
    models?: () => Promise<readonly LocalModelFact[]>;
    deadlineMs?: number;
  } = {},
): Promise<LaunchOpts> {
  if (launch.backend) return launch;
  const read = async (): Promise<LaunchOpts> => {
    const signIn = deps.signIn ?? ((b: string) => claudeSignInState(b));
    const signedIn = await signIn(bin);
    if (signedIn !== "out") return launch; // no need to ask Ollama at all
    const models = deps.models ?? readLocalModelFacts;
    return chooseWorkspaceLaunch(launch, { signedIn, localModels: await models().catch(() => []) });
  };
  try {
    const r = await within(read(), deps.deadlineMs ?? WORKSPACE_PROBE_MS);
    return r === timedOut ? launch : r;
  } catch {
    return launch;
  }
}
