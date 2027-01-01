/**
 * "Agent readings over time": did agents get cheaper or faster after an instruction change?
 *
 * One card, one repo (default: the one in front of you) or every repo, one model at a time, one
 * reading at a time, on a day or week axis, with what changed drawn beneath it as shapes. Tap a
 * mark to read the same reading 14 days before and after it next to the band that day-to-day
 * variation alone makes. Geometry and every sentence are `agentSeriesPlot.ts`; the medians and
 * the comparison are shared `agentseries/`. It judges nothing, and a reading with too few sessions
 * says so rather than drawing a zero.
 */
import { useCallback, useContext, useId, useMemo, useState } from "react";
import { Loader2, Plug } from "lucide-react";
import {
  agentSourceText, BY_MODEL_DEFAULT_DAYS, compareAround, derivedMarkers, fmtCount, MODEL_CLI_TEXT, normalizeModel, repoLabel, seriesOf, SKILLS_RULE_TEXT, START_PARTS,
  type AgentMarker, type AgentPoint, type SeriesBucket, type SeriesReading,
} from "@waterplane/shared";
import {
  Button, ChartCard, ChartFoot, ChartLegend, columnPath, Empty, EndDot, FadeFill, GridLabels, GridLines, MODEL_SLOT, modelBands, niceTop, paintId, seam, SERIES, SLOT,
  useBoxWidth, useRemoteResource,
} from "@waterplane/kit";
import { ledgers, useCore } from "@waterplane/sdk";
import { ScopeCard } from "./TokenInsights.tsx";
import { PageBands } from "./pageBands.ts";
import { AgentModelCompare } from "./AgentModelCompare.tsx";
import {
  absentSummary, absentWhy, allAbsent, axisOf, clipBuckets, COMPARE_NOTE, compareWords, coverFrom, dayGrainOffered, fmtKChars,
  type Grain, markerKind, markerWords, bucketFigureWords, changesTitle, groupedPartOrder, keyText, partsTitle, seriesTitle, unnamedText, MARK_GAP, MARK_ROW_H, markerPickLabel, foldedCompareWords, modelsIn, partBands, partTwinWords, placeMarkers,
  type PlacedMarker, ratioScale, READINGS, readingDef, runsOf, shapePath, slotAtX, slotX, stackTops, valuesOnAxis,
} from "./agentSeriesPlot.ts";

/** The charts use the whole width; their labels stand on the grid lines. */
const PAD_R = 8;
const TOP = 20;
const CHART_H = 130;
const ROW_H = MARK_ROW_H;

type Scope = string; // a repo id, or "all"

export function AgentSeriesCard({ online }: { online: boolean }) {
  const c = useCore();
  const targets = c.world.repos.filter((r) => r.isPrimary);
  const [scope, setScope] = useState<Scope>(() => c.world.activeRepo?.id ?? "all");
  const [grainPick, setGrain] = useState<Grain>("week");
  const [reading, setReading] = useState<SeriesReading>("start");
  const [picked, setPicked] = useState<string | null>(null);
  const [mark, setMark] = useState<string | null>(null);
  /** Which change of a folded mark the before/after is centred on (index into its `markers`); 0 = the earliest. */
  const [markSub, setMarkSub] = useState(0);
  const [slot, setSlot] = useState<number | null>(null);
  /** Over time (one model, one reading) or by model (every reading, two models side by side, R-metrics-072). */
  const [view, setView] = useState<"time" | "model">("time");
  const [byDays, setByDays] = useState(BY_MODEL_DEFAULT_DAYS);
  const [width, boxRef] = useBoxWidth();
  const one = scope !== "all";
  // The skills switch reads one repo's files: this card's repo, or with every repo picked the one in
  // front of you (it opens on All repos, which is the same file for every repo).
  const skillsRepo = one ? scope : c.world.activeRepo?.id ?? targets[0]?.id ?? null;

  const pts = useRemoteResource(`agentpoints:${scope}`, () => ledgers.agentPoints(one ? scope : null), { offline: !online, cache: { shape: 1 } });
  const mk = useRemoteResource(`agentmarkers:${scope}`, () => ledgers.agentMarkers(scope), { offline: !online, enabled: one, cache: { shape: 1 } });
  const doc = pts.data && pts.data.ok ? pts.data : null;
  const refusal = pts.data && !pts.data.ok ? pts.data.error : null;

  const def = readingDef(reading);
  const cover = useMemo(() => (doc ? coverFrom(doc.points, doc.cut) : null), [doc]);
  const points = useMemo<AgentPoint[]>(() => {
    if (!doc) return [];
    if (!cover?.from) return doc.points;
    const [y, m, d] = cover.from.split("-").map(Number) as [number, number, number];
    const from = new Date(y, m - 1, d).getTime();
    return doc.points.filter((p) => p.t0 >= from);
  }, [doc, cover]);

  // A window too wide for day slots loses the Day chip; a picked Day then reads as Week.
  const dayOk = useMemo(() => dayGrainOffered(points), [points]);
  const grain: Grain = grainPick === "day" && !dayOk ? "week" : grainPick;
  const { models, unnamed } = useMemo(() => modelsIn(points, reading), [points, reading]);
  const model = picked && models.some((m) => m.model === picked) ? picked : models[0]?.model;
  const { bands: mbands, restSlot } = useMemo(
    () => modelBands(models.map((m) => ({ key: m.model, label: normalizeModel(m.model) ?? m.model }))), [models]);
  const page = useContext(PageBands);
  /** The colour the model has on the rest of the page; its own cut only for a model the page has no row for. */
  const hueOf = (id: string): string => {
    const alias = normalizeModel(id) ?? id;
    const s = page?.bands.find((b) => b.alias === alias)?.slot ?? mbands.find((b) => b.alias === alias)?.slot ?? restSlot ?? 4;
    return MODEL_SLOT[s] ?? "var(--muted)";
  };

  const hue = model ? hueOf(model) : SERIES;

  const series = useMemo(() => {
    const raw: SeriesBucket[] = seriesOf(points, { grain, ...(model ? { model } : {}) });
    return clipBuckets(raw, cover?.from ?? null);
  }, [points, grain, model, cover]);
  const left = 0;
  const right = Math.max(40, width);
  const axis = useMemo(() => axisOf(series.map((b) => b.key), grain), [series, grain]);
  const n = axis.keys.length;

  const markers = useMemo<AgentMarker[]>(() => {
    if (!doc) return [];
    return one ? (mk.data && mk.data.ok ? mk.data.markers : []) : derivedMarkers(points, { listings: false });
  }, [doc, one, mk.data, points]);
  const layout = useMemo(() => placeMarkers(markers, axis, left, right, MARK_GAP), [markers, axis, left, right]);
  const sel: PlacedMarker | undefined = layout.placed.find((p) => `${p.kind}:${p.markers[0]!.t}` === mark);
  const at = sel ? sel.markers[Math.min(markSub, sel.markers.length - 1)]! : undefined;
  const cmp = useMemo(
    () => (at ? compareAround(points, at.t, { reading, ...(model ? { model } : {}) }) : null),
    [at, points, reading, model]);

  const pick = useCallback((b: SeriesBucket) => (reading === "start" ? b.start : reading === "look" ? b.look : reading === "req" ? b.req : reading === "skills" ? b.skills : b.subStart), [reading]);
  const values = useMemo(() => valuesOnAxis(axis, series, pick), [axis, series, pick]);
  const why = absentSummary(series, pick);
  const id = paintId(useId());
  /** A scale from 0 to a round top, with the floor, half and top named by `fmt`. */
  const scale = (peak: number, fmt: (v: number) => string) => {
    const top = niceTop(peak, false);
    return { Y: (v: number) => TOP + (CHART_H - TOP) * (1 - v / top), ticks: [0, top / 2, top].map((v) => ({ v, label: fmt(v) })) };
  };
  const y = scale(Math.max(0, ...values.filter((v): v is number => v !== null)), fmtCount);
  const parts = useMemo(() => (reading === "start" ? partBands(axis, series, groupedPartOrder(START_PARTS)) : []), [axis, series, reading]);
  const tops = useMemo(() => stackTops(parts, n), [parts, n]);
  const partMax = Math.max(0, ...(tops[tops.length - 1] ?? []).map((t) => t.hi));
  const py = scale(partMax, fmtKChars);

  const slotW = n > 0 ? (right - left) / n : 0;
  // The slot under a finger, by x: the chart is the picker (pointerdown, then drag), never a row of
  // thin tap targets. `touchAction: pan-y` keeps the page scrolling vertically over it.
  const scrub = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = slotAtX(((e.clientX - r.left) / Math.max(1, r.width)) * width, n, left, right);
    if (i >= 0) setSlot(i);
  };
  const readIdx = slot !== null && slot < n ? slot : values.map((v, i) => (v !== null ? i : -1)).filter((i) => i >= 0).pop() ?? null;
  const readBucket = readIdx !== null ? series.find((b) => b.key === axis.keys[readIdx]) : undefined;
  const readout = readIdx === null ? null : readBucket
    ? `${grain === "week" ? "week from " : ""}${keyText(axis.keys[readIdx]!)} · ${
      bucketFigureWords(def, pick(readBucket)) ?? absentWhy(pick(readBucket))}`
    : `${grain === "week" ? "week from " : ""}${keyText(axis.keys[readIdx]!)} · no sessions`;

  const partTwin = reading === "start" ? partTwinWords(readBucket, START_PARTS) : null;
  const ticks = n === 0 ? [] : [0, Math.floor((n - 1) / 2), n - 1].filter((v, i, a) => a.indexOf(v) === i);
  const markH = layout.rows.length * ROW_H;
  // Each name under its own point; at an edge it leans inward instead of running over.
  const dayLabels = (at: number) => ticks.map((i) => {
    const x = slotX(i, n, left, right), lean = x < 30 ? "start" : x > width - 30 ? "end" : "middle";
    return <text key={i} x={lean === "start" ? 0 : lean === "end" ? width : x} y={at} textAnchor={lean} className="tc-tick">{keyText(axis.keys[i]!)}</text>;
  });

  const reset = () => { setMark(null); setMarkSub(0); setSlot(null); };
  const chips = (
    <>
      <select className="search" aria-label="repo" value={scope} onChange={(e) => { setScope(e.target.value); reset(); }}>
        {targets.map((r) => <option key={r.id} value={r.id}>{repoLabel(r)}</option>)}
        <option value="all">All repos</option>
      </select>
      {(["week", "day"] as const).filter((g) => g === "week" || dayOk).map((g) => (
        <Button key={g} className={grain === g ? "active" : undefined} onClick={() => { setGrain(g); reset(); }}>{g}</Button>
      ))}
    </>
  );

  return (
    <ScopeCard title="Agent readings over time" chips={chips}
      caption={one ? "This repo, its full history." : "Every repo on this desktop. Memory and skills-listing marks need one repo, since each repo has its own."}>
      <div className="ts-probe" ref={boxRef} />
      <Empty res={pts} empty={!doc} thing="agent readings">
        {refusal ?? "No conversation logs to read."}
      </Empty>
      {pts.inflight && doc && <Loader2 size={13} className="spin" aria-label="refreshing" />}
      {doc && <>
        {cover?.words && <div className="empty ts-caveat">{cover.words}</div>}

        <div className="ts-filter" role="group" aria-label="view">
          <span className="ctx-stackpick-lab">view</span>
          <Button className={view === "time" ? "active" : undefined} onClick={() => { setView("time"); reset(); }}>over time</Button>
          <Button className={view === "model" ? "active" : undefined} onClick={() => { setView("model"); reset(); }}>by model</Button>
        </div>
        {view === "model" ? <>
          <AgentModelCompare points={points} width={width} days={byDays} setDays={setByDays} hueOf={hueOf} />
          <div className="empty ts-caveat">{agentSourceText()} Median per model over the chosen days; skill loads compare the mean, with the share that loaded at least one.</div>
        </> : <>

        <div className="ts-filter" role="group" aria-label="model">
          <span className="ctx-stackpick-lab">model</span>
          {models.map((m) => (
            <Button key={m.model} className={m.model === model ? "active" : undefined}
              onClick={() => { setPicked(m.model); reset(); }}>
              <span aria-hidden="true" style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, marginRight: 5, background: hueOf(m.model) }} />
              {normalizeModel(m.model) ?? m.model}
            </Button>
          ))}
        </div>
        {models.length > 1 && <details className="hint-more ctx-method">
          <summary>why one model at a time</summary>
          <p>Sessions on different models are never pooled, because a model change moves these readings more than an instruction edit does.</p>
        </details>}
        {unnamed > 0 && <div className="empty ts-caveat">{unnamedText(unnamed)}</div>}

        <div className="ts-filter" role="group" aria-label="reading">
          <span className="ctx-stackpick-lab">reading</span>
          {READINGS.map((r) => (
            <Button key={r.id} className={r.id === reading ? "active" : undefined} onClick={() => { setReading(r.id); reset(); }}>{r.label}</Button>
          ))}
        </div>

        {n === 0 || why !== null && allAbsent(values) ? (
          <div className="empty ts-caveat">{n === 0 ? "No sessions for this model here." : why} {n > 0 && "Nothing is drawn rather than a zero."}</div>
        ) : width > 0 && <>
          <ChartCard title={seriesTitle(def, values, axis.keys, grain)} sub={`Across: ${grain}s. Up: ${def.unit}, ${def.better}.`}>
          <div className="tc-plot">
          <svg className="tc-svg" width={width} height={CHART_H + 22} viewBox={`0 0 ${width} ${CHART_H + 22}`}
            role="img" aria-label={`${def.label}, ${reading === "skills" ? "mean" : "median"} per ${grain}`}
            onPointerDown={scrub} onPointerMove={(e) => { if (e.buttons) scrub(e); }}>
            <defs><FadeFill id={id} color={hue} /></defs>
            <GridLines ticks={y.ticks} Y={y.Y} x1={width} />
            {runsOf(values).map((run, k) => {
              if (run.length === 1) return <circle key={k} cx={slotX(run[0]!.i, n, left, right)} cy={y.Y(run[0]!.v)} r={3} fill={hue} />;
              const d = run.map((p, j) => `${j ? "L" : "M"}${slotX(p.i, n, left, right).toFixed(1)} ${y.Y(p.v).toFixed(1)}`).join("");
              return (
                <g key={k}>
                  <path d={`${d}V${CHART_H}H${slotX(run[0]!.i, n, left, right).toFixed(1)}Z`} fill={`url(#${id})`} />
                  <path d={d} className="tc-line" stroke={hue} />
                </g>
              );
            })}
            {slot !== null && readIdx !== null && <line x1={slotX(readIdx, n, left, right)} x2={slotX(readIdx, n, left, right)} y1={TOP} y2={CHART_H} className="tc-cross" />}
            {readIdx !== null && values[readIdx] !== null && <EndDot x={slotX(readIdx, n, left, right)} y={y.Y(values[readIdx]!)} color={hue} w={width} />}
            <GridLabels ticks={y.ticks} Y={y.Y} />
            {dayLabels(CHART_H + 16)}
          </svg>
          <ChartFoot at={readout} hint="pick a point for its value" zoomed={false} />
          </div>
          </ChartCard>

          {reading === "start" && parts.length > 0 && (
          <ChartCard title={partsTitle(parts, readIdx) ?? "What the first request carried"}
            sub={`Across: ${grain}s. Up: characters in a session’s first request, by part, lower is cheaper.`}
            actions={skillsRepo && <Button onClick={() => c.nav.openSkills(skillsRepo, one ? "repo" : "all")}
                title={one ? "Turn this repo's skills and plugins on or off; new sessions only" : "Turn skills and plugins on or off for every repo; new sessions only"}>
                <Plug size={12} /> skills &amp; plugins →
              </Button>}>
            <div className="tc-plot">
            <svg className="tc-svg" width={width} height={CHART_H + 22} viewBox={`0 0 ${width} ${CHART_H + 22}`} role="img" aria-label="start context by part, characters"
              onPointerDown={scrub} onPointerMove={(e) => { if (e.buttons) scrub(e); }}>
              <GridLines ticks={py.ticks} Y={py.Y} x1={width} />
              {axis.keys.map((key, i) => {
                const own = parts.flatMap((b, bi) => (b.values[i] == null ? [] : [{ b, lo: py.Y(tops[bi]![i]!.lo), hi: py.Y(tops[bi]![i]!.hi) }]));
                const w = Math.max(1, Math.min(22, slotW * 0.72)), x = slotX(i, n, left, right) - w / 2;
                return (
                  <g key={key} fillOpacity={slot !== null && slot !== i ? 0.4 : 1}>
                    {own.map(({ b, lo, hi }, k) => {
                      const h = Math.max(0.75, lo - hi - (k ? seam(lo - hi) : 0)), fill = b.slot === null ? "var(--muted)" : SLOT[b.slot];
                      return k === own.length - 1 ? <path key={b.id} d={columnPath(x, hi, w, h)} fill={fill} /> : <rect key={b.id} x={x} y={hi} width={w} height={h} fill={fill} />;
                    })}
                  </g>
                );
              })}
              <GridLabels ticks={py.ticks} Y={py.Y} />
              {dayLabels(CHART_H + 16)}
            </svg>
            <ChartLegend entries={parts.map((b) => ({
              key: b.id, label: b.label, color: b.slot === null ? "var(--muted)" : SLOT[b.slot] ?? "var(--muted)",
              value: readIdx !== null && b.values[readIdx] != null ? fmtKChars(b.values[readIdx]!) : undefined,
            }))} />
            </div>
            {partTwin && <details className="hint-more ctx-method">
              <summary>every part{readIdx !== null ? `, ${grain === "week" ? "week from " : ""}${keyText(axis.keys[readIdx]!)}` : ""}</summary>
              <p>{partTwin}</p>
              <p>The median of the sessions that measured each part on their first request. The grey part of a column folds the smaller ones.</p>
            </details>}
          </ChartCard>
          )}

          {/* What changed: one row per kind, a shape AND its word; a tap reads the before and after. */}
          <ChartCard title={layout.placed.length > 0 ? changesTitle(markers.length - layout.outside) : "What changed"} sub={layout.placed.length > 0 ? `One shape per change, on the same ${grain}s. Pick one to compare the days before and after it.` : undefined}>
          {layout.placed.length > 0 ? (
            <svg className="tc-svg" width={width} height={markH + 22} viewBox={`0 0 ${width} ${markH + 22}`} role="group" aria-label="changes on the same axis">
              {layout.rows.map((k, row) => (
                <g key={k}>
                  <line x1={left} x2={right} y1={row * ROW_H + ROW_H / 2} y2={row * ROW_H + ROW_H / 2} className="tc-grid" />
                  <text x={0} y={row * ROW_H + 13} className="tc-tick">{markerKind(k).word}</text>
                </g>
              ))}
              {layout.placed.map((p) => {
                const key = `${p.kind}:${p.markers[0]!.t}`;
                const cy = p.row * ROW_H + ROW_H / 2;
                const on = key === mark;
                return (
                  <g key={key} role="button" tabIndex={0} aria-label={markerWords(p)} style={{ cursor: "pointer" }}
                    onClick={() => { setMark(on ? null : key); setMarkSub(0); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { setMark(on ? null : key); setMarkSub(0); } }}>
                    <rect x={p.x - MARK_GAP / 2} y={p.row * ROW_H} width={MARK_GAP} height={ROW_H} fill="transparent" />
                    {on && <circle cx={p.x} cy={cy} r={9} fill="none" stroke="var(--accent)" strokeWidth={1.5} />}
                    <path d={shapePath(markerKind(p.kind).shape, p.x, cy, 5)} fill="var(--fg)" fillOpacity={0.8} />
                    {p.count > 1 && <text x={p.x + 7} y={cy - 5} fontSize={8} fill="var(--fg)">{p.count}</text>}
                  </g>
                );
              })}
              {dayLabels(markH + 14)}
            </svg>
          ) : <div className="empty ts-caveat">No changes are known in these days{one ? "." : "; instruction changes are read per repo, so pick one."}</div>}
          {layout.outside > 0 && <div className="empty ts-caveat">{layout.outside} more changes fall on days outside this axis.</div>}
          {one && mk.data && mk.data.ok && mk.data.absent.map((a) => <div key={a} className="empty ts-caveat">{a}</div>)}
          {one && mk.data && !mk.data.ok && <div className="empty ts-caveat">Changes could not be read: {mk.data.error}</div>}

          {sel && cmp && <div aria-live="polite">
            <div className="empty ts-caveat">{markerWords(sel)}</div>
            {sel.markers.length > 1 && (
              <div className="ts-filter" role="group" aria-label="changes in this mark">
                <span className="ctx-stackpick-lab">compare around</span>
                {sel.markers.map((m, i) => (
                  <Button key={`${m.t}:${m.label}`} className={at === m ? "active" : undefined} onClick={() => setMarkSub(i)}>{markerPickLabel(m)}</Button>
                ))}
              </div>
            )}
            {at && foldedCompareWords(sel, at) && <div className="empty ts-caveat">{foldedCompareWords(sel, at)}</div>}
            {at?.kind === "modelCli" && <div className="empty ts-caveat">{MODEL_CLI_TEXT}</div>}
            <div className="empty ts-caveat">{compareWords(def, cmp)}</div>
            {!("absent" in cmp) && (() => {
              const s = ratioScale(cmp.ratio, cmp.band, Math.max(60, width - 2 * PAD_R));
              return (
                <svg width={width} height={34} role="img" aria-label="the ratio against the band of normal variation">
                  <g transform={`translate(${PAD_R} 0)`}>
                    <rect x={s.band[0]} y={6} width={Math.max(1, s.band[1] - s.band[0])} height={14} fill="var(--fg)" fillOpacity={0.1} stroke="var(--line)" />
                    <line x1={s.one} x2={s.one} y1={3} y2={23} stroke="var(--muted)" strokeDasharray="2 2" />
                    <circle cx={s.ratio} cy={13} r={4.5} fill="var(--fg)" stroke="var(--bg)" strokeWidth={1.5} />
                    {s.ticks.map((t, i) => <text key={i} x={t.x} y={32} fontSize={9} fill="var(--muted)" textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}>×{t.r}</text>)}
                  </g>
                </svg>
              );
            })()}
            <div className="empty ts-caveat">The shaded span is the ratios whole days shuffled between the two sides produce; the dot is the measured ratio. {COMPARE_NOTE}</div>
          </div>}
          </ChartCard>

          <div className="empty ts-caveat">
            {agentSourceText()} {reading === "skills" ? "Mean, and the share that loaded at least one," : "Median"} per {grain} over {def.over}. A {grain} with fewer than five of them draws no point, and tapping it says how many there were.{reading === "skills" ? ` ${SKILLS_RULE_TEXT}` : ""}
          </div>
        </>}
        </>}
      </>}
    </ScopeCard>
  );
}
