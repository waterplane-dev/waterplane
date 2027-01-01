/** The words every chart over time shares: its hint, a moment, a tick, a length of time. */
import { datePattern, chartDayText, dayTimeText, localDaysBetween } from "@waterplane/shared";
import type { Pt, TimeSpan } from "./timeGeom.ts";

/** "pick", never "tap": a finger taps, a mouse passes over, arrow keys step. */
export const TIME_HINT = "pick a moment for its value, drag to zoom";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const HOUR = 3_600_000;
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const two = (n: number) => String(n).padStart(2, "0");
export const clockText = (t: number): string => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}`; };

/** "14:00", and over more than a day the midnight names its day; at a day's step "Thu 24", and past two weeks the date alone. */
export function tickText(t: number, days: boolean, span: TimeSpan): string {
  const d = new Date(t);
  if (!days && !(span.to - span.from > 86_400_000 && d.getHours() + d.getMinutes() === 0)) return clockText(t);
  return span.to - span.from <= 15 * 86_400_000 ? `${DAYS[new Date(t).getDay()]!} ${new Date(t).getDate()}` : chartDayText(t, datePattern());
}
/** Where a zoomed chart begins or ends: always its day and its clock, the day written as the ticks beside it write theirs. */
export const endText = (t: number, span: TimeSpan): string => `${tickText(t, true, span)} ${clockText(t)}`;

export interface AxisLabel { t: number; label: string; x: number; lean: "start" | "middle" | "end" }
/**
 * The labels under a time axis `w` wide. One that would run over an edge leans inward, and goes where it would touch its
 * neighbour. `ends`: a zoomed chart names both its ends, and a tick gives way to them.
 */
export function axisLabels(span: TimeSpan, at: readonly number[], days: boolean, w: number, ends = false): AxisLabel[] {
  const X = (t: number) => ((t - span.from) / (span.to - span.from || 1)) * w, CHAR = 6.5;
  const box = (t: number, label: string, lean: AxisLabel["lean"]) => {
    const wide = label.length * CHAR, x = lean === "start" ? 0 : lean === "end" ? w : X(t), from = lean === "start" ? 0 : lean === "end" ? w - wide : x - wide / 2;
    return { t, label, lean, x, from, to: from + wide };
  };
  const all = at.map((t) => box(t, tickText(t, days, span), X(t) < 18 ? "start" : X(t) > w - 18 ? "end" : "middle"));
  const edges = ends ? [box(span.from, endText(span.from, span), "start"), box(span.to, endText(span.to, span), "end")] : [];
  const drawn = ends ? all.filter((a) => a.from >= edges[0]!.to + 6 && a.to <= edges[1]!.from - 6)
    : all.filter((a, i) => !(a.lean === "start" && all[i + 1] && all[i + 1]!.from < a.to + 4) && !(a.lean === "end" && all[i - 1] && all[i - 1]!.to > a.from - 4));
  return [...edges.slice(0, 1), ...drawn, ...edges.slice(1)].map(({ t, label, x, lean }) => ({ t, label, x, lean }));
}

/** A stretch in words, for the line over a zoomed chart: "14:00 to 15:00" today, with dates once either end is another day. */
export function stretchWords(s: TimeSpan, now: number = Date.now()): string {
  const f = sameDay(s.from, now) && sameDay(s.to, now) ? clockText : (t: number) => dayTimeText(t, datePattern(), now);
  return `${f(s.from)} to ${f(s.to)}`;
}
/** A picked moment: the clock alone inside a day, with its day beyond one. */
export const momentText = (t: number, spanMs: number): string => (spanMs <= 86_400_000 ? clockText(t) : `${DAYS[new Date(t).getDay()]!} ${chartDayText(t, datePattern())} ${clockText(t)}`);

/**
 * A picked bar: "14:05 to 15:10, 65 min". One that reaches the edge of the chart goes on past it, and its length is then
 * the least it was. `live`: the chart's right edge is now.
 */
export function barWords([a, b]: readonly [number, number], s: TimeSpan, live: boolean): string {
  const ms = s.to - s.from, before = a <= s.from + 1000, on = b >= s.to - 1000, from = Math.max(a, s.from), to = Math.min(b, s.to);
  const end = on && live ? "until now" : `to ${on ? "after " : ""}${sameDay(from, to) || ms <= 86_400_000 ? clockText(to) : momentText(to, ms)}`;
  return `${before ? "from before " : ""}${momentText(from, ms)} ${end}, ${before || (on && !live) ? "at least " : ""}${lengthText(to - from)}`;
}

/**
 * A moment for a headline: "at 14:20" where the clock alone names it (the last day), "on Tue at 14:20" inside six days, else
 * with its date. `s` is what the chart shows; a stretch of an earlier day always names the day.
 */
export function atText(t: number, s: TimeSpan, now: number = Date.now()): string {
  const hours = (s.to - s.from) / HOUR;
  if (hours <= 25 && now - t <= 25 * HOUR) return `at ${clockText(t)}`;
  if (hours > 25 && hours <= 144 && localDaysBetween(t, now) <= 6) return `on ${DAYS[new Date(t).getDay()]!} at ${clockText(t)}`;
  return `on ${chartDayText(t, datePattern(), now)}${hours <= 360 ? ` at ${clockText(t)}` : ""}`;
}

/** Fewer readings than this in the whole chart are a sentence, not an empty frame with a dot in it. */
export const FEW = 3;
export const measured = (pts: readonly Pt[]): number => pts.filter(([, v]) => v != null).length;
/** That sentence, with every figure the drawing would have held. Its headline already says the only one there is. */
export function fewWords(series: readonly { label: string; pts: readonly Pt[] }[], fmt: (v: number) => string, when: (t: number) => string): string {
  const on = series.map((x) => ({ label: x.label, had: x.pts.flatMap(([t, v]) => (v == null ? [] : [{ t, v }])) })).filter((x) => x.had.length);
  if (!on.length) return "No reading.";
  if (on.length === 1 && on[0]!.had.length === 1) return `Only one reading, ${when(on[0]!.had[0]!.t)} (${on[0]!.label}): too little to draw.`;
  return `Too little to draw. ${on.map((x) => `${x.label}: ${x.had.map((p) => `${fmt(p.v)} ${when(p.t)}`).join(", ")}`).join("; ")}.`;
}

/** "31 min", "6.1 h", "3.2 days": how long, in two figures. */
export function lengthText(ms: number): string {
  const m = ms / 60_000;
  if (m < 1) return m > 0 ? "under a minute" : "0 min";
  if (m < 90) return `${Math.round(m)} min`;
  const h = m / 60;
  return h < 48 ? `${h < 10 ? h.toFixed(1).replace(/\.0$/, "") : Math.round(h)} h` : `${(h / 24).toFixed(1).replace(/\.0$/, "")} days`;
}
