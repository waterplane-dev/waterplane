/** One value per day or per hour, as columns or as a line over a fading fill, with its 7-day mean. */
import { useId } from "react";
import { fmtCount, fmtExact, fmtUsd, fmtUsdShort } from "@waterplane/shared";
import {
  areaUnder, ChartLegend, columnPath, columns, DAY_MS, type DayPoint, EndDot, FadeFill, type LegendEntry, paintId, SERIES, stepPath,
} from "@waterplane/kit";
import { bucketText, valueOnDay } from "../chartWords.ts";
import { DayFrame } from "./DayFrame.tsx";

/**
 * A day nothing ran on has no column over a long span; `slots` (one week) and `domain` keep its place on the axis, so an
 * empty day is seen to be empty. The caller fills quiet days in (`fillSeries`) before it asks for an area.
 */
export function DayChart({ pts, width, kind, maxColW, money = false, trend, stepMs, label, domain, unit, height, more }: {
  pts: DayPoint[];
  width: number;
  kind: "area" | "columns";
  /** What the chart is of, for a screen reader. */
  label?: string;
  /** Kept for the views other extensions draw with this chart; every column stands on the calendar now. */
  slots?: boolean;
  maxColW?: number;
  /** Label the axis and the readout in dollars rather than tokens. */
  money?: boolean;
  /** The 7-day mean, computed over the whole record and clipped to the span by the caller. */
  trend?: DayPoint[];
  /** An hour for the chart by hour; a day otherwise. */
  stepMs?: number;
  /** The first and last bucket the axis covers, where it reaches past the points. */
  domain?: { from: number; to: number } | null;
  /** The name of what a column counts, in the legend ("tokens a day"). Absent without a mean beside it. */
  unit?: string;
  height?: number;
  /** Under the chart once a column is picked: what that column was made of. */
  more?: (day: string) => string | null;
}) {
  const id = paintId(useId());
  const intraday = !!stepMs && stepMs < DAY_MS;
  if (!pts.length) return <div className="empty">{intraday ? "No hours in this span." : "No days in this span."}</div>;
  const fmt = (v: number) => (money ? fmtUsd(v) : fmtCount(v));
  const hours = intraday ? Math.round(stepMs / 3_600_000) : false;
  const last = pts[pts.length - 1]!;
  const mean = trend && trend.length > 1 ? trend : null;
  const legend = (at: DayPoint | null): LegendEntry[] => {
    if (!mean) return [];
    const m = at ? mean.find((q) => q.day === at.day) : mean[mean.length - 1];
    return [
      { key: "v", label: unit ?? (money ? "dollars a day" : "tokens a day"), value: at ? fmt(at.v) : valueOnDay(fmt(last.v), last.t), color: SERIES },
      { key: "m", label: "mean of 7 days", value: m ? fmt(m.v) : "not 7 days yet", color: "var(--fg)", shape: "dash" },
    ];
  };
  return (
    <DayFrame points={pts} width={width} height={height} stepMs={stepMs} domain={domain} fmt={money ? fmtUsdShort : fmtCount}
      peak={mean?.reduce((m, q) => Math.max(m, q.v), 0)}
      label={label ?? (kind === "area" ? "running total" : "tokens per day")}
      at={(q) => `${bucketText(q.t, hours)} · ${q.v > 0 ? (money ? fmtUsd(q.v) : fmtExact(q.v)) : "nothing recorded"}`}
      below={(at) => { const said = at && more?.(at.day); return <>{mean && <ChartLegend entries={legend(at)} />}{said && <p className="tc-sub">{said}</p>}</>; }}>
      {(p, at) => (
        <>
          {kind === "area" ? <>
            <defs><FadeFill id={id} color={SERIES} /></defs>
            <path d={areaUnder(p, pts)} fill={`url(#${id})`} />
            <path d={stepPath(p, pts)} className="tc-line" stroke={SERIES} />
          </> : columns(p, pts, maxColW ?? 14).map((c) => (
            <path key={c.point.day} d={columnPath(c.x, c.y, c.w, c.h)} fill={SERIES} fillOpacity={at && at.day !== c.point.day ? 0.4 : 1} />
          ))}
          {mean && <path d={stepPath(p, mean)} className="tc-line tc-line-thin ts-mean" />}
          {kind === "area" && at && <line x1={p.px(at.t)} x2={p.px(at.t)} y1={p.y} y2={p.y + p.h} className="tc-cross" />}
          {kind === "area" && <EndDot x={p.px((at ?? last).t)} y={p.py((at ?? last).v)} color={SERIES} w={width} />}
        </>
      )}
    </DayFrame>
  );
}
