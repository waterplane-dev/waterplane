/**
 * What the session view's charts share: one time axis, one picked moment, one zoom, and the marks
 * that belong to the axis rather than to a series (breaks, times, the crosshair).
 */
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { Selection } from "../kit/chart/time/ChartParts";
import { escapeOn, type TimeSpan } from "../kit/chart/time/timeGeom.ts";
import { useChartDrag } from "../kit/chart/time/useChartDrag.ts";
import { useBoxWidth } from "../kit/chart/useBoxWidth.ts";
import { fmtAxisTime } from "../kit/chart/chartFmt.ts";
import { fmtGap } from "../contextPlot";
import { breakParts, nearestPick, pauseTags, pickTimes, sessionAxis, zoomTo, type SessionAxis, type SessionNumbers } from "../contextPlot/cplotSession";

export interface ChartCtl {
  doc: SessionNumbers;
  zoom: TimeSpan | null;
  setZoom: (z: TimeSpan | null) => void;
  /** The moment read on every chart at once. */
  pick: number | null;
  setPick: (t: number | null) => void;
  /** The subagent read, by id: its bar is ringed, and its own window drawn beside the conversation's. */
  agent: string | null;
  setAgent: (id: string | null) => void;
  /** "tap" on a phone, "click" where there is a mouse. */
  tap: "tap" | "click";
}

/** Room over the upper grid line for its label, and under the floor for the times. */
export const TOP = 20, FOOT = 22;
/** Under the floor of an axis with pauses: a row for how long each was. */
const PAUSES = 14;
const footOf = (ax: SessionAxis) => FOOT + (ax.breaks.length ? PAUSES : 0);
/** The axis ends this far inside the right edge, so the dot at a line's end sits ON its end. */
const INSET = 5;

export function useAxis(ctl: ChartCtl): { w: number; box: (el: HTMLDivElement | null) => void; ax: SessionAxis } {
  const [w, box] = useBoxWidth();
  return { w, box, ax: sessionAxis(Math.max(1, w - INSET), ctl.doc, ctl.zoom) };
}

/** Escape on a session chart: what is picked goes first, then the zoom. False: neither was there, and the key is somebody else's. */
function escaped(e: KeyboardEvent, ctl: ChartCtl, picked: boolean, letGo: () => void): boolean {
  const off = e.key === "Escape" && escapeOn(picked, !!ctl.zoom);
  if (!off) return false;
  e.preventDefault();
  if (off === "pick") letGo(); else ctl.setZoom(null);
  return true;
}

/** A chart whose tap reads a moment. Arrow keys step from request to request. */
export function MomentSvg({ ctl, ax, w, h, label, children }: { ctl: ChartCtl; ax: SessionAxis; w: number; h: number; label: string; children: ReactNode }) {
  const times = pickTimes(ctl.doc, ax);
  const drag = useChartDrag({
    width: w,
    onPick: (x) => ctl.setPick(x == null ? null : nearestPick(times, ax.T(x))),
    onZoom: (a, b) => { const z = zoomTo(ax, a, b); if (z) { ctl.setPick(null); ctl.setZoom(z); } },
  });
  const keys = (e: KeyboardEvent) => {
    if (escaped(e, ctl, ctl.pick != null, () => ctl.setPick(null))) return;
    const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!d || !times.length) return;
    e.preventDefault();
    const i = ctl.pick == null ? (d < 0 ? times.length : -1) : times.indexOf(ctl.pick);
    ctl.setPick(times[Math.max(0, Math.min(times.length - 1, i + d))]!);
  };
  return (
    <svg className="tc-svg" width={w} height={h + footOf(ax)} viewBox={`0 0 ${w} ${h + footOf(ax)}`} role="img" aria-label={label} tabIndex={0} onKeyDown={keys} {...drag.on}>
      {children}
      <Selection sel={drag.sel} top={TOP} h={h - TOP} />
    </svg>
  );
}

/** The next thing in a row of them, or the one before; from nothing picked, the first or the last. */
export function stepIn<T>(all: readonly T[], from: number, d: 1 | -1): T | undefined {
  return all[from < 0 ? (d < 0 ? all.length - 1 : 0) : Math.max(0, Math.min(all.length - 1, from + d))];
}

/** A chart of things: only a tap picks one, and it stays picked when the mouse goes to read it. Arrow keys step from one to the next. */
export function ThingSvg({ ctl, ax, w, h, label, onTap, onStep, picked, letGo, children }: {
  ctl: ChartCtl; ax: SessionAxis; w: number; h: number; label: string; onTap: (x: number, y: number) => void;
  /** To the next one, or the one before. */
  onStep: (d: 1 | -1) => void;
  picked: boolean;
  letGo: () => void;
  children: ReactNode;
}) {
  const lifting = useRef(false);
  const drag = useChartDrag({
    width: w,
    onPick: (x, y) => { if (lifting.current && x != null) onTap(x, y); },
    // Every tap is `onTap`'s: it knows its things, and lets one go when it is tapped again. By place alone a second tap would
    // be "nothing picked", which names no thing, and a neighbour under the same finger could not be reached.
    picked: () => false,
    onZoom: (a, b) => { const z = zoomTo(ax, a, b); if (z) { ctl.setPick(null); ctl.setZoom(z); } },
  });
  const keys = (e: KeyboardEvent) => {
    if (escaped(e, ctl, picked, letGo)) return;
    const d = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : null;
    if (d == null) return;
    e.preventDefault();
    onStep(d);
  };
  return (
    <svg className="tc-svg" width={w} height={h + footOf(ax)} viewBox={`0 0 ${w} ${h + footOf(ax)}`} role="img" aria-label={label} tabIndex={0} onKeyDown={keys} {...drag.on}
      onPointerUp={(e) => { lifting.current = true; drag.on.onPointerUp(e); lifting.current = false; }}>
      {children}
      <Selection sel={drag.sel} top={0} h={h} />
    </svg>
  );
}

/** Where the axis leaves out a long silence: one thin divider with its length under it. `top`: where the
 *  plot begins; without it the divider is a tick on the floor, since rows of names must not be struck through. */
export function Breaks({ ax, h, top = h - 5 }: { ax: SessionAxis; h: number; top?: number }) {
  return <>
    {ax.breaks.map((b) => {
      const m = b.x + b.w / 2, { quiet, wait } = breakParts(b, ax.last);
      const what = [quiet && `${fmtGap(quiet.to - quiet.from)} with no activity`, wait && `${fmtGap(wait.to - wait.from)} up to the usage limit's reset`].filter(Boolean).join(", then ");
      return (
        <g key={b.from}>
          <title>{`${what}: the axis is shortened here`}</title>
          <rect x={b.x} y={top} width={b.w} height={h - top + PAUSES} fill="transparent" />
          <path d={`M${m},${top}V${h + 3}`} className="sc-break" strokeOpacity={0.4} strokeWidth={1} />
        </g>
      );
    })}
    {pauseTags(ax.breaks, ax.w).map((t) => <text key={t.x} x={t.x} y={h + 13} textAnchor="middle" className="tc-tick">{t.text}</text>)}
  </>;
}

/** The parts of the axis time runs evenly on: a line is cut to them, so none is drawn over a silence nobody measured.
 *  `only`: those inside a stretch; `not`: those outside it. */
export function LiveClip({ id, ax, h, only, not }: { id: string; ax: SessionAxis; h: number; only?: TimeSpan; not?: TimeSpan }) {
  const px = (s: TimeSpan): [number, number] => [ax.X(s.from), ax.X(s.to)];
  const edges = [-4, ...ax.breaks.flatMap((b) => [b.x, b.x + b.w]), ax.w + 4];
  const live = edges.flatMap((x, i): [number, number][] => (i % 2 ? [] : [[x, edges[i + 1]!]]));
  const parts = live.flatMap(([a, b]): [number, number][] => {
    if (only) { const [p, q] = px(only); return [[Math.max(a, p), Math.min(b, q)]]; }
    if (not) { const [p, q] = px(not); return [[a, Math.min(b, p)], [Math.max(a, q), b]]; }
    return [[a, b]];
  }).filter(([a, b]) => b > a);
  return <clipPath id={id}>{parts.map(([a, b]) => <rect key={a} x={a} y={-10} width={b - a} height={h + 11} />)}</clipPath>;
}

/** Three times under the chart: its two ends, and its middle by PIXEL (half the time may lie in a break). */
export function Times({ ax, y }: { ax: SessionAxis; y: number }) {
  return <>{([[0, "start"], [ax.w / 2, "middle"], [ax.w, "end"]] as const).map(([x, a]) =>
    <text key={a} x={a === "end" ? x + INSET : x} y={y + (ax.breaks.length ? PAUSES : 0)} className="tc-tick" textAnchor={a}>{fmtAxisTime(ax.T(x), ax.span)}</text>)}</>;
}
