/** What every column chart here stands in: hairlines with their labels on them, the day names, one tap that reads a bucket. */
import { type KeyboardEvent, type ReactNode, useState } from "react";
import { ChartFoot, columnFrame, DAY_MS, type DayPlot, type DayPoint, dayTicks, GridLabels, GridLines, nearestDay, useChartDrag } from "@waterplane/kit";
import { CHART_H } from "../constants.ts";

export const COLUMN_HINT = "pick a column for its value";

export interface DayFrameProps {
  /** One point per bucket, oldest first: what a tap can pick, and the peak the axis is made for. */
  points: DayPoint[];
  width: number;
  height?: number;
  stepMs?: number;
  /** An axis the question fixes: 100 for a share. */
  yMax?: number;
  whole?: boolean;
  /** The highest value of what is drawn beside the points (a mean), so the axis has room for it. */
  peak?: number;
  domain?: { from: number; to: number } | null;
  fmt: (v: number) => string;
  /** For a screen reader. */
  label: string;
  hint?: string;
  /** The foot line for a picked bucket. */
  at: (p: DayPoint) => ReactNode;
  children: (p: DayPlot, picked: DayPoint | null) => ReactNode;
  /** Drawn under the chart with the picked bucket: its legend. */
  below?: (picked: DayPoint | null) => ReactNode;
}

export function DayFrame({ points, width, height = CHART_H, stepMs, yMax, whole, peak, domain, fmt, label, hint = COLUMN_HINT, at, children, below }: DayFrameProps) {
  const { p, ticks, right } = columnFrame({ width, height, points, stepMs, yMax, whole, peak, domain });
  // The bucket's own key, so a re-read or a turned phone cannot move the pick to another day.
  const [day, setDay] = useState<string | null>(null);
  const i = day == null ? -1 : points.findIndex((q) => q.day === day);
  const picked = points[i] ?? null;
  const drag = useChartDrag({ width, picked: (x) => day != null && nearestDay(p, points, x)?.day === day, onPick: (x) => setDay(x == null ? null : nearestDay(p, points, x)?.day ?? null) });
  // An hour's column stands over the whole hour, so the clock at its left edge is the hour's own start.
  const axis = p.step < DAY_MS ? { ...p, t0: p.t0 + p.step / 2, t1: p.t1 + p.step / 2 } : p;
  const keys = (e: KeyboardEvent) => {
    const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!d || !points.length) return;
    e.preventDefault();
    const n = i < 0 ? (d < 0 ? points.length - 1 : 0) : Math.max(0, Math.min(points.length - 1, i + d));
    setDay(points[n]?.day ?? null);
  };
  const marks = ticks.map((v) => ({ v, label: fmt(v) }));
  return (
    <div className="tc-plot">
      <svg className="tc-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} tabIndex={0} onKeyDown={keys} {...drag.on}>
        <GridLines ticks={marks} Y={p.py} x1={width} />
        {children(p, picked)}
        {right
          ? marks.filter((m) => m.v !== 0).map((m) => <text key={m.v} className="tc-tick tc-halo" x={width} y={p.py(m.v) - 4} textAnchor="end">{m.label}</text>)
          : <GridLabels ticks={marks} Y={p.py} />}
        {dayTicks(axis).map((t, k) => <text key={k} className="tc-tick" x={t.x} y={height - 6} textAnchor={t.anchor}>{t.label}</text>)}
      </svg>
      <ChartFoot at={picked ? at(picked) : null} hint={hint} zoomed={false} />
      {below?.(picked)}
    </div>
  );
}
