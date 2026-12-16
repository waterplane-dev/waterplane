/**
 * **What the reach guard wrote, read for the phone** — and the one push it
 * asks for. The guard (`reachguardscript.ts`) is a LaunchAgent that runs
 * without this daemon; it writes its outage log and heartbeat into the state
 * dir, and this module only READS them.
 *
 *  - `readOutageReport()` — `GET /api/host/outages`: the last outages, the one
 *    still going, the heartbeat. Off macOS `supported: false` (no guard there).
 *    A file that cannot be read is an empty list, never an error page.
 *  - `onGuardPoke()` — `POST /api/host/reach-guard/poke`, local-process-only.
 *    The poke carries NO data: the host reads the guard's own state file and
 *    pushes the act it finds there once (a memory act or a Tailscale restart,
 *    by id, remembered on disk), or resolves that alert once the guard's
 *    outage of that cause has ended. So a caller can
 *    make the host re-read a file, and nothing more.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { REACH_CAUSES, parseOutageLog, type ReachCause, type ReachOutageReport } from "@waterplane/shared";
import { readJsonGuarded, writeJsonAtomic } from "./jsonstore.js";
import { GUARD_STATE_NAME, OUTAGE_LOG_NAME } from "./reachguardscript.js";
import { reachGuardDir } from "./tailscaleguard.js";
import type { Notify } from "./notifytypes.js";

/** The tail read off the log: a year of outages is far under this. */
const TAIL_BYTES = 256 * 1024;
const PUSHED_NAME = "reach-guard-pushed.json";
/** An act older than this is history, not news: a host back after a day does not push it. */
const PUSH_FRESH_MS = 15 * 60_000;

interface GuardState {
  v?: number;
  lastBeat?: number | null;
  open?: { cause?: string; start?: number; actions?: string[] } | null;
  lastAction?: { id?: string; at?: number; kind?: string; why?: string; did?: string; stopped?: string[]; top?: { name?: string; rssMb?: number }[] } | null;
}

async function readState(dir: string): Promise<GuardState | null> {
  try { return JSON.parse(await readFile(join(dir, GUARD_STATE_NAME), "utf8")) as GuardState; } catch { return null; }
}

async function readTail(file: string): Promise<string> {
  try {
    const buf = await readFile(file);
    if (buf.length <= TAIL_BYTES) return buf.toString("utf8");
    const s = buf.subarray(buf.length - TAIL_BYTES).toString("utf8");
    return s.slice(s.indexOf("\n") + 1); // the first line is cut
  } catch { return ""; }
}

const isCause = (c: unknown): c is ReachCause => typeof c === "string" && (REACH_CAUSES as readonly string[]).includes(c);

export async function readOutageReport(platform = process.platform, dir = reachGuardDir()): Promise<ReachOutageReport> {
  if (platform !== "darwin") return { ok: true, supported: false, beatAt: null, version: null, ongoing: null, outages: [] };
  const [state, text] = await Promise.all([readState(dir), readTail(join(dir, OUTAGE_LOG_NAME))]);
  const o = state?.open;
  return {
    ok: true,
    supported: true,
    beatAt: typeof state?.lastBeat === "number" ? state.lastBeat : null,
    version: typeof state?.v === "number" ? state.v : null,
    ongoing: o && typeof o.start === "number"
      ? { start: o.start, cause: isCause(o.cause) ? o.cause : "unknown", action: Array.isArray(o.actions) && o.actions.length ? o.actions.join("; ") : null }
      : null,
    outages: parseOutageLog(text),
  };
}

type GuardAct = NonNullable<GuardState["lastAction"]>;
/** The two acts the host pushes: each its own attention key, pushed once, resolved when its outage ends. */
export type PushKind = "memory" | "tailscale";
const PUSH_KINDS: readonly PushKind[] = ["memory", "tailscale"];

/** The memory push, in words. Pure. */
export function memoryPushText(a: GuardAct): { title: string; body: string } {
  const did = a.did || "nothing unloaded";
  const stopped = (a.stopped ?? []).filter(Boolean);
  const top = (a.top ?? []).filter((t) => t.name && typeof t.rssMb === "number").slice(0, 3)
    .map((t) => `${t.name} ${((t.rssMb as number) / 1024).toFixed(1)} GB`).join(", ");
  const head = did.startsWith("unloaded ") ? did : stopped.length ? `stopped ${stopped.join(", ")}` : "nothing to unload";
  return {
    title: `Desktop memory ran out · ${head}`,
    body: `${a.why ? a.why.charAt(0).toUpperCase() + a.why.slice(1) + ". " : ""}The reach guard ${did}${stopped.length ? ` and stopped ${stopped.join(", ")}` : ""}.${top ? ` Holding the most now: ${top}.` : ""} Nothing outside its list of model runners was stopped.`,
  };
}

/** The Tailscale-restart push, in words. Pure. */
export function tailscalePushText(a: GuardAct): { title: string; body: string } {
  return {
    title: "Tailscale restarted on the desktop",
    body: `${a.why ? a.why.charAt(0).toUpperCase() + a.why.slice(1) + ", so the" : "The"} reach guard ran tailscale down and up: ${a.did || "no result read"}.`,
  };
}

/**
 * The decision behind a poke, pure: push this act, resolve alerts, or nothing.
 * `pushed` is the last act already pushed, per kind.
 */
export function pokeStep(state: GuardState | null, pushed: Partial<Record<PushKind, string>>, now: number): { push: (GuardAct & { kind: PushKind }) | null; resolve: PushKind[] } {
  const a = state?.lastAction;
  const kind = a && (PUSH_KINDS as readonly string[]).includes(a.kind ?? "") ? a.kind as PushKind : null;
  const fresh = !!a && !!kind && typeof a.id === "string" && typeof a.at === "number" && now - a.at < PUSH_FRESH_MS;
  const push = fresh && a!.id !== pushed[kind!] ? { ...a!, kind: kind! } : null;
  const resolve = PUSH_KINDS.filter((k) => k !== push?.kind && !!pushed[k] && state?.open?.cause !== k);
  return { push, resolve };
}

export interface PokeDeps {
  notify: Notify;
  resolveAttention(key: string, note: string): void;
  dir?: string;
  now?: number;
}

const RESOLVE_NOTE: Record<PushKind, string> = { memory: "memory back to normal", tailscale: "Tailscale reachable again" };

/** Answer a poke: read the guard's state, push once or resolve. Never throws. */
export async function onGuardPoke(d: PokeDeps): Promise<void> {
  const dir = d.dir ?? reachGuardDir();
  const pushedFile = join(dir, PUSHED_NAME);
  const raw = readJsonGuarded<{ id?: string | null; memory?: string | null; tailscale?: string | null; resolved?: PushKind[] }>(pushedFile, {});
  const pushed: Partial<Record<PushKind, string>> = {};
  const memoryId = raw.memory ?? raw.id; // a v1 file held the memory id as `id`
  if (typeof memoryId === "string") pushed.memory = memoryId;
  if (typeof raw.tailscale === "string") pushed.tailscale = raw.tailscale;
  const step = pokeStep(await readState(dir), pushed, d.now ?? Date.now());
  const resolved = new Set(Array.isArray(raw.resolved) ? raw.resolved : []);
  let changed = false;
  if (step.push) {
    const text = step.push.kind === "memory" ? memoryPushText(step.push) : tailscalePushText(step.push);
    d.notify(step.push.kind, { ...text, tag: step.push.kind, key: step.push.kind });
    pushed[step.push.kind] = step.push.id as string;
    resolved.delete(step.push.kind);
    changed = true;
  }
  for (const k of step.resolve) {
    if (resolved.has(k)) continue; // resolve once per push, not on every poke after it
    d.resolveAttention(k, RESOLVE_NOTE[k]);
    resolved.add(k);
    changed = true;
  }
  if (changed) {
    try { writeJsonAtomic(pushedFile, { ...pushed, resolved: [...resolved] }); } catch { /* a repeat push beats a lost one */ }
  }
}
