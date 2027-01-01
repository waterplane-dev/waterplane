/**
 * The session view's four charts over ONE time axis: what each draws, before it is a pixel.
 *
 * Its own slice, imported directly: not re-exported by the `contextPlot.ts` facade, whose surface is
 * pinned (`plotpins.test.mjs`). The axis is the piecewise one of `cplotAxis.ts`, whole or zoomed. A
 * run is `[t, value][]` with its steps already in it (held flat, then straight up), so cutting it at
 * a zoom's edge needs no geometry: the value there is the last one before it.
 */
import type { ContextEvent, ContextSample, ContextSeriesDoc } from "@waterplane/shared";
import { nearestByTime } from "../kit/chart/chartScale.ts";
import { niceTop, pctTop, zoomSpan, type TimeSpan } from "../kit/chart/time/timeGeom.ts";
import { fmtTokens } from "../kit/chart/chartFmt.ts";
import { lengthText } from "../kit/chart/time/timeWords.ts";
import { GAP_BREAK_MS, makePlot, timeScale, type TimeBreak } from "./cplotAxis.ts";
import { agentsEnd, heldSamples } from "./cplotHold.ts";

/** The part of the host's document the charts read. VS Code fills the same shape from its own log reader. */
export type SessionNumbers = Pick<ContextSeriesDoc,
  "samples" | "events" | "agents" | "agentCum" | "windowTok" | "autoCompactTok" | "autoCompactSet" | "models" | "truncated"
  | "usageTok" | "agentTok" | "split" | "agentSplit" | "cost" | "agentCost" | "unpricedTok" | "fastTok" | "fastUsd" | "skills">;

export type Step = [t: number, v: number];

// ── the shared time axis ──────────────────────────────────────────────────

export interface SessionAxis {
  w: number;
  from: number; to: number;
  /** The whole conversation, whatever is shown. */
  whole: TimeSpan;
  X: (t: number) => number;
  T: (x: number) => number;
  breaks: TimeBreak[];
  /** The last thing on record. The axis can end later: a usage limit's reset may still be ahead. */
  last: number;
  /** How precise a time has to be worded: the milliseconds shown, or more where a zoom has to name its day. */
  span: number;
}

/** The shortest stretch a drag may open. */
export const MIN_ZOOM_MS = 2 * 60_000;

/** How wide a pause is drawn: just room for its divider. */
const PAUSE_PX = 7;
/** From this many milliseconds on, `fmtAxisTime` puts the day before the clock. */
const NAMES_DAY = 36 * 3_600_000;
const dayKey = (t: number) => new Date(t).toDateString();
/** How precisely a zoomed stretch has to be worded: with its day when it crosses midnight or is not today. */
export const zoomWords = (z: TimeSpan, now: number): number =>
  dayKey(z.from) !== dayKey(z.to) || dayKey(z.to) !== dayKey(now) ? Math.max(z.to - z.from, NAMES_DAY) : z.to - z.from;

/** The axis starts at the first request: what came before it (a usage limit) is a sentence, never empty room. */
export function sessionAxis(w: number, doc: Pick<SessionNumbers, "samples" | "events" | "agents" | "skills">, zoom: TimeSpan | null, now = Date.now()): SessionAxis {
  const { samples } = doc, agents = doc.agents ?? [];
  const start = Math.min(...samples.map((s) => s.t), ...agents.map((a) => a.at), ...(doc.skills ?? []).map((s) => s.t));
  // The start is handed over as a mark of its own: a subagent or a skill can be before the first reading.
  const events: ContextEvent[] = Number.isFinite(start) ? [{ kind: "rebuild", t: start }, ...doc.events.filter((e) => e.t >= start)] : doc.events;
  const p = makePlot({ width: w, height: 100, pad: { top: 0, right: 0, bottom: 0, left: 0 }, samples, events, agents, refs: [], windowTok: null, breakPx: PAUSE_PX });
  const whole = { from: p.t0, to: p.t1 };
  const last = Math.max(p.t0, ...samples.map((s) => s.t), ...events.map((e) => e.t), agentsEnd(agents) ?? p.t0);
  if (!zoom) return { w, ...whole, whole, X: p.px, T: p.tx, breaks: p.breaks, last, span: p.t1 - p.t0 };
  const marks = [...samples.map((s) => s.t), ...agents.flatMap((a) => (a.ctx ?? []).map(([t]) => t))];
  const s = timeScale(marks, 0, w, zoom.from, zoom.to, PAUSE_PX);
  return { w, ...zoom, whole, X: s.px, T: s.tx, breaks: s.breaks, last, span: zoomWords(zoom, now) };
}

export interface Silence { from: number; to: number }
/** What a break leaves out: time in which nothing happened, and time that only leads up to a limit's reset. Never one for the other. */
export function breakParts(b: Silence, last: number): { quiet: Silence | null; wait: Silence | null } {
  if (b.to <= last) return { quiet: { from: b.from, to: b.to }, wait: null };
  return { quiet: last - b.from > GAP_BREAK_MS ? { from: b.from, to: last } : null, wait: { from: Math.max(b.from, last), to: b.to } };
}

/** A dragged stretch as the next zoom; null when it is too short to hold anything. */
export const zoomTo = (ax: SessionAxis, x0: number, x1: number): TimeSpan | null => zoomSpan(ax.T(x0), ax.T(x1), ax.whole, MIN_ZOOM_MS);

/** The part of a run inside a stretch, carried to both of its edges: held there, or on the slope when `slope`. */
export function clipRun(run: readonly Step[], from: number, to: number, slope = false): Step[] {
  let a = -1, b = run.length;
  run.forEach(([t], i) => { if (t < from) a = i; if (t > to && b === run.length) b = i; });
  const out = run.slice(a + 1, b).map(([t, v]): Step => [t, v]);
  const edge = (t: number): number | null => {
    let i = -1;
    run.forEach(([at], k) => { if (at <= t) i = k; });
    const p = run[i], q = run[i + 1];
    return !p ? null : slope && q && q[0] > p[0] ? p[1] + ((q[1] - p[1]) * (t - p[0])) / (q[0] - p[0]) : p[1];
  };
  const going = b < run.length;
  if (a >= 0 && (out.length || going)) out.unshift([from, edge(from)!]);
  if (going && out.length) out.push([to, slope ? edge(to)! : out[out.length - 1]![1]]);
  return out;
}

/** Values that stand until the next one, as the run a path goes through. */
export function heldRun(steps: readonly Step[], until?: number): Step[] {
  const out: Step[] = [];
  for (const [t, v] of steps) {
    const last = out[out.length - 1];
    if (last && last[0] < t) out.push([t, last[1]]);
    out.push([t, v]);
  }
  const last = out[out.length - 1];
  if (last && until != null && until > last[0]) out.push([until, last[1]]);
  return out;
}

/** The value standing at an instant; null before the first. */
export function valueAt(steps: readonly Step[], t: number): number | null {
  let v: number | null = null;
  for (const [at, x] of steps) { if (at > t) break; v = x; }
  return v;
}

/** Every instant a tap can land on: a request here, or a step of the subagents' spend. */
export function pickTimes(doc: SessionNumbers, ax: SessionAxis): number[] {
  return [...new Set([...doc.samples.map((s) => s.t), ...(doc.agentCum ?? []).map(([t]) => t)])]
    .filter((t) => t >= ax.from && t <= ax.to).sort((a, b) => a - b);
}
export const nearestPick = (times: readonly number[], t: number): number | null => nearestByTime(times, t, (x) => x);

// ── the window ────────────────────────────────────────────────────────────

export interface Drop { t: number; pre: number; post: number | null; event: ContextEvent }

export interface WindowRuns {
  /** The window as held, cut at every compaction that measured its size. */
  runs: Step[][];
  drops: Drop[];
  held: ContextSample[];
}

export function windowRuns(doc: Pick<SessionNumbers, "samples" | "events" | "agents">): WindowRuns {
  const held = heldSamples(doc.samples, doc.events, agentsEnd(doc.agents));
  const compacts = doc.events.filter((e) => e.kind === "compact");
  const cut = new Set(compacts.filter((e) => e.postTok != null).map((e) => e.t));
  const runs: Step[][] = [];
  held.forEach((s, i) => {
    const p = held[i - 1];
    if (!p || (p.t === s.t && cut.has(s.t) && s.tok < p.tok)) runs.push([]);
    runs[runs.length - 1]!.push([s.t, s.tok]);
  });
  const drops = compacts.map((event): Drop => ({
    t: event.t, post: event.postTok ?? null, event,
    pre: event.preTok ?? [...held].reverse().find((s) => s.t < event.t)?.tok ?? 0,
  }));
  return { runs, drops, held };
}

/** One stretch the account refused requests. The CLI logs one rejection per try; they share the reset they name. */
export interface LimitStretch { from: number; to: number; event: ContextEvent }
export function limitStretches(events: readonly ContextEvent[]): LimitStretch[] {
  const out: LimitStretch[] = [];
  for (const e of events) {
    if (e.kind !== "limit") continue;
    const same = out.find((l) => e.resetAt != null && l.event.resetAt === e.resetAt && !!l.event.weekly === !!e.weekly);
    if (!same) out.push({ from: e.t, to: e.resetAt ?? e.t, event: e });
  }
  return out;
}

export interface AxisTop { top: number; ticks: { v: number; label: string }[]; /** The top as a share of the window; null on a token axis. */ pct: number | null }

/** The window's axis, in fixed steps: 25, 50 or 100% of it, and whole 50s past that. Tokens where no window is known. */
export function windowTop(windowTok: number | null, peak: number): AxisTop {
  if (!windowTok) {
    const top = niceTop(peak);
    return { top, pct: null, ticks: [{ v: 0, label: "" }, { v: top / 2, label: fmtTokens(top / 2) }, { v: top, label: fmtTokens(top) }] };
  }
  const p = (peak / windowTok) * 100, pct = p > 100 ? Math.ceil(p / 50) * 50 : pctTop(p);
  const at = (x: number) => ({ v: (windowTok * x) / 100, label: x ? `${x}%` : "" });
  return { top: (windowTok * pct) / 100, pct, ticks: [at(0), at(pct / 2), at(pct)] };
}

// ── labels that keep clear of each other ──────────────────────────────────

export interface Box { x: number; y: number; w: number; h: number }
export interface Tag { x: number; y: number; text: string; anchor: "start" | "end" }
/** A label's width at the charts' 11 px, a little generous: nothing here can measure text. */
export const textW = (s: string, px = 11): number => s.length * px * 0.6;
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Whether a box lies on a held line: its steps run straight across or straight up, so each is a thin box of its own. */
export const onLine = (b: Box, pts: readonly { x: number; y: number }[]): boolean => pts.some((q, i) => {
  const p = pts[i - 1] ?? q;
  return hits(b, { x: Math.min(p.x, q.x) - 2, y: Math.min(p.y, q.y) - 2, w: Math.abs(p.x - q.x) + 4, h: Math.abs(p.y - q.y) + 4 });
});

/**
 * A place for each dot's words, newest first: beside it, over or under. Never over another label, and never over what is
 * drawn (`covers`): a dot whose words fit nowhere keeps its mark and goes without, and a tap still reads it.
 */
export function placeTags(dots: readonly { x: number; y: number; text: string }[], taken: readonly Box[], w: number, covers: (b: Box) => boolean = () => false): Tag[] {
  const used = [...taken], out: Tag[] = [];
  for (const d of [...dots].reverse()) {
    const tw = textW(d.text);
    const spot = ([["end", -8, -9], ["start", 9, 15], ["start", 8, -9], ["end", -8, 15], ["end", -8, -18], ["start", 8, -18]] as const).map(([anchor, dx, dy]) => {
      const x = d.x + dx, y = d.y + dy;
      return { tag: { x, y, text: d.text, anchor }, box: { x: anchor === "end" ? x - tw : x, y: y - 10, w: tw, h: 13 } };
    }).find(({ box }) => box.x >= 0 && box.x + box.w <= w && !used.some((u) => hits(u, box)) && !covers(box));
    if (spot) { used.push(spot.box); out.push(spot.tag); }
  }
  return out;
}

/** Each pause's length, centred under its divider; the longest first, and one that would lie on another is left to the sentence. */
export function pauseTags(breaks: readonly TimeBreak[], w: number): { x: number; text: string }[] {
  const used: Box[] = [], out: { x: number; text: string }[] = [];
  for (const b of [...breaks].sort((a, z) => (z.to - z.from) - (a.to - a.from))) {
    const text = lengthText(b.to - b.from), tw = textW(text), x = Math.max(tw / 2, Math.min(w - tw / 2, b.x + b.w / 2));
    const box = { x: x - tw / 2 - 3, y: 0, w: tw + 6, h: 1 };
    if (!used.some((u) => hits(u, box))) { used.push(box); out.push({ x, text }); }
  }
  return out;
}
