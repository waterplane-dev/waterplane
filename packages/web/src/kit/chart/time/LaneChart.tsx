/**
 * **Rows of stretches over time**: one row per thing, a bar for each stretch it was there (a model that was loaded). The
 * name and its total stand over the row, so nothing has to be matched by colour.
 */
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { ChartFoot, Selection } from "./ChartParts";
import { TimeLabels } from "./TimeChart";
import { barAt, escapeOn, timeTicks, tracksOf, zoomSpan, type TimeSpan } from "./timeGeom.ts";
import { barWords, clockText, momentText } from "./timeWords.ts";
import { useBoxWidth } from "../useBoxWidth.ts";
import { FINGER_PX, useChartDrag } from "./useChartDrag.ts";

export interface Lane {
  key: string; label: string; right?: string; color: string; spans: readonly (readonly [number, number])[];
  /** One per span: how strong its colour is (0 to 1), and the words a tap gives instead of its length. */
  levels?: readonly { v: number; text: string }[];
}

const ROW = 38, BAR = 12;

export interface LaneChartProps {
  span: TimeSpan; lanes: readonly Lane[]; zoom?: TimeSpan | null; onZoom?: (z: TimeSpan | null) => void; label: string; hint?: ReactNode;
  /** Stretches nobody recorded: the row has no track there, so "not loaded" and "not known" look different. */
  gaps?: readonly (readonly [number, number])[];
  /** False where another chart on the screen already carries the way out of the zoom. */
  back?: boolean;
  /** The right edge is now: a bar that reaches it is still going. */
  live?: boolean;
}

export function LaneChart({ span, lanes, zoom = null, onZoom, gaps = [], label, hint = "pick a bar for its times, drag to zoom", back = true, live = false }: LaneChartProps) {

  const [w, box] = useBoxWidth();
  const [pick, setPick] = useState<{ lane: string; t: number } | null>(null);
  const s = zoom ?? span, ms = s.to - s.from || 1, h = lanes.length * ROW;
  const X = (t: number) => Math.max(0, Math.min(w, ((t - s.from) / ms) * w)), T = (x: number) => s.from + (x / (w || 1)) * ms;
  /** Of the part on screen. */
  const middle = ([a, b]: readonly [number, number]) => (Math.max(a, s.from) + Math.min(b, s.to)) / 2;
  const lane = pick && lanes.find((l) => l.key === pick.lane), bar = lane ? barAt(lane.spans, pick.t, s) : -1, on = bar < 0 ? null : lane!.spans[bar]!;
  const nearest = (l: Lane, x: number) => l.spans.map((p) => ({ p, d: Math.max(X(p[0]) - x, x - X(p[1]), 0) })).sort((a, b) => a.d - b.d)[0];
  const drag = useChartDrag({
    width: w || 1,
    picked: (x, y) => !!on && lanes[Math.floor(y / ROW)] === lane && x >= X(on[0]) - FINGER_PX && x <= X(on[1]) + FINGER_PX
      // A narrow bar beside it, under the same finger, is another bar.
      && nearest(lane!, x)?.p === on,
    onPick(x, y) {
      const l = x == null ? undefined : lanes[Math.floor(y / ROW)];
      // The nearest bar of the row under the finger, within a fingertip.
      const near = l && nearest(l, x!);
      setPick(l && near && near.d <= FINGER_PX ? { lane: l.key, t: middle(near.p) } : null);
    },
    onZoom: onZoom && ((a, b) => { const z = zoomSpan(T(a), T(b), span, 5 * 60_000); if (z) { setPick(null); onZoom(z); } }),
  });
  const xt = timeTicks(s, Math.max(2, Math.floor(w / 80)));
  const tracks = tracksOf(s, gaps);
  const text = on && `${lane!.label}: ${lane!.levels ? `${momentText(on[0], ms)} to ${clockText(on[1])}, ${lane!.levels[bar]!.text}` : barWords(on, s, live && s.to >= span.to - 1000)}`;
  /** Left and right go from bar to bar of a row, up and down from row to row. */
  const keys = (e: KeyboardEvent) => {
    const off = e.key === "Escape" && escapeOn(!!on, !!zoom && !!onZoom);
    if (off) { e.preventDefault(); if (off === "pick") setPick(null); else onZoom!(null); return; }
    const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0, dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    const rows = lanes.map((l) => ({ key: l.key, bars: l.spans.filter(([a, b]) => b > s.from && a < s.to) })).filter((r) => r.bars.length);
    if (!(dx || dy) || !rows.length) return;
    e.preventDefault();
    const at = on ? rows.findIndex((r) => r.key === pick!.lane) : -1;
    const row = rows[at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + dy))]!, n = row.bars.length - 1;
    const k = at < 0 || dy ? n : Math.max(0, Math.min(n, row.bars.indexOf(on!) + dx));
    setPick({ lane: row.key, t: middle(row.bars[k]!) });
  };
  return (
    <div className="tc-plot" ref={box}>
      {w > 0 && (
        <svg className="tc-svg" width={w} height={h + 20} viewBox={`0 0 ${w} ${h + 20}`} role="img" aria-label={label} tabIndex={0} onKeyDown={keys} {...drag.on}>
          {lanes.map((l, i) => (
            <g key={l.key}>
              <text x={0} y={i * ROW + 12} className="tc-name">{l.label}</text>
              {l.right && <text x={w} y={i * ROW + 12} textAnchor="end" className="tc-tick">{l.right}</text>}
              {tracks.map(([a, b]) => <rect key={a} x={X(a)} y={i * ROW + 18} width={Math.max(0, X(b) - X(a))} height={BAR} rx={4} className="tc-lane" />)}
              {l.spans.map((p, k) => {
                if (p[1] <= s.from || p[0] >= s.to) return null;
                const lv = l.levels?.[k];
                if (lv) return <rect key={p[0]} x={X(p[0])} y={i * ROW + 18} width={Math.max(1, X(p[1]) - X(p[0]) - 0.75)} height={BAR} rx={1.5} fill={l.color} fillOpacity={0.06 + 0.94 * lv.v} className={p === on ? "tc-on" : undefined} />;
                const bw = Math.max(2, X(p[1]) - X(p[0]));
                return <rect key={p[0]} x={Math.min(X(p[0]), w - bw)} y={i * ROW + 18} width={bw} height={BAR} rx={Math.min(4, bw / 2)} fill={l.color} className={p === on ? "tc-on" : undefined} />;
              })}
            </g>
          ))}
          <TimeLabels span={s} at={xt.at} days={xt.days} w={w} y={h + 14} ends={!!zoom} />
          <Selection sel={drag.sel} top={0} h={h} />
        </svg>
      )}
      <ChartFoot at={text} hint={hint} zoomed={back && !!zoom} onWhole={onZoom && (() => onZoom(null))} />
    </div>
  );
}
