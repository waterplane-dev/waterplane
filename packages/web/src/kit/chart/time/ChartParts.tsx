/**
 * What every chart in the app is drawn from: the card with its headline, the fading fill, labels sitting on their grid
 * line, the end dot, the legend that carries the values. `TimeChart`, `LaneChart` and the session's own charts
 * (`ContextGraph.tsx`, whose time axis has breaks) all use these, so they look alike because they are alike.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { calloutX } from "./timeGeom.ts";

/**
 * A chart with its words: `title` says what happened (computed, or null while there is nothing to say), `sub` says what
 * across and up are and which way is better. Both stand on the page, never only in a tooltip.
 */
export function ChartCard({ title, sub, actions, children }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <section className="tc">
      <div className="tc-head"><h3 className="tc-title">{title}</h3>{actions}</div>
      {sub && <p className="tc-sub">{sub}</p>}
      {children}
    </section>
  );
}

/** The fill under a line: its colour, fading to nothing at the floor. Referenced as `url(#id)`; the id must be `paintId`-safe. */
export function FadeFill({ id, color, from = 0.34 }: { id: string; color: string; from?: number }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor={color} stopOpacity={from} />
      <stop offset="1" stopColor={color} stopOpacity={0} />
    </linearGradient>
  );
}
/** `useId`'s value as something `url(#…)` resolves everywhere: no colons, never a digit first. */
export const paintId = (id: string): string => `w${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;

export interface YTick { v: number; label: string }

/** Hairlines across the whole width. Draw them first, and `GridLabels` last, over the lines. */
export function GridLines({ ticks, Y, x0 = 0, x1 }: { ticks: readonly YTick[]; Y: (v: number) => number; x0?: number; x1: number }) {
  return <>{ticks.map((t) => <line key={t.v} x1={x0} x2={x1} y1={Y(t.v)} y2={Y(t.v)} className={t.v === 0 ? "tc-base" : "tc-grid"} />)}</>;
}
/** Each value on its own line, at the left, or `under` it where a line of the data runs through that place. The floor is named only when it is not 0. */
export function GridLabels({ ticks, Y, x = 0, under }: { ticks: readonly YTick[]; Y: (v: number) => number; x?: number; under?: (t: YTick) => boolean }) {
  return <>{ticks.filter((t) => t.v !== 0).map((t) => <text key={t.v} x={x} y={under?.(t) ? Y(t.v) + 13 : Y(t.v) - 4} className="tc-tick tc-halo">{t.label}</text>)}</>;
}
export function EndDot({ x, y, color, w }: { x: number; y: number; color: string; w: number }) {
  return <circle cx={Math.min(x, w)} cy={y} r={4.5} fill={color} className="tc-ring" />;
}
/** A limit across the chart: dashed, with its words at the right, or (`left`) after the axis' own label. `under`: below its line, for when something else needs the place above. `x`: where they stand (`refPlace`). */
export function RefMark({ y, w, label, color = "var(--chart-4)", left = false, under = false, x = left ? 56 : w }: { y: number; w: number; label: string; color?: string; left?: boolean; under?: boolean; x?: number }) {
  return (
    <g>
      <line x1={0} x2={w} y1={y} y2={y} stroke={color} className="tc-ref" />
      <text x={x} y={under || y < 16 ? y + 14 : y - 5} textAnchor={left ? "start" : "end"} className="tc-tick tc-ink tc-halo">{label}</text>
    </g>
  );
}
export function Selection({ sel, top, h }: { sel: [number, number] | null; top: number; h: number }) {
  return sel && <rect x={Math.min(...sel)} width={Math.abs(sel[1] - sel[0])} y={top} height={h} className="tc-sel" />;
}

/**
 * A picked moment in words, over its line and inside the chart's top margin. `clear` is the axis label at the left that
 * shares that margin. Measured, since the person sets the size of the letters; words too long for the chart go to `onLong`.
 */
export function Callout({ x, y, w, text, clear, onLong }: { x: number; y: number; w: number; text: string; clear: string; onLong: (text: string) => void }) {
  const ref = useRef<SVGTextElement>(null), axis = useRef<SVGTextElement>(null), told = useRef(onLong);
  told.current = onLong;
  useLayoutEffect(() => {
    const e = ref.current, wide = e?.getComputedTextLength() ?? 0;
    if (!e || !text) return;
    const at = calloutX(x, wide, axis.current?.getComputedTextLength() ?? 0, w);
    e.setAttribute("x", String(at ?? w / 2));
    if (at == null && text.includes(" · ")) told.current(text);
  }, [x, w, text, clear]);
  return (
    <>
      <text ref={axis} className="tc-tick" visibility="hidden" aria-hidden="true">{clear}</text>
      <text ref={ref} y={y} textAnchor="middle" className="tc-tick tc-ink tc-halo tc-at">{text}</text>
    </>
  );
}

export interface LegendEntry { key: string; label: ReactNode; value?: ReactNode; color: string; shape?: "box" | "line" | "dash" | "down" | "long" | "dot" | "ring" }
/** Every mark's colour, name and value. The value is ink: the swatch alone carries the colour. */
export function ChartLegend({ entries }: { entries: readonly LegendEntry[] }) {
  if (!entries.length) return null;
  return (
    <div className="tc-legend">
      {entries.map((e) => (
        <span key={e.key}>
          <i aria-hidden="true" className={`tc-sw tc-sw-${e.shape ?? "box"}`} style={{ color: e.color }} />
          <span>{e.label}{e.value != null && <> <b>{e.value}</b></>}</span>
        </span>
      ))}
    </div>
  );
}

/** What is picked, read out by a screen reader, and that it was let go. One per chart: `ChartFoot` has it. */
export function Say({ children }: { children: ReactNode }) {
  const had = useRef(false);
  if (children != null) had.current = true;
  return <span className="tc-say" aria-live="polite">{children ?? (had.current ? "nothing picked" : null)}</span>;
}

/** The line under a chart: the picked moment, or how to use it; and the way back out of a zoom. Its height never changes. `say` false: the chart reads its pick out itself. */
export function ChartFoot({ at, hint, zoomed, onWhole, say = true }: { at: ReactNode | null; hint: ReactNode; zoomed: boolean; onWhole?: () => void; say?: boolean }) {
  return (
    <div className="tc-foot">
      <span className={at == null ? "scrub-hint" : undefined}>{at ?? hint}</span>
      {say && <Say>{at}</Say>}
      {zoomed && onWhole && <button type="button" className="tc-whole" onClick={onWhole}>show all of it</button>}
    </div>
  );
}
