/**
 * What the start page's Agents view says (R-tabs-031): its lists, its one sentence and its numbers in words. Pure, so
 * that a count and the rows under it are one array and "at its limit" is one rule for the sentence and the tile.
 */
import type { LocalRuntimeSample, SessionInfo } from "@waterplane/shared";
import { sessionStatus } from "../../attention.ts";
import type { BackendList } from "../../backendCaps.ts";

const FINISHED = 3;

export interface AgentLists { waits: SessionInfo[]; working: SessionInfo[]; finished: SessionInfo[]; subagents: number }

/** Every open session in the one bucket `sessionStatus` gives it. The order inside a list never moves while a session works. */
export function agentLists(sessions: readonly SessionInfo[], backends: BackendList): AgentLists {
  const is = (k: string) => sessions.filter((s) => sessionStatus(s, backends) === k);
  // One that asks may have subagents still at work: they count, and stand under its card.
  const waits = is("wait").sort((a, b) => waitsSince(b) - waitsSince(a));
  const working = is("coding").sort((a, b) => b.createdAt - a.createdAt);
  return {
    waits, working,
    finished: is("done").filter((s) => s.lastTurnAt).sort((a, b) => (b.lastTurnAt ?? 0) - (a.lastTurnAt ?? 0)).slice(0, FINISHED),
    subagents: [...working, ...waits].reduce((n, s) => n + (s.agents?.length ?? 0), 0),
  };
}
const waitsSince = (s: SessionInfo): number => s.asking?.at ?? s.lastTurnAt ?? s.createdAt;

const some = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

export function agentsHeadline(l: AgentLists): string {
  const w = l.working.length, subs = l.subagents;
  const work = w === 0 ? (subs ? `${some(subs, "subagent")} ${subs === 1 ? "works" : "work"}` : "Nothing is running") : subs ? `${some(w, "session")} and ${some(subs, "subagent")} work` : `${some(w, "session")} ${w === 1 ? "works" : "work"}`;
  const n = l.waits.length;
  return n ? `${work}, ${n}\u00a0${n === 1 ? "waits" : "wait"} for you` : work;
}

/** The line under a name: a session named after its repo does not say it twice. */
export const underName = (label: string, repo: string, rest: string): string => [repo === label ? "" : repo, rest].filter(Boolean).join(" · ");

/** What a waiting session asks, in its own words; null when its screen shows a dialog nobody could read. */
export const waitText = (s: SessionInfo): string | null => (s.prompt?.question || s.asking?.text || "").trim() || null;

/** The one line under a working session's name. */
export function workSince(s: SessionInfo): number | null {
  return s.turnActive && s.turnStartedAt ? s.turnStartedAt : null;
}

/** The CPU counts as at its limit after half a minute of it, not for one busy reading. */
const HOT_PCT = 90, HOT_READINGS = 6;
export function cpuAtLimit(series: readonly (number | null)[]): boolean {
  const last = series.slice(-HOT_READINGS);
  return last.length === HOT_READINGS && last.every((v) => v != null && v >= HOT_PCT);
}

/** The open session that keeps the CPU busiest, once that is a whole core: what runs outside every session is not in this list. */
export function busiestSession(s: LocalRuntimeSample | null): { id: string; cores: number } | null {
  const top = s?.sys?.procs?.bySession?.[0];
  return top && top.cpuPct >= 100 ? { id: top.sessionId, cores: Math.round(top.cpuPct / 100) } : null;
}

export interface MachineFacts { cpu: boolean; memory: boolean; disk: boolean; busiest: string | null; next: string | null }
/** The line under the headline: what is wrong with the desktop, else what starts next, else nothing. */
export function machineLine(f: MachineFacts): string | null {
  const bad = [f.cpu ? `the CPU is at its limit${f.busiest ? ` (busiest session: ${f.busiest})` : ""}` : "", f.memory ? "memory is tight" : "", f.disk ? "the disk is nearly full" : ""].filter(Boolean);
  if (bad.length) { const t = bad.join(", "); return `${t[0]!.toUpperCase()}${t.slice(1)}.`; }
  return f.next ? `Next: ${f.next}.` : null;
}
