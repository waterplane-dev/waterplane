/**
 * **A session's charts**: what it cost, what that went to, how full its window was, its subagents.
 *
 * One piece for the phone's context sheet and VS Code's session view. They share a time axis, a
 * zoom and a picked moment, so a step in the cost lines up with the bar that caused it. The doors
 * and the table are the caller's: VS Code can start nothing. Give it a `key` per conversation: a
 * zoom and a picked moment are times, and mean nothing on another one.
 */
import { useState, type ReactNode } from "react";
import type { TimeSpan } from "./kit/chart/time/timeGeom.ts";
import type { SessionNumbers } from "./contextPlot/cplotSession";
import { zoomLine } from "./contextPlot/cplotSessionWords";
import { AgentsCard } from "./sessionCharts/AgentsCard";
import { CostCard, MixCard } from "./sessionCharts/CostCards";
import { WindowCard } from "./sessionCharts/WindowCard";
import type { ChartCtl } from "./sessionCharts/chartFrame";

/** A sheet's scroller ends in this much room of its own; the zoom's line reaches down over it, so nothing scrolls past below. */
const UNDER = "calc(-20px - env(safe-area-inset-bottom, 0px))";

export function SessionCharts({ doc, tap = "tap", priceNote, doors, besideDoors, windowNote, more }: {
  doc: SessionNumbers;
  tap?: "tap" | "click";
  priceNote?: ReactNode;
  doors?: ReactNode;
  besideDoors?: ReactNode;
  /** What 100% is, and whose setting the set line is: folded under the window. */
  windowNote?: ReactNode;
  /** Another chart on the same axis (the phone's skills). */
  more?: (ctl: ChartCtl) => ReactNode;
}) {
  const [zoom, setZoom] = useState<TimeSpan | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [agent, setAgent] = useState<string | null>(null);
  const ctl: ChartCtl = { doc, tap, zoom, setZoom, pick, setPick, agent, setAgent };
  return (
    <div className="sc">
      <CostCard ctl={ctl} priceNote={priceNote} />
      <MixCard ctl={ctl} />
      <WindowCard ctl={ctl} actions={doors} note={windowNote}>{besideDoors}</WindowCard>
      <AgentsCard ctl={ctl} />
      {more?.(ctl)}
      {/* One line for all of them, at the foot of the screen while any of them is on it: which stretch, and the way back. */}
      {zoom && (
        <div className="tc-foot" role="status" style={{ position: "sticky", bottom: UNDER, zIndex: 2, minHeight: 44, marginTop: "var(--sp-16)", padding: `0 var(--gutter) calc(0px - ${UNDER})`, background: "var(--bg)", borderTop: "1px solid var(--line)" }}>
          <span>{zoomLine(zoom, Date.now())}</span>
          <button type="button" className="tc-whole" style={{ margin: 0 }} onClick={() => { setPick(null); setZoom(null); }}>show all of it</button>
        </div>
      )}
    </div>
  );
}
