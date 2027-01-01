/**
 * **A chart over time**, the one piece behind the desktop's history, the local models and the token pages.
 *
 * The caller names the axis (`top`, `fmt`): it is never fitted here, so a quiet machine looks quiet. Tap for the values
 * of a moment (they appear in the legend, where the latest ones stood, and the moment over its line), drag sideways to
 * zoom. A `null` stays a gap.
 */
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { Callout, ChartFoot, ChartLegend, EndDot, FadeFill, GridLabels, GridLines, paintId, RefMark, Say, Selection, type LegendEntry } from "./ChartParts";
import { areaPath, bandPath, crosses, edgesOf, escapeOn, lastIn, linePath, nearestIndex, onOneClock, refPlace, runsOf, stackRuns, timeTicks, valueAt, zoomSpan, type Pt, type TimeSpan } from "./timeGeom.ts";
import { TIME_HINT, axisLabels, momentText } from "./timeWords.ts";
import { useBoxWidth } from "../useBoxWidth.ts";
import { FINGER_PX, useChartDrag } from "./useChartDrag.ts";

export interface TimeSeries {
  key: string;
  label: ReactNode;
  /** A `var(--chart-N)`: it follows the thing, never its rank. */
  color: string;
  pts: readonly Pt[];
  /** What the legend says with nothing picked, instead of the latest value (a mean, a total). */
  rest?: ReactNode;
  /** `line` only: a second reading of the thing beside it (its highest), thin and faint, with no fill and no end dot. */
  quiet?: boolean;
}

export interface TimeChartProps {
  span: TimeSpan;
  /** Oldest first. A tap picks one of the first one's times, and each says its own value there. Of several lines the first is drawn on top. */
  series: readonly TimeSeries[];
  /** `line`: lines over a fading fill. `stack`: they add up. `bars`: they add up, one bar per step. */
  mode?: "line" | "stack" | "bars";
  /** The value at the upper grid line. */
  top: number;
  fmt: (v: number) => string;
  /** How long one step is: a bar's width, and where in its step a value is drawn. */
  stepMs: number;
  refs?: readonly { v: number; label: string; color?: string }[];
  /** Drawn under the axis: which stretch the chart shows is the caller's, so several charts zoom together. */
  zoom?: TimeSpan | null;
  onZoom?: (z: TimeSpan | null) => void;
  h?: number;
  label: string;
  legend?: boolean;
  /** Under the chart, with the way out of a zoom; "" in a column of like charts whose first one says both. */
  hint?: string;
  /** `line` only: false leaves out the fill, for short broken runs, where it reads as columns. */
  fill?: boolean;
  /** Instants with a meaning of their own (now, a window that rolled over): a dotted upright line, its word at the top. */
  marks?: readonly { t: number; label?: string }[];
  /**
   * What stands over the picked instant, where its clock time is not the answer (a point that is a whole day). In parts
   * joined by " · ": where they are too long for the chart, the first stands there and the rest in the line below.
   */
  moment?: (t: number) => string;
  /** Drawn only: no tap, drag, focus or foot line. For a chart inside a button, which must get the tap. */
  still?: boolean;
}

const TOP = 20, FOOT = 22;
/** Never under 2 px: a little is not nothing. */
const barBox = (y: number, foot: number) => ({ y: Math.min(y, foot - 2), height: Math.max(2, foot - y) });

export function TimeChart({ span, series, mode = "line", top, fmt, stepMs, refs = [], zoom = null, onZoom, h = 150, label, legend = true, fill = true, hint = onZoom ? TIME_HINT : "pick a moment for its value", still = false, marks = [], moment }: TimeChartProps) {
  const [w, box] = useBoxWidth();
  const id = paintId(useId());
  const [pick, setPick] = useState<number | null>(null);
  const [long, setLong] = useState<string | null>(null);
  const s = zoom ?? span, ms = s.to - s.from || 1, yTop = Math.max(top, ...refs.map((r) => r.v));
  const X = (t: number) => ((t - s.from) / ms) * w, T = (x: number) => s.from + (x / (w || 1)) * ms;
  const Y = (v: number) => TOP + (1 - Math.min(v, yTop) / yTop) * (h - TOP);
  const lines = mode === "line" ? series.map((x) => x.pts) : onOneClock(series.map((x) => x.pts)), times = lines[0] ?? [];
  const i = pick == null ? -1 : nearestIndex(times, pick), at = i < 0 ? null : times[i]![0];
  const shown = at != null && at >= s.from && at <= s.to;
  const drag = useChartDrag({
    width: w || 1,
    onPick: (x) => setPick(x == null ? null : T(x)),
    picked: (x) => shown && (Math.abs(X(at) - x) <= FINGER_PX || nearestIndex(times, T(x)) === i),
    onZoom: onZoom && ((a, b) => { const z = zoomSpan(T(a), T(b), span, stepMs * 3); if (z) { setPick(null); onZoom(z); } }),
  });
  const inside = ([t]: Pt) => t >= s.from && t <= s.to;
  const keys = (e: KeyboardEvent) => {
    const off = e.key === "Escape" && escapeOn(shown, !!zoom && !!onZoom);
    if (off) { e.preventDefault(); if (off === "pick") setPick(null); else onZoom!(null); return; }
    const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    const lo = times.findIndex(inside), hi = times.findLastIndex(inside);
    if (!d || lo < 0) return;
    e.preventDefault();
    setPick(times[Math.max(lo, Math.min(hi, shown ? i + d : hi))]![0]);
  };
  const ticks = [{ v: 0, label: "" }, { v: top / 2, label: fmt(top / 2) }, { v: top, label: fmt(top) }];
  const xt = timeTicks(s, Math.max(2, Math.floor(w / 80)));
  const stacked = mode === "line" ? [] : stackRuns(lines);
  const barW = Math.max(1.2, X(s.from + stepMs) - 1.5);

  const refAt = (r: { v: number; label: string }) => refPlace(mode === "line" ? lines : [], X, Y, Y(r.v), r.label.length * 6.5, w, mode === "line");

  /** A line of the data runs where the axis would write. */
  const inLabel = (x1: number, y0: number, y1: number) => (mode === "line" ? lines : mode === "stack" ? stacked.flatMap((b) => b.top) : []).some((l) => crosses(l, X, Y, { x0: 0, x1, y0, y1 }));

  const entries: LegendEntry[] = series.map((x) => {
    const v = shown ? valueAt(x.pts, at) : lastIn(x.pts, s)?.[1];
    return { key: x.key, label: x.label, ...(x.quiet ? { color: `color-mix(in srgb, ${x.color} 50%, transparent)`, shape: "line" as const } : { color: x.color }), value: shown ? (v == null ? "no reading" : fmt(v)) : x.rest ?? (v == null ? "no reading" : fmt(v)) };
  });
  const words = shown ? (moment ? moment(at) : momentText(at, ms)) : null, cutAt = words != null && words === long ? words.indexOf(" · ") : -1;
  return (
    <div className="tc-plot" ref={box}>
      {w > 0 && (
        <svg className="tc-svg" width={w} height={h + FOOT} viewBox={`0 0 ${w} ${h + FOOT}`} role="img" aria-label={label} {...(still ? {} : { tabIndex: 0, onKeyDown: keys, ...drag.on })}>
          <defs>
            <clipPath id={`${id}c`}><rect x={0} y={0} width={w} height={h + 1} /></clipPath>
            {mode === "line" && series.map((x, k) => <FadeFill key={x.key} id={`${id}${k}`} color={x.color} from={series.length > 1 ? 0.22 : 0.34} />)}
          </defs>
          <GridLines ticks={ticks} Y={Y} x1={w} />
          <g clipPath={`url(#${id}c)`}>
            {mode === "line" && series.map((x, k) => runsOf(x.pts, s).map((r) => r.length > 1 ? (
              <g key={`${x.key}${r[0]![0]}`}>
                {fill && !x.quiet && <path d={areaPath(r, X, Y)} fill={`url(#${id}${k})`} />}
                <path d={linePath(r, X, Y)} stroke={x.color} className={x.quiet ? "tc-line tc-line-quiet" : "tc-line"} />
              </g>
            ) : <circle key={`${x.key}${r[0]![0]}`} cx={X(r[0]![0])} cy={Y(r[0]![1])} r={x.quiet ? 1.6 : 2.6} fill={x.color} />)).reverse()}
            {mode === "stack" && stacked.map((b, k) => b.top.map((r, n) => (
              <g key={`${series[k]!.key}${r[0]![0]}`}>
                <path d={bandPath(r, b.base[n]!, X, Y)} fill={series[k]!.color} fillOpacity={0.5} />
                {edgesOf(r, b.base[n]!).map((e) => <path key={e[0]![0]} d={linePath(e, X, Y)} stroke={series[k]!.color} className="tc-line tc-line-thin" />)}
              </g>
            )))}
            {mode === "bars" && stacked.map((b, k) => b.top.flat().map((p, n) => {
              const from = b.base.flat()[n]![1];
              return p[1] > from && inside(p) ? (
                <rect key={`${k}${p[0]}`} x={X(p[0]) - barW / 2} width={barW} {...barBox(Y(p[1]), Y(from) - (k ? 1 : 0))} rx={Math.min(1.5, barW / 2)} fill={series[k]!.color} />
              ) : null;
            }))}
          </g>
          {marks.filter((m) => m.t >= s.from && m.t <= s.to).map((m) => {
            const x = X(m.t), left = x > w / 2;
            return (
              <g key={m.t}>
                <line x1={x} x2={x} y1={TOP} y2={h} stroke="var(--muted)" className="tc-ref" />
                {m.label && <text x={left ? x - 5 : x + 5} y={TOP + 12} textAnchor={left ? "end" : "start"} className="tc-tick tc-halo">{m.label}</text>}
              </g>
            );
          })}
          {refs.map((r) => { const p = refAt(r); return <RefMark key={r.label} y={Y(r.v)} w={w} label={r.label} color={r.color} left={p.left} x={p.x} under={p.under || (shown && Y(r.v) < TOP + 6)} />; })}
          {/* A limit on a grid line says the value itself. */}
          <GridLabels ticks={ticks.filter((t) => !refs.some((r) => Math.abs(Y(r.v) - Y(t.v)) < 1))} Y={Y} under={(t) => { const x1 = t.label.length * 6.5, y = Y(t.v); return t.v !== top && inLabel(x1, y - 14, y - 1) && !inLabel(x1, y + 2, y + 16); }} />
          {!shown && mode === "line" && series.map((x) => { const e = x.quiet ? null : lastIn(x.pts, s); return e && <EndDot key={x.key} x={X(e[0])} y={Y(e[1])} color={x.color} w={w} />; }).reverse()}
          {shown && <line x1={X(at)} x2={X(at)} y1={TOP} y2={h} className="tc-cross" />}
          {shown && mode === "line" && series.map((x) => { const v = valueAt(x.pts, at); return v != null && <circle key={x.key} cx={X(at)} cy={Y(v)} r={4.5} fill={x.color} className="tc-ring" />; })}
          {words && <Callout x={X(at!)} y={11} w={w} text={cutAt < 0 ? words : words.slice(0, cutAt)} clear={yTop === top ? fmt(top) : ""} onLong={setLong} />}
          <TimeLabels span={s} at={xt.at} days={xt.days} w={w} y={h + 16} ends={!!zoom} />
          <Selection sel={drag.sel} top={TOP} h={h - TOP} />
        </svg>
      )}
      {!still && hint && <ChartFoot say={false} at={cutAt < 0 ? null : words!.slice(cutAt + 3)} hint={hint} zoomed={!!zoom} onWhole={onZoom && (() => onZoom(null))} />}
      {!still && <Say>{words && <>{words}{legend && entries.map((e) => <span key={e.key}>, {e.label} {e.value}</span>)}</>}</Say>}
      {legend && <ChartLegend entries={entries} />}
    </div>
  );
}

/** The time under a chart (`axisLabels`). `ends`: zoomed, so both ends are named with their day and time. */
export function TimeLabels({ span, at, days, w, y, ends = false }: { span: TimeSpan; at: readonly number[]; days: boolean; w: number; y: number; ends?: boolean }) {
  return <>{axisLabels(span, at, days, w, ends).map((a) => <text key={`${a.lean}${a.t}`} x={a.x} y={y} className="tc-tick" textAnchor={a.lean}>{a.label}</text>)}</>;
}
