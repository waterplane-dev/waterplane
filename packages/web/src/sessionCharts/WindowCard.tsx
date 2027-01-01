/** How full the context window has been, with everything that cut it or stopped it. */
import { useId, type ReactNode } from "react";
import { ChartCard, ChartLegend, EndDot, FadeFill, GridLabels, GridLines, paintId, type LegendEntry } from "../kit/chart/time/ChartParts";
import { areaPath, linePath } from "../kit/chart/time/timeGeom.ts";
import { fmtTokens } from "../kit/chart/chartFmt.ts";
import { eventLabel, fmtReading, seriesSummary } from "../contextPlot";
import { clipRun, limitStretches, onLine, placeTags, textW, windowRuns, windowTop, type Box, type Step } from "../contextPlot/cplotSession";
import { cutName } from "../contextPlot/cplotSessionAgents";
import { spendLines } from "../contextPlot/cplotSessionSpend";
import { breaksLine, earlyLimits, limitLine, momentLine, windowHeadline, windowMarks, windowSplit, windowSub } from "../contextPlot/cplotSessionWords";
import { Breaks, LiveClip, MomentSvg, Times, TOP, useAxis, type ChartCtl } from "./chartFrame";

const NAMED_DROPS = 6;
const H = 176;
// A compaction is ink: amber is the limit line's here, and a kind's and a model's on the cards beside it.
const OWN = "var(--ctx-series)", CUT = "var(--fg)", LIMIT = "var(--ctx-compact)", STOP = "var(--ctx-limit)", THEIRS = "color-mix(in srgb, var(--fg) 60%, transparent)";

export function WindowCard({ ctl, actions, note, children }: {
  ctl: ChartCtl;
  /** The doors that change the window: `/compact` and the auto-compact settings. */
  actions?: ReactNode;
  note?: ReactNode;
  /** What has to stand beside those doors. */
  children?: ReactNode;
}) {
  const { doc, pick } = ctl, { samples, events, windowTok } = doc, agents = doc.agents ?? [];
  const { w, box, ax } = useAxis(ctl), id = paintId(useId());
  const last = samples[samples.length - 1];
  if (!last) return null;
  const { runs, drops, held } = windowRuns(doc);
  const peak = Math.max(...samples.map((s) => s.tok), ...drops.map((d) => d.pre)), limit = limitLine(doc);
  // Only the picked subagent's window is drawn: all of them at once bury the conversation's own.
  const agent = agents.find((a) => a.id === ctl.agent && a.ctx?.length);
  const theirs = agent && clipRun(agent.ctx as Step[], ax.from, ax.to, true);
  const y = windowTop(windowTok, Math.max(peak, agent?.peakTok ?? 0, ...(agent?.ctx ?? []).map(([, v]) => v), limit?.v ?? 0));
  const Y = (v: number) => TOP + (1 - Math.min(v, y.top) / y.top) * (H - TOP);
  const taken: Box[] = [
    ...(limit ? [{ x: w - textW(limit.text), y: Y(limit.v) - 15, w: textW(limit.text), h: 13 }] : []),
    ...y.ticks.slice(1).map((t) => ({ x: 0, y: Y(t.v) - 14, w: 32, h: 13 })),
  ];
  const shown = drops.filter((d) => d.t >= ax.from && d.t <= ax.to);
  const lines = runs.map((r) => clipRun(r, ax.from, ax.to)).filter((r) => r.length);
  // The newest few are named where their words lie on nothing; the legend and a tap have the others.
  const covers = (b: Box) => (!!limit && Y(limit.v) > b.y && Y(limit.v) < b.y + b.h) || lines.some((r) => onLine(b, r.map(([t, v]) => ({ x: ax.X(t), y: Y(v) }))))
    || shown.some((d) => ax.X(d.t) > b.x && ax.X(d.t) < b.x + b.w);
  const words = (d: (typeof drops)[number]) => (d.post != null ? `${fmtTokens(d.pre)} → ${fmtTokens(d.post)}` : null);
  const tags = placeTags(shown.filter((d) => d.post != null).slice(-NAMED_DROPS).map((d) => ({ x: ax.X(d.t), y: Y(d.pre), text: words(d)! })), taken, w, covers);
  const stops = limitStretches(events), drawn = stops.filter((l) => l.from >= ax.whole.from), stopsIn = drawn.filter((l) => l.to >= ax.from && l.from <= ax.to);
  const at = pick != null && pick >= ax.from && pick <= ax.to ? pick : null;
  // Without a pick, what stood at the right edge: now, or the end of the stretch zoomed to.
  const read = at ?? ax.to;
  const standing = held.filter((s) => s.t <= read).at(-1), request = samples.filter((s) => s.t <= read).at(-1);
  // Beside a mark, the pick says what it was: which kind of compaction, or when the account is back.
  const near = at == null ? undefined
    : [...shown.map((d) => ({ x: ax.X(d.t), event: d.event })), ...stopsIn.map((l) => ({ x: ax.X(l.from), event: l.event }))]
      .map((m) => ({ ...m, d: Math.abs(m.x - ax.X(at)) })).filter((m) => m.d <= 10).sort((a, b) => a.d - b.d)[0];
  const split = at != null ? null : !standing || standing.tok === request?.tok ? windowSplit(request, ax.span, request === last) : null;
  const e = lines[lines.length - 1]?.at(-1);
  const moment = at == null ? null : momentLine(at, standing, request, windowTok, ax.span, near && eventLabel(near.event).text);
  // Said on the cost chart where there is one.
  const alone = !spendLines(doc), pauses = alone ? breaksLine(ax) : null, early = earlyLimits(stops, ax.whole.from);

  // The headline has the size, the line below its tokens, and a tap a line of its own; in a zoom, or without that line, it is said here.
  const newest = shown[shown.length - 1], unsaid = newest && words(newest) && !tags.some((t) => t.text === words(newest));
  const legend: LegendEntry[] = [
    { key: "own", label: "this conversation", color: OWN, shape: "line", ...(at == null && standing && (ctl.zoom || !split) ? { value: fmtReading(standing.tok, windowTok) } : {}) },
    ...(agent ? [{ key: "agent", label: `“${cutName(agent.what ?? agent.type ?? "subagent", 210)}”, its own window, at most`, color: THEIRS, shape: "line" as const, value: agent.peakTok ? fmtTokens(agent.peakTok) : "not known" }] : []),
    ...(drops.length ? [{ key: "cut", label: `compaction${drops.length > 1 ? ` (${drops.length})` : ""}${unsaid && shown.length > 1 ? ", the last" : ""}`, color: CUT, shape: "dot" as const, ...(unsaid ? { value: words(newest) } : {}) }] : []),
    ...(drawn.length ? [{ key: "stop", label: `usage limit${drawn.length > 1 ? ` (${drawn.length})` : ""}`, color: STOP }] : []),
  ];
  return (
    <ChartCard title={windowHeadline(samples, drops, windowTok, ax.whole.to - ax.whole.from, doc.truncated)} sub={windowSub(windowTok, y.pct)}>
      <div className="tc-plot" ref={box}>
        {w > 0 && (
          <MomentSvg ctl={ctl} ax={ax} w={w} h={H} label={`context window over time: ${seriesSummary(samples, events, windowTok, agents) ?? ""}`}>
            <defs><LiveClip id={`${id}c`} ax={ax} h={H} /><FadeFill id={id} color={OWN} from={0.36} /></defs>
            <GridLines ticks={y.ticks} Y={Y} x1={w} />
            {stopsIn.map((l) => {
              const x = ax.X(l.from);
              return (
                <g key={l.from}>
                  <title>{eventLabel(l.event).text}</title>
                  <rect x={x} y={TOP} width={Math.max(2, ax.X(l.to) - x)} height={H - TOP} fill={STOP} fillOpacity={0.14} />
                  <rect x={Math.max(0, Math.min(w - 7, x))} y={TOP} width={7} height={7} rx={1.5} fill={STOP} />
                </g>
              );
            })}
            {lines.map((r) => <path key={r[0]![0]} d={areaPath(r, ax.X, Y)} fill={`url(#${id})`} />)}
            <g clipPath={`url(#${id}c)`}>
              {theirs && theirs.length > 1 && <path d={linePath(theirs, ax.X, Y)} className="sc-agent" />}
              {lines.map((r) => <path key={r[0]![0]} d={linePath(r, ax.X, Y)} stroke={OWN} className="tc-line" />)}
            </g>
            <Breaks ax={ax} h={H} top={TOP} />
            {limit && <line x1={0} x2={w} y1={Y(limit.v)} y2={Y(limit.v)} stroke={LIMIT} className="tc-ref" />}
            {limit && <text x={w} y={Y(limit.v) - 5} textAnchor="end" className="tc-tick tc-ink tc-halo">{limit.text}</text>}
            {shown.map((d) => (
              <g key={d.t}>
                <title>{eventLabel(d.event).text}</title>
                {d.post != null && <line x1={ax.X(d.t)} x2={ax.X(d.t)} y1={Y(d.pre)} y2={Y(d.post)} stroke={CUT} className="sc-drop" />}
                <circle cx={ax.X(d.t)} cy={Y(d.pre)} r={4.5} fill={CUT} className="tc-ring" />
              </g>
            ))}
            <GridLabels ticks={y.ticks} Y={Y} />
            {tags.map((t) => <text key={`${t.x},${t.y}`} x={t.x} y={t.y} textAnchor={t.anchor} className="tc-tick sc-tag tc-halo">{t.text}</text>)}
            {at == null && e && <EndDot x={ax.X(e[0])} y={Y(e[1])} color={OWN} w={w} />}
            {at != null && <line x1={ax.X(at)} x2={ax.X(at)} y1={TOP} y2={H} className="tc-cross" />}
            {at != null && standing && <circle cx={ax.X(at)} cy={Y(standing.tok)} r={4.5} fill={OWN} className="tc-ring" />}
            <Times ax={ax} y={H + 16} />
          </MomentSvg>
        )}
        <ChartLegend entries={legend} />
      </div>
      {(moment || split) && <p className="tc-sub sc-facts" aria-live="polite" style={moment ? { color: "var(--fg)" } : undefined}>{moment ?? split}</p>}
      {early && <p className="tc-sub sc-facts">{early}</p>}
      {pauses && <p className="tc-sub sc-facts">{pauses}</p>}
      {doc.truncated && alone && <p className="tc-sub sc-facts">This log is longer than the desktop reads in one go, so the line starts part-way through it.</p>}
      <div className="sc-folds"><details className="hint-more"><summary>{limit ? "what 100% is, the limit line, and the highest reading" : "what 100% is, and the highest reading"}</summary><p>{note} {windowMarks(doc, peak)}</p></details></div>
      {actions && <div className="sc-doors">{actions}</div>}
      {children}
    </ChartCard>
  );
}
