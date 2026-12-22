/**
 * **How many agents run at once on a desktop — the one rule both ends count by,
 * and the history the desktop keeps of it.**
 *
 * The phone's strip and *This desktop* section count live off the session list
 * (`web/agentCount.ts`); the desktop records the same count to disk so the graph
 * reaches back weeks and survives a reload (`host/agentcountlog.ts`,
 * `GET /api/host/agentcount`). One predicate (`agentRowOf`) and one sum
 * (`countAgents`), so the live number and the recorded line never disagree.
 *
 * Pure, no clock of its own.
 */
import { blockOf } from "./block.js";
import { isMcpTask } from "./runningwords.js";
import { sessionWaits } from "./waiting.js";
import type { SessionAgent, SessionInfo } from "./wire/session.js";

/** What one session contributes: is its own turn running, and how many subagents run under it. */
export interface AgentRow { working: boolean; agents: number }

export interface AgentCount {
  /** Sessions whose main loop is mid-turn. */
  sessions: number;
  /** Subagents running under any session. */
  subagents: number;
  total: number;
  /**
   * Sessions whose own turn has ended but which still have subagents running
   * (the terminal's "Waiting for 1 dynamic workflow to finish"). NOT in
   * `total`: such a session runs no model of its own, its work is counted
   * through its subagents — this only says how many sessions stand behind them.
   */
  waiting: number;
}

/**
 * One session's share, by the row badge's own rule (`web/attention.ts`
 * `sessionStatus` = "coding"), narrowed to a main loop mid-turn: running, behind
 * no outside wall, not waiting on the person, not a turnless shell, not idle. A
 * session `coding` only because of agents under it is counted through those
 * agents, never twice. A backgrounded MCP call is one tool call, not a model
 * running: not counted.
 */
export function agentRowOf(s: SessionInfo, turnless: boolean): { working: boolean; agents: SessionAgent[] } {
  const working = s.running && !blockOf(s) && !sessionWaits(s) && !turnless && !s.idle;
  const agents = s.running ? (s.agents ?? []).filter((a) => !isMcpTask(a)) : [];
  return { working, agents };
}

export function countAgents(rows: readonly AgentRow[]): AgentCount {
  let sessions = 0;
  let subagents = 0;
  let waiting = 0;
  for (const r of rows) {
    const n = Math.max(0, r.agents | 0);
    if (r.working) sessions++;
    else if (n > 0) waiting++;
    subagents += n;
  }
  return { sessions, subagents, total: sessions + subagents, waiting };
}

// ── The recorded history ────────────────────────────────────────────────────

/**
 * One recorded reading: the count from `at` on. `s` sessions working, `a`
 * subagents, `w` sessions waiting on theirs (total = s + a). Written on every
 * change and as a heartbeat every `AGENT_HEARTBEAT_MS` while the desktop runs.
 */
export interface AgentCountReading { at: number; s: number; a: number; w: number }

/** A reading is rewritten unchanged this often, so a quiet stretch is told from a desktop that was off. */
export const AGENT_HEARTBEAT_MS = 5 * 60_000;
/** A reading stands for at most this long: past it, with nothing newer, the desktop was not recording. */
export const AGENT_GAP_MS = AGENT_HEARTBEAT_MS + 2 * 60_000;
/** How long the desktop keeps readings. */
export const AGENT_KEEP_DAYS = 90;
/** Points per answer: about one per pixel of a phone-wide graph. */
export const AGENT_STEPS = 360;
/** The finest step: a coarser record than this is not taken. */
export const AGENT_MIN_STEP_MS = 10_000;

/** `GET /api/host/agentcount?from=&to=`: the window cut into equal steps. */
export interface AgentCountHistory {
  ok: true;
  from: number;
  to: number;
  stepMs: number;
  /** Per step, the HIGHEST of each count while it lasted; `null` where the desktop was not recording. */
  total: (number | null)[];
  subagents: (number | null)[];
  waiting: (number | null)[];
  /** The first reading this desktop still keeps, or null with none. */
  oldest: number | null;
}

/**
 * Cut `[from, to)` into `steps` equal steps; each gets the highest count of
 * every reading in force during it. A reading is in force from its `at` until
 * the next one, at most `AGENT_GAP_MS`, and never past `now`. A step no reading
 * covers is `null`: a stretch the desktop was off is a break, never bridged.
 * `readings` must be sorted by `at` and start with the last one before `from`
 * (when there is one), so the count carried into the window is known.
 */
export function agentCountSteps(
  readings: readonly AgentCountReading[], from: number, to: number, steps: number, now: number, gapMs = AGENT_GAP_MS,
): Pick<AgentCountHistory, "stepMs" | "total" | "subagents" | "waiting"> {
  const n = Math.max(1, Math.floor(steps));
  const stepMs = Math.max(1, (to - from) / n);
  const total: (number | null)[] = new Array(n).fill(null);
  const subagents: (number | null)[] = new Array(n).fill(null);
  const waiting: (number | null)[] = new Array(n).fill(null);
  const up = (arr: (number | null)[], i: number, v: number) => { const c = arr[i]; if (c == null || v > c) arr[i] = v; };
  for (let k = 0; k < readings.length; k++) {
    const r = readings[k]!;
    const next = readings[k + 1];
    const end = Math.min(next ? next.at : Infinity, r.at + gapMs, now);
    const a = Math.max(r.at, from), b = Math.min(end, to);
    if (b <= a && !(r.at >= from && r.at < to)) continue;
    const i0 = Math.max(0, Math.floor((a - from) / stepMs));
    const i1 = Math.min(n - 1, Math.max(i0, Math.ceil((b - from) / stepMs) - 1));
    for (let i = i0; i <= i1; i++) {
      up(total, i, r.s + r.a);
      up(subagents, i, r.a);
      up(waiting, i, r.w);
    }
  }
  return { stepMs, total, subagents, waiting };
}

/** A line off disk, or null: lenient, never repaired. */
export function cleanAgentReading(v: unknown): AgentCountReading | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const int = (x: unknown) => typeof x === "number" && Number.isInteger(x) && x >= 0 && x < 100_000;
  if (typeof o.at !== "number" || !Number.isFinite(o.at) || !int(o.s) || !int(o.a) || !int(o.w)) return null;
  return { at: o.at, s: o.s as number, a: o.a as number, w: o.w as number };
}
