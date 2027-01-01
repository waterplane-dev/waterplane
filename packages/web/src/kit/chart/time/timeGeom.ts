/**
 * The geometry of the charts over time (`TimeChart.tsx`, `LaneChart.tsx`), pure and node-tested.
 *
 * A point is `[epoch ms, value]`; `null` is a stretch nobody measured. It cuts the line and is never bridged, averaged
 * or drawn at zero. Every sum here is in VALUE space and becomes a pixel once.
 */
import { f1, bandOutline } from "../chartPath.ts";

export type Pt = readonly [number, number | null];
export interface TimeSpan { from: number; to: number }
export type Scale = (v: number) => number;

/** Unbroken runs of a series, inside `span` plus one point on either side, so a zoomed line runs off the edge. */
export function runsOf(pts: readonly Pt[], span?: TimeSpan): [number, number][][] {
  let lo = 0, hi = pts.length - 1;
  if (span) {
    while (lo < pts.length - 1 && pts[lo + 1]![0] < span.from) lo++;
    while (hi > 0 && pts[hi - 1]![0] > span.to) hi--;
  }
  const out: [number, number][][] = [];
  let run: [number, number][] = [];
  for (let i = lo; i <= hi; i++) {
    const [t, v] = pts[i]!;
    if (v == null) { if (run.length) out.push(run); run = []; } else run.push([t, v]);
  }
  if (run.length) out.push(run);
  return out;
}

export const linePath = (run: readonly (readonly [number, number])[], X: Scale, Y: Scale): string =>
  run.map(([t, v], i) => `${i ? "L" : "M"}${f1(X(t))},${f1(Y(v))}`).join("");

export function areaPath(run: readonly (readonly [number, number])[], X: Scale, Y: Scale): string {
  const a = run[0], z = run.at(-1);
  return a && z ? `${linePath(run, X, Y)}L${f1(X(z[0]))},${f1(Y(0))}L${f1(X(a[0]))},${f1(Y(0))}Z` : "";
}

/** The last measured point inside the span, for the end dot. */
export function lastIn(pts: readonly Pt[], span: TimeSpan): [number, number] | null {
  for (let i = pts.length - 1; i >= 0; i--) { const [t, v] = pts[i]!; if (v != null && t <= span.to && t >= span.from) return [t, v]; }
  return null;
}

/**
 * Several series on one set of times, stacked in the caller's order, bottom first. A time where NO series was measured is
 * a gap in every band; one missing beside a measured one counts as 0 there (that model was simply not loaded).
 */
export function stackRuns(series: readonly (readonly Pt[])[]): { base: [number, number][][]; top: [number, number][][] }[] {
  const n = series[0]?.length ?? 0;
  const out = series.map(() => ({ base: [[]] as [number, number][][], top: [[]] as [number, number][][] }));
  for (let i = 0; i < n; i++) {
    if (series.every((s) => s[i]?.[1] == null)) { for (const b of out) if (b.top.at(-1)!.length) { b.top.push([]); b.base.push([]); } continue; }
    let sum = 0;
    series.forEach((s, k) => {
      const t = s[i]![0];
      out[k]!.base.at(-1)!.push([t, sum]);
      sum += s[i]![1] ?? 0;
      out[k]!.top.at(-1)!.push([t, sum]);
    });
  }
  return out.map((b) => ({ base: b.base.filter((r) => r.length), top: b.top.filter((r) => r.length) }));
}

/** A band's upper edge where the band has any height, so a thing that is not there draws no line along the one below it. */
export function edgesOf(top: readonly [number, number][], base: readonly (readonly [number, number])[]): [number, number][][] {
  const thick = (i: number) => i >= 0 && i < top.length && top[i]![1] > base[i]![1], out: [number, number][][] = [];
  let run: [number, number][] = [];
  top.forEach((p, i) => {
    if (thick(i) || thick(i - 1) || thick(i + 1)) run.push(p);
    // Two thick parts one empty point apart share it; two empty points in a row end the run.
    if (run.length && !thick(i) && !thick(i + 1)) { out.push(run); run = []; }
  });
  if (run.length) out.push(run);
  return out;
}

export function bandPath(top: readonly (readonly [number, number])[], base: readonly (readonly [number, number])[], X: Scale, Y: Scale): string {
  const p = ([t, v]: readonly [number, number]) => `${f1(X(t))},${f1(Y(v))}`;
  return top.length ? bandOutline(top.map(p), [...base].reverse().map(p)) : "";
}

/** The index of the point nearest an instant, measured or not: a pick inside a gap answers with the gap. */
export function nearestIndex(pts: readonly Pt[], t: number): number {
  let best = -1;
  pts.forEach(([at], i) => { if (best < 0 || Math.abs(at - t) < Math.abs(pts[best]![0] - t)) best = i; });
  return best;
}

// ── the y axis ────────────────────────────────────────────────────────────

/** Both a step and its half read in two figures at most (2.5 would need 1.25), and the peak reaches at least 60% of the height. */
const TOPS = [1, 1.6, 2, 3, 4, 5, 6, 8, 10];
/** From one cent to ten the half has to be whole cents, or its label would be rounded to another amount. */
const CENT_TOPS = [2, 4, 6, 8, 10];
/** A top and its half, both easy to read: `TOPS` times a power of ten. `whole`: a count, never under 2, and its half is whole too. */
export function niceTop(peak: number, whole = false): number {
  if (!(peak > 0)) return whole ? 2 : 1;
  const mag = 10 ** Math.floor(Math.log10(peak));
  const top = ((mag === 0.01 ? CENT_TOPS : TOPS).find((m) => m * mag >= peak * 0.999) ?? 10) * mag;
  return whole ? Math.max(2, Math.ceil(top / 2) * 2) : top;
}
/** Whether a line runs through a box of the drawing, between two points of it too. */
export function crosses(pts: readonly Pt[], X: (t: number) => number, Y: (v: number) => number, b: { x0: number; x1: number; y0: number; y1: number }): boolean {
  return pts.some(([t, v], i) => {
    const n = pts[i + 1];
    if (v == null) return false;
    const xa = X(t), ya = Y(v), lone = n?.[1] == null, xb = lone ? xa : X(n![0]), yb = lone ? ya : Y(n![1]!);
    if (xb < b.x0 || xa > b.x1) return false;
    const at = (x: number) => (xb === xa ? ya : ya + ((x - xa) / (xb - xa)) * (yb - ya)), p = at(Math.max(xa, b.x0)), q = at(Math.min(xb, b.x1));
    return Math.max(p, q) >= b.y0 && Math.min(p, q) <= b.y1;
  });
}
/** Where a limit's words stand on its line `y`: the first of these places no line of the data runs through. `x` is their anchor. */
export interface RefPlace { left: boolean; under: boolean; x: number }
/**
 * `wide`: the words' length. At the right they stop short of the end dots, at the left they start after the axis' own
 * label. With data everywhere they stay at the right, over the line, with their halo.
 */
export function refPlace(all: readonly (readonly Pt[])[], X: (t: number) => number, Y: (v: number) => number, y: number, wide: number, w: number, dots: boolean): RefPlace {
  const right = dots ? w - 10 : w, over = y >= 16;
  const at = (left: boolean, under: boolean) => ({ left, under, x: left ? 56 : right });
  const free = (p: RefPlace) => { const x0 = p.left ? p.x : p.x - wide, y0 = p.under ? y + 2 : y - 16; return !all.some((l) => crosses(l, X, Y, { x0, x1: x0 + wide, y0, y1: y0 + 14 })); };
  const tries = [at(false, false), at(true, false), at(false, true), at(true, true)].filter((p) => p.under || over);
  return tries.find(free) ?? tries[0]!;
}

/** What Escape does on a chart: a picked value goes first, then the zoom; with neither the key is somebody else's (Back). */
export const escapeOn = (picked: boolean, zoomed: boolean): "pick" | "zoom" | null => (picked ? "pick" : zoomed ? "zoom" : null);

/** A share's axis: 25, 50 or 100, so a machine at 3% does not look busy. */
export const pctTop = (peak: number): number => (peak > 50 ? 100 : peak > 25 ? 50 : 25);

// ── the time axis ─────────────────────────────────────────────────────────

const MIN = 60_000, HOUR = 60 * MIN;
/** A label step in minutes, or in days (`d`). */
const STEPS: readonly { ms: number; d?: number }[] = [
  ...[1, 2, 5, 10, 15, 30].map((m) => ({ ms: m * MIN })), ...[1, 2, 3, 6, 12].map((h) => ({ ms: h * HOUR })),
  ...[1, 2, 7, 14, 28].map((d) => ({ ms: d * 24 * HOUR, d })),
];

/** Whole local instants inside the span, at most `want` of them: "14:00", or midnights once the step is a day. */
export function timeTicks(span: TimeSpan, want: number): { at: number[]; days: boolean } {
  const len = span.to - span.from;
  const step = STEPS.find((s) => len / s.ms <= Math.max(1, want)) ?? STEPS.at(-1)!;
  const at: number[] = [];
  const d = new Date(span.from);
  // Walked on the local calendar: a day is not always 24 hours.
  let i = 0;
  const day = (n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
  if (step.d) {
    for (let t = day(0); t <= span.to; t = day(i += step.d)) if (t >= span.from) at.push(t);
  } else {
    const mins = step.ms / MIN, first = Math.floor((d.getHours() * 60 + d.getMinutes()) / mins) * mins;
    const slot = (n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, first + n * mins).getTime();
    for (let t = slot(0); t <= span.to; t = slot(++i)) if (t >= span.from && t !== at.at(-1)) at.push(t);
  }
  return { at, days: !!step.d };
}

/** A span without the stretches nobody recorded. `gaps` oldest first. */
export function tracksOf(span: TimeSpan, gaps: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  let at = span.from;
  for (const [a, b] of gaps) {
    if (b <= at || a >= span.to) continue;
    if (a > at) out.push([at, a]);
    at = b;
  }
  if (at < span.to) out.push([at, span.to]);
  return out;
}

/**
 * Where a picked moment's words stand over its line, centred there but clear of the axis' top label (`left` px wide) and
 * of the right edge. Null: they are too long for the chart.
 */
export function calloutX(x: number, wide: number, left: number, w: number): number | null {
  const lo = (left ? left + 8 : 0) + wide / 2, hi = w - wide / 2;
  return lo > hi ? null : Math.max(lo, Math.min(hi, x));
}

/** A line's value at a picked instant: its own point there, or null. Never the point that happens to have the same number in the row. */
export const valueAt = (pts: readonly Pt[], t: number): number | null => pts.find(([at]) => Math.abs(at - t) < 1)?.[1] ?? null;

/** The lines on one set of times, which a stack needs: where one has no point, it has no reading. As they are when they agree already. */
export function onOneClock(all: readonly (readonly Pt[])[]): (readonly Pt[])[] {
  const first = all[0] ?? [];
  if (all.every((p) => p.length === first.length && p.every(([t], i) => t === first[i]![0]))) return [...all];
  const times = [...new Set(all.flatMap((p) => p.map(([t]) => t)))].sort((a, b) => a - b);
  return all.map((p) => { const m = new Map(p); return times.map((t): Pt => [t, m.get(t) ?? null]); });
}

/** The bar that covers an instant: a pick is kept as its instant, so it is gone with its bar and never names another. */
export const barAt = (bars: readonly (readonly [number, number])[], t: number, s: TimeSpan): number =>
  bars.findIndex(([a, b]) => a <= t && b >= t && b > s.from && a < s.to);

// ── zoom ──────────────────────────────────────────────────────────────────

/** A drag shorter than this many pixels is a tap. */
export const DRAG_PX = 10;
/** A dragged stretch as a span, or null when it is too short to hold anything (`min` ms). Either direction. */
export function zoomSpan(a: number, b: number, whole: TimeSpan, min: number): TimeSpan | null {
  const from = Math.max(whole.from, Math.min(a, b)), to = Math.min(whole.to, Math.max(a, b));
  return to - from >= min ? { from, to } : null;
}
