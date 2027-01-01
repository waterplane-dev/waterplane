/** The span's running total: a line that stands level while nothing ran. Drag to zoom. */
import { useState } from "react";
import { addLocalDays, clockText, fmtCount, fmtUsd, fmtUsdShort } from "@waterplane/shared";
import { ChartCard, type DayPoint, HOUR_MS, niceTop, SERIES, stretchWords, TimeChart, type TimeSpan } from "@waterplane/kit";
import { PICK_HINT } from "../constants.ts";
import { bucketText, dayName, risenTitle, runningPoints, runningTitle, sumOf, upWords } from "../chartWords.ts";

export function RunningCard({ pts, hours, from, to, money, when, own, across }: {
  /** The span's days or hours, each with what IT used; the sum is made here. */
  pts: DayPoint[];
  hours: boolean;
  from: number;
  to: number;
  money: boolean;
  /** The span in the headline's words, whether its total is this chart's own (`runningTitle`), and what the line runs across. */
  when: string;
  own: boolean;
  across: string;
}) {
  const [zoom, setZoom] = useState<TimeSpan | null>(null);
  const line = runningPoints(pts, (t) => (hours ? t + HOUR_MS : addLocalDays(t, 1)), from, to);
  const fmt = money ? fmtUsd : fmtCount;
  return (
    <ChartCard title={zoom ? risenTitle(line, zoom, money, stretchWords(zoom)) : runningTitle(pts, money, when, hours, Date.now(), own)}
      sub={`Across: ${zoom ? stretchWords(zoom) : across}. Up: ${upWords(money, true)}.${zoom ? " The line counts from the start of the whole span." : ""}`}>
    <TimeChart hint={PICK_HINT} span={{ from, to }} zoom={zoom} onZoom={setZoom} top={niceTop(sumOf(pts), false)} fmt={money ? fmtUsdShort : fmtCount} stepMs={HOUR_MS} legend={false}
      series={[{ key: "sum", label: "so far", color: SERIES, pts: line }]} label={money ? "dollars so far, over time" : "tokens so far, over time"}
      moment={(t) => {
        const v = line.reduce((m, [at, x]) => (at <= t ? x : m), 0);
        if (t <= from) return `the start, ${hours ? `${dayName(t)} ${clockText(t)}` : bucketText(t, false)} · ${fmt(0)}`;
        return `by ${hours ? `${dayName(t)}, ${clockText(t)}` : bucketText(t - 1, false)} · ${fmt(v)}`;
      }} />
    </ChartCard>
  );
}
