/**
 * The session view's subagents: which get a row with a name, and what is said over and under them.
 *
 * Its own slice, imported directly (see `cplotSession.ts`).
 */
import { fmtCount, type AgentRun } from "@waterplane/shared";
import { fmtTokens } from "../kit/chart/chartFmt.ts";
import type { TimeSpan } from "../kit/chart/time/timeGeom.ts";
import { agentConcurrency, agentPeak } from "./cplotAgents.ts";
import { agentTop } from "./cplotAgentTop.ts";
import { fmtGap } from "./cplotAxis.ts";
import { MIN_ZOOM_MS } from "./cplotSession.ts";
import { cents } from "./cplotSessionWords.ts";

/** This many get a row each, the dearest first; the others share one row until it is opened. */
export const NAMED_AGENTS = 6;

export interface AgentRows {
  /** A named row each. */
  named: AgentRun[];
  /** What shares the last row; empty when all have one of their own. */
  rest: AgentRun[];
  /** How many ran outside the stretch shown. */
  outside: number;
}
/** The rows for the stretch shown. One left over gets its own row: a row that says "1 more" is no shorter. */
export function agentRows(agents: readonly AgentRun[], shown: TimeSpan): AgentRows {
  const seen = agents.filter((a) => (a.running || a.endAt >= shown.from) && a.at <= shown.to);
  const all = agentTop(seen, undefined, seen.length).map((r) => r.run), n = all.length <= NAMED_AGENTS + 1 ? all.length : NAMED_AGENTS;
  return { named: all.slice(0, n), rest: all.slice(n), outside: agents.length - seen.length };
}

/** One subagent's price, or its tokens where it has none. */
export const agentPrice = (a: AgentRun): string => (a.costUsd != null ? cents(a.costUsd) : `${fmtTokens(a.tok)} tokens`);

/** The shared row's words. Dollars only where every one of them has a price: a part is never passed off as the sum. */
export function restWords(rest: readonly AgentRun[]): string {
  const sum = rest.every((a) => a.costUsd != null) ? cents(rest.reduce((n, a) => n + a.costUsd!, 0)) : `${fmtTokens(rest.reduce((n, a) => n + a.tok, 0))} tokens`;
  return `${rest.length} more · ${sum}`;
}

export function outsideLine(r: AgentRows): string | null {
  const all = r.named.length + r.rest.length + r.outside;
  if (!r.outside) return null;
  if (r.outside === all) return all === 1 ? "It did not run in the stretch shown." : `None of the ${all} ran in the stretch shown.`;
  return `${r.outside} of the ${all} ran outside the stretch shown.`;
}

export function agentsHeadline(agents: readonly AgentRun[]): string {
  const n = agents.length, live = agents.filter((a) => a.running).length;
  if (n === 1) {
    const a = agents[0]!, ms = a.endAt - a.at;
    return live ? "1 subagent is still running" : ms >= 60_000 ? `1 subagent ran for ${fmtGap(ms)}` : "1 subagent ran, for under a minute";
  }
  if (live === n) return `${n} subagents are running`;
  const most = agentConcurrency([...agents]);
  const how = most >= n ? "at the same time" : most > 1 ? `, up to ${most} at the same time` : "one after another";
  return `${n} subagents ran${how.startsWith(",") ? "" : " "}${how}${live ? `, ${live} still running` : ""}`;
}

/** The middle length, and the largest window any of them held. */
export function agentsFacts(agents: readonly AgentRun[]): string | null {
  const out: string[] = [];
  const done = agents.filter((a) => !a.running && a.endAt > a.at).map((a) => a.endAt - a.at).sort((a, b) => a - b);
  if (done.length > 1) { const mid = done[(done.length - 1) >> 1]!; out.push(`Half of them took ${mid < 60_000 ? "a minute" : fmtGap(mid)} or less.`); }
  const peak = agentPeak([...agents]);
  if (peak != null && agents.length > 1) out.push(`The largest window one of them held was ${fmtCount(peak)}.`);
  return out.length ? out.join(" ") : null;
}

/** The subagents' own stretch, with a little air, when it is a small part of the axis: worth a door of its own. */
export function agentsSpan(agents: readonly AgentRun[], whole: TimeSpan): TimeSpan | null {
  if (!agents.length) return null;
  const from = Math.min(...agents.map((a) => a.at)), to = Math.max(...agents.map((a) => (a.running ? whole.to : a.endAt)));
  const len = Math.max(to - from, MIN_ZOOM_MS), pad = len * 0.08;
  const z = { from: Math.max(whole.from, from - pad), to: Math.min(whole.to, Math.max(to, from + len) + pad) };
  return z.to - z.from < (whole.to - whole.from) * 0.4 && z.to - z.from >= MIN_ZOOM_MS ? z : null;
}

/** A name cut to the room it has, at the rows' 13 px. */
export function cutName(s: string, room: number): string {
  const n = Math.max(6, Math.floor(room / 7));
  return s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`;
}
