/** Parts that add up, per day: columns (or bands) in one fixed order of colours, with a legend that carries each part's value. */
import { type ReactNode } from "react";
import {
  ChartLegend, columnPath, type DayPoint, type LegendEntry, type MixRow, type MixSeries, seam, stackAreas, stacks,
} from "@waterplane/kit";
import { bucketText } from "../chartWords.ts";
import { DayFrame } from "./DayFrame.tsx";

export interface StackChartProps<R extends MixRow> {
  rows: R[];
  /** Bottom first. A `slot` names a colour through `colorOf`, so a part keeps its colour whatever its size. */
  series: MixSeries<R>[];
  colorOf: (slot: number) => string;
  width: number;
  fmt: (v: number) => string;
  label: string;
  /** Every day rescaled to 100: what the day was made of, not how much it was. */
  normalize?: boolean;
  /** Bands instead of columns, over rows the caller filled in (`fillMix`). */
  area?: boolean;
  whole?: boolean;
  maxColW?: number;
  height?: number;
  domain?: { from: number; to: number } | null;
  /** The legend's values: a part of the picked day, or of the whole span (`all`: that total). Absent: `fmt`. */
  rest?: (sum: number, all: number) => ReactNode;
  /** A picked day's own total, in words. */
  total?: (sum: number) => string;
}

const share = (v: number, all: number): string => {
  const pct = all > 0 ? (v / all) * 100 : 0;
  return v > 0 && pct < 0.1 ? "<0.1%" : `${pct.toFixed(pct < 10 ? 1 : 0)}%`;
};

export function StackChart<R extends MixRow>({ rows, series, colorOf, width, fmt, label, normalize = false, area = false, whole, maxColW, height, domain, rest, total }: StackChartProps<R>) {
  if (!rows.length) return <div className="empty">No days in this span.</div>;
  const val = (k: MixSeries<R>, r: R) => (k.at ? k.at(r) : k.id && r.totals ? (r.totals[k.id] as number) : 0);
  const sums = series.map((k) => rows.reduce((n, r) => n + val(k, r), 0));
  // A part with nothing in it is no band, and so no legend entry either.
  const live = series.filter((_, i) => (sums[i] ?? 0) > 0);
  const liveSums = sums.filter((v) => v > 0);
  const all = liveSums.reduce((n, v) => n + v, 0);
  const sumOf = (r: R) => live.reduce((n, k) => n + val(k, r), 0);
  const points: DayPoint[] = rows.map((r) => ({ t: r.t, day: r.day, v: sumOf(r) }));
  const legend = (at: DayPoint | null): LegendEntry[] => {
    const r = at ? rows.find((x) => x.day === at.day) : null;
    return live.map((k, i) => {
      const v = r ? val(k, r) : liveSums[i] ?? 0, of = r ? sumOf(r) : all;
      return { key: k.name, label: k.name, color: colorOf(k.slot), value: normalize ? (of > 0 ? share(v, of) : "nothing") : rest ? rest(v, of) : fmt(v) };
    });
  };
  return (
    <DayFrame points={points} width={width} height={height} domain={domain} yMax={normalize ? 100 : undefined} whole={whole}
      fmt={normalize ? (v) => `${v}%` : fmt} label={label}
      at={(q) => `${bucketText(q.t, false)} · ${q.v > 0 ? (total ?? fmt)(q.v) : "nothing recorded"}`}
      below={(at) => <ChartLegend entries={legend(at)} />}>
      {(p, at) => (area
        ? <>
          {stackAreas(p, rows, live, { normalize }).map((b) => b.d && (
            <path key={b.kind} d={b.d} fill={colorOf(b.slot)} fillOpacity={0.5} stroke={colorOf(b.slot)} strokeWidth={1.4} strokeLinejoin="round" />
          ))}
          {at && <line x1={p.px(at.t)} x2={p.px(at.t)} y1={p.y} y2={p.y + p.h} className="tc-cross" />}
        </>
        : stacks(p, rows, live, { normalize, maxW: maxColW }).map(({ point, bands }) => (
          <g key={point.day} fillOpacity={at && at.day !== point.day ? 0.4 : 1}>
            {bands.map((b, i) => {
              const gap = i ? seam(b.h) : 0; // off the foot, so the column's top stays its total
              return i === bands.length - 1
                ? <path key={b.kind} d={columnPath(b.x, b.y, b.w, b.h - gap)} fill={colorOf(b.slot)} />
                : <rect key={b.kind} x={b.x} y={b.y} width={b.w} height={Math.max(0.75, b.h - gap)} fill={colorOf(b.slot)} />;
            })}
          </g>
        )))}
    </DayFrame>
  );
}
