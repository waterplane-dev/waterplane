/** "Cost per limit week" — the weekly grid's figures as labelled bars (logic: `weekCosts.ts`). */
import { useMemo, useState } from "react";
import { fmtUsd } from "@waterplane/shared";
import { ChartCard } from "@waterplane/kit";
import { type GridSeries, heatGrid, windowWhen } from "./usageCut.ts";
import { weekCostRows, weekCostTakeaway } from "./weekCosts.ts";
import type { WindowScope } from "./WindowHeats.tsx";

/** Weeks listed before *show all*: two months of them. */
const WEEKS_SHOWN = 8;

/**
 * Always in MONEY, whatever the screen's tokens/cost switch says: the section is
 * named for the dollars, and the tokens per week are one tap away on its row.
 * A row is the same decision as a weekly heat box, so a tap writes the same scope.
 */
export function WeekCosts({ grid, scope, onScope }: {
  grid: GridSeries | null;
  scope: WindowScope;
  onScope: (s: WindowScope) => void;
}) {
  const rows = useMemo(() => weekCostRows(heatGrid(grid).cells), [grid]);
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  // The week the span is on is never the one row hidden.
  const shown = rows.filter((r, i) => all || i < WEEKS_SHOWN || (scope?.id === "week" && scope.back === r.back));
  const takeaway = weekCostTakeaway(rows);
  return (
    <div data-ev="weekcosts">
    <ChartCard title={takeaway ?? "What each limit week cost"} sub="One bar per limit week, newest first: dollars at list prices, shorter is cheaper. Pick a week to set the span to it.">
      <div className="ts-bars">
        {shown.map((r) => {
          const on = scope?.id === "week" && scope.back === r.back;
          return (
            <button key={r.back} type="button" className={`ts-barrow ts-barrow-btn${on ? " on" : ""}`}
              onClick={() => onScope(on ? null : { id: "week", back: r.back })}>
              <div className="ts-barhead">
                <span className="ts-barlabel">{windowWhen(r.openedAt, r.resetAt)}{r.running ? " · running" : ""}</span>
                <span className="ts-barval">{r.usd > 0 ? fmtUsd(r.usd) : "nothing"}</span>
              </div>
              <div className="ts-bartrack">
                {r.usd > 0 && <span className="ts-barfill" style={{ width: `${Math.max(1, r.frac * 100)}%` }} />}
              </div>
            </button>
          );
        })}
      </div>
      {rows.length > WEEKS_SHOWN && (
        <button type="button" className="ts-perreq-more" onClick={() => setAll((x) => !x)}>{all ? `show the last ${WEEKS_SHOWN}` : `show all ${rows.length} weeks`}</button>
      )}
      <details className="hint-more ctx-method">
        <summary>how to read the bars</summary>
        <p>
          Every weekly limit window the hour record covers, priced at Anthropic’s list prices. The running week counts only
          so far, and is left out of the median. Always in dollars, whatever “count in” is set to above.
        </p>
      </details>
    </ChartCard>
    </div>
  );
}
