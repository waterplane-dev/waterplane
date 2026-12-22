/**
 * **How many agents are running on the desktop at once** — every session whose
 * main loop is mid-turn, plus every subagent running under any session — and
 * the person's two marks for "that is a lot" and "that is too many".
 *
 * Why a count at all: one prompt that fans out to thirty agents spends one
 * account's usage thirty ways at once and loads the desktop with thirty CLI
 * processes, and nothing on screen added that up — the session rows each say
 * "3 agents", and the sum was left to the reader.
 *
 * The strip that draws it (`LocalRtBar`) is mounted beside `App`, so it cannot
 * read `App`'s session list: `sessionTabs.ts`'s arrangement — ONE writer
 * (`noteAgentCount`, from `core/sessions/useAgentCountBridge.ts`), one
 * subscription. The pure half (the sum, the marks, the level) is node-tested in
 * `agentCount.test.mjs`.
 *
 * **It observes, it never steers**: nothing here stops an agent or refuses a
 * launch. The marks colour the number and raise one toast on the way UP.
 */
import { useEffect, useRef, useState } from "react";
import { LS, lsJson, lsSetJson } from "./storage.ts";

// The rule and the sum are shared with the desktop's own record (`shared/agentcount.ts`),
// so the live number and the recorded line count the same thing.
export { countAgents, type AgentCount, type AgentRow } from "@waterplane/shared";
import type { AgentCount } from "@waterplane/shared";

/** The two marks: above `warn` is amber, above `alarm` is red. `0` is off. */
export interface AgentWarnCfg { warn: number; alarm: number }

export const AGENT_WARN_DEFAULT: AgentWarnCfg = { warn: 10, alarm: 30 };

/** The steps a mark moves through in Settings; `0` (off) sits past the top. */
export const AGENT_WARN_STEPS = [3, 5, 8, 10, 15, 20, 25, 30, 40, 50, 75, 100] as const;

function cleanMark(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 999 ? v : fallback;
}

/** A stored value off any shape an older build or a hand edit left behind;
 *  garbage falls back to the default per mark, never to "off". */
export function cleanAgentWarn(raw: unknown): AgentWarnCfg {
  const o = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  return { warn: cleanMark(o.warn, AGENT_WARN_DEFAULT.warn), alarm: cleanMark(o.alarm, AGENT_WARN_DEFAULT.alarm) };
}

export type AgentLevel = "ok" | "warn" | "alarm";

/** "More than N": a count AT the mark is still fine. */
export function agentLevel(total: number, cfg: AgentWarnCfg): AgentLevel {
  if (cfg.alarm > 0 && total > cfg.alarm) return "alarm";
  if (cfg.warn > 0 && total > cfg.warn) return "warn";
  return "ok";
}

const RANK: Record<AgentLevel, number> = { ok: 0, warn: 1, alarm: 2 };

/** Did the level go UP? Only a rise is worth a toast; falling back is quiet. */
export function levelRose(prev: AgentLevel, next: AgentLevel): boolean {
  return RANK[next] > RANK[prev];
}

/** The count in words, split — a total is never said without its parts. */
export function agentCountText(c: AgentCount): string {
  const s = `${c.sessions} session${c.sessions === 1 ? "" : "s"} working`;
  const a = `${c.subagents} subagent${c.subagents === 1 ? "" : "s"}`;
  const w = c.waiting > 0 ? `; ${c.waiting} more session${c.waiting === 1 ? "" : "s"} waiting on ${c.waiting === 1 ? "its" : "their"} subagents` : "";
  return `${c.total} agent${c.total === 1 ? "" : "s"} running at once on the desktop: ${s} + ${a}${w}`;
}

/** The toast for a rise into `level`. */
export function agentWarnText(c: AgentCount, level: AgentLevel, cfg: AgentWarnCfg): string {
  const mark = level === "alarm" ? cfg.alarm : cfg.warn;
  return `${agentCountText(c)} — more than your ${level === "alarm" ? "limit" : "warning"} of ${mark}`;
}

export function loadAgentWarn(): AgentWarnCfg {
  return cleanAgentWarn(lsJson<unknown>(LS.agentWarn, null));
}

export function saveAgentWarn(v: AgentWarnCfg): void {
  lsSetJson(LS.agentWarn, cleanAgentWarn(v));
}

// ── History and dismissal (pure) ────────────────────────────────────────────

/** One reading of the count, for the graph on *This desktop*. */
export interface AgentSample { at: number; total: number; sessions: number; subagents: number; waiting: number }

/** A reading every this-many ms while the app runs, plus one on every change. */
export const AGENT_SAMPLE_MS = 10_000;
/** An hour of readings at the steady cadence. Memory only: a reload starts again. */
export const AGENT_RING = 360;

/** The ring with `s` appended, oldest dropped past `cap`. */
export function pushAgentSample(ring: readonly AgentSample[], s: AgentSample, cap = AGENT_RING): AgentSample[] {
  const next = [...ring, s];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

/**
 * One value per reading for the graph — with a `null` wherever the phone was
 * not watching (two readings further apart than three ticks: the page slept).
 * A break is drawn as a break, never bridged: an hour in a pocket is not an
 * hour at a steady count.
 */
export function agentSeries(ring: readonly AgentSample[], pick: (s: AgentSample) => number = (s) => s.total): (number | null)[] {
  const out: (number | null)[] = [];
  for (let i = 0; i < ring.length; i++) {
    const cur = ring[i], prev = ring[i - 1];
    if (!cur) continue;
    if (prev && cur.at - prev.at > AGENT_SAMPLE_MS * 3) out.push(null);
    out.push(pick(cur));
  }
  return out;
}

/**
 * Is the strip shown BECAUSE of the count? Past a mark, unless the person
 * closed it at this level or higher. A rise past the level it was closed at
 * brings it back — closing the amber strip is not closing the red one.
 */
export function stripForced(level: AgentLevel, dismissed: AgentLevel | null): boolean {
  if (level === "ok") return false;
  return dismissed == null || RANK[level] > RANK[dismissed];
}

/** One session's share of the count, for the list on *This desktop*. */
export interface AgentSessionRow {
  id: string;
  label: string;
  repo: string;
  /** Its own turn is running. */
  working: boolean;
  /** What each subagent under it is doing (`SessionAgent.what`). */
  agents: { what: string; model?: string; startedAt: number }[];
}

/** Busiest first: most agents, then a working main loop, then by name. */
export function orderAgentRows(rows: readonly AgentSessionRow[]): AgentSessionRow[] {
  const n = (r: AgentSessionRow) => r.agents.length + (r.working ? 1 : 0);
  return rows.filter((r) => n(r) > 0).sort((a, b) => n(b) - n(a) || a.label.localeCompare(b.label));
}

// ── The desktop's record: which window the graph shows (pure) ─────────────

/** The windows the graph steps through; the desktop keeps `AGENT_KEEP_DAYS` of readings. */
export const AGENT_SPANS = [
  { key: "1h", label: "1 h", ms: 3_600_000 },
  { key: "6h", label: "6 h", ms: 6 * 3_600_000 },
  { key: "24h", label: "24 h", ms: 24 * 3_600_000 },
  { key: "7d", label: "7 d", ms: 7 * 86_400_000 },
  { key: "30d", label: "30 d", ms: 30 * 86_400_000 },
  { key: "90d", label: "90 d", ms: 90 * 86_400_000 },
] as const;
export type AgentSpanKey = (typeof AGENT_SPANS)[number]["key"];

export function spanMs(key: AgentSpanKey): number {
  return AGENT_SPANS.find((s) => s.key === key)?.ms ?? 3_600_000;
}

/** The window a view shows: ending `end`, or now when `end` is null (the live edge). */
export function agentWindow(end: number | null, span: number, now: number): { from: number; to: number } {
  const to = end ?? now;
  return { from: to - span, to };
}

/**
 * One window older (`-1`) or newer (`+1`). Stepping newer onto or past now
 * returns null: the live edge, which keeps moving with the clock.
 */
export function stepAgentWindow(end: number | null, span: number, dir: -1 | 1, now: number): number | null {
  const next = (end ?? now) + dir * span;
  return next >= now ? null : next;
}

/** Is there anything recorded before this window? */
export function olderExists(from: number, oldest: number | null): boolean {
  return oldest != null && oldest < from;
}

// ── The store ───────────────────────────────────────────────────────────────

export interface AgentSnapshot {
  /** Null until `App` has published a session list — absent, never a 0. */
  count: AgentCount | null;
  rows: readonly AgentSessionRow[];
  samples: readonly AgentSample[];
  level: AgentLevel;
  /** The level the person closed the forced strip at; null when not closed. */
  dismissed: AgentLevel | null;
}

let snap: AgentSnapshot = { count: null, rows: [], samples: [], level: "ok", dismissed: null };
const listeners = new Set<(s: AgentSnapshot) => void>();
let ticker: ReturnType<typeof setInterval> | null = null;

function emit(next: AgentSnapshot): void {
  snap = next;
  for (const fn of listeners) fn(snap);
}

function sampleNow(): void {
  const c = snap.count;
  if (!c) return;
  emit({ ...snap, samples: pushAgentSample(snap.samples, { at: Date.now(), ...c }) });
}

/**
 * The one writer: the count, the rows behind it and its level. A change of the
 * count is a reading of its own; the steady tick adds one every
 * `AGENT_SAMPLE_MS` so a flat stretch is drawn as flat, not as two points.
 * Falling back to `ok` forgets a close, so the next warning shows again.
 */
export function noteAgentCount(c: AgentCount, rows: readonly AgentSessionRow[], level: AgentLevel): void {
  const changed = !snap.count || snap.count.total !== c.total || snap.count.sessions !== c.sessions || snap.count.subagents !== c.subagents || snap.count.waiting !== c.waiting;
  emit({ ...snap, count: c, rows, level, dismissed: level === "ok" ? null : snap.dismissed });
  if (changed) sampleNow();
  if (!ticker && typeof window !== "undefined") ticker = setInterval(sampleNow, AGENT_SAMPLE_MS);
}

/** The forced strip's ×: hidden until the count climbs past a higher mark. */
export function dismissAgentStrip(): void {
  emit({ ...snap, dismissed: snap.level });
}

/** `useLink`'s shape: select, compare by identity, re-render only on a change. */
export function useAgents<T>(select: (s: AgentSnapshot) => T): T {
  const sel = useRef(select);
  sel.current = select;
  const [v, setV] = useState<T>(() => select(snap));
  useEffect(() => {
    const fn = (s: AgentSnapshot) => {
      const next = sel.current(s);
      setV((prev) => (Object.is(prev, next) ? prev : next));
    };
    listeners.add(fn);
    fn(snap);
    return () => { listeners.delete(fn); };
  }, []);
  return v;
}

export const useAgentCount = (): AgentCount | null => useAgents((s) => s.count);
export const useAgentForced = (): boolean => useAgents((s) => stripForced(s.level, s.dismissed));
