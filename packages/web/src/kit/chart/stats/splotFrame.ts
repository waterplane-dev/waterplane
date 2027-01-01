/**
 * The frame every column chart by day or hour is drawn in: the whole width, a floor and two hairlines whose
 * labels sit on them, and columns with a round top. The style of the charts over time (`kit/chart/time/`), on
 * the calendar axis of `splotDay.ts`.
 */
import { niceTop } from "../time/timeGeom.ts";
import { f1 } from "../chartPath.ts";
import { makeDayPlot, type DayPlot, type DayPoint } from "./splotDay.ts";

/** Room for a label over the top line, and for the day names under the floor. None at the sides: labels sit in the plot. */
export const FRAME_PAD = { top: 20, right: 0, bottom: 22, left: 0 };

export interface ColumnFrame { p: DayPlot; /** Floor, half, top. */ ticks: number[];
  /** The value labels stand at the right: a column would run through them at the left, and none does there. */ right: boolean }

/** How much of the plot's edge a value label takes. */
const LABEL_W = 44;

/**
 * `yMax` is an axis the question fixes (100 for a share); otherwise a round top over the peak. `whole`: a count, whose
 * half must be whole too. `peak`: the highest value of anything drawn beside the points, a mean that may stand over them. `domain`: the first and last bucket the axis covers, where it reaches past the points (the
 * days a running week still has).
 */
export function columnFrame({ width, height, points, stepMs, yMax, whole = false, peak = 0, domain }: {
  width: number; height: number; points: readonly DayPoint[]; stepMs?: number; yMax?: number; whole?: boolean; peak?: number;
  domain?: { from: number; to: number } | null;
}): ColumnFrame {
  const top = yMax ?? niceTop(points.reduce((m, q) => Math.max(m, q.v), peak), whole);
  const edge = (t: number): DayPoint => ({ t, v: 0, day: "" });
  const all = domain ? [edge(domain.from), ...points, edge(domain.to)].sort((a, b) => a.t - b.t) : [...points];
  const p = makeDayPlot({ width, height, pad: FRAME_PAD, points: all, stepMs, yMax: top }), half = Math.min(15, p.slot / 2);
  // The half's label is the one a column can reach: the top's stands above the plot.
  const hit = (a: number, b: number) => points.some((q) => q.v > top * 0.49 && p.px(q.t) + half > a && p.px(q.t) - half < b);
  return { p, ticks: [0, top / 2, top], right: hit(0, LABEL_W) && !hit(width - LABEL_W, width) };
}

/** A column with a round top and a square foot, so it stands on its floor. */
export function columnPath(x: number, y: number, w: number, h: number, round = 3): string {
  if (!(h > 0) || !(w > 0)) return "";
  const r = Math.min(round, w / 2, h);
  return `M${f1(x)},${f1(y + h)}V${f1(y + r)}Q${f1(x)},${f1(y)} ${f1(x + r)},${f1(y)}H${f1(x + w - r)}Q${f1(x + w)},${f1(y)} ${f1(x + w)},${f1(y + r)}V${f1(y + h)}Z`;
}

/** The gap of the page's own colour between two stacked parts, given up where the part is too thin to spare it. */
export const seam = (h: number): number => (h > 3 ? 1 : 0);
