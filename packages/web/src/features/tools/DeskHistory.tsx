/**
 * The desktop's history on *This desktop* (R-desktop-034): its own record of CPU, memory, disk, GPU and agents, read back
 * over one stretch of time that every chart here shares. A desktop too old to keep a record gets this phone's readings
 * in the same look, and one sentence that says so.
 */
import type { ReactNode } from "react";
import { AGENT_KEEP_DAYS, MACHINE_KEEP_DAYS, datePattern, dayTimeText, envName, type AgentCountHistory, type LocalRuntimeSample, type MachineHistory } from "@waterplane/shared";
import { AGENT_SAMPLE_MS, agentSeries, spanMs, useAgents } from "../../agentCount";
import { api } from "../../api";
import { usePref } from "../../sdk";
import { Empty } from "../../Empty";
import {
  Button, ChartCard, FEW, HistoryNote, SpanBar, TimeChart, atText, fewWords, lengthText, measured, pctTop, statsOf, stepPts, useHistory, useTimeView, type Pt, type TimeChartProps, type TimeSeries, type TimeSpan, type TimeView,
} from "../../kit";
import { SERIES_GAP_MS, cpuSeries, gpuSeries, memUsedSeries, useDiskMark } from "../../localRt";
import { SetNote } from "../../SettingsKit";
import {
  AGENTS_SUB, GB, agentsTitle, cardLabels, chartsOf, cardSizes, cardsBusyTitle, cardsMemoryTitle, clockSec, cpuTitle, diskTitle, diskUnit, emptyWords, gbWords, gpuTitle, hasAny, latestText,
  marksNear, meanOver, memoryTitle, pctText, peakTop, reached, readingPts, restText, shortRecord, waiting, within, type LiveLine, type MachineChart,
} from "./deskHistoryLogic";
import type { DesktopSubject } from "./logic";

type History<T extends { from: number; to: number; oldest: number | null }> = ReturnType<typeof useHistory<T>>;
export interface DeskHistoryData {
  view: TimeView;
  machine: History<MachineHistory>;
  agents: History<AgentCountHistory>;
  /** Why the desktop answered that it has no such record: an older version, or the record is switched off. Then the live readings are all there is. */
  none: "old" | "off" | null;
}

const refused = (h: { res: { state: string; error: string | null } }, code: number) => h.res.state === "error" && (h.res.error ?? "").startsWith(`${code} `);
const missing = (h: { res: { state: string; error: string | null } }) => refused(h, 404);

/** `on`: which of the two records the screen shows; the other is not read. */
export function useDeskHistory(on: { machine: boolean; agents: boolean }): DeskHistoryData {
  const view = useTimeView("24h");
  const machine = useHistory("machine", view, api.hostMachine, on.machine);
  const agents = useHistory("agentcount", view, api.hostAgentCount, on.agents);
  return { view, machine, agents, none: missing(machine) ? "old" : refused(machine, 503) ? "off" : null };
}

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"] as const;
/** By its place in the machine. A sixth is grey: a colour is never used twice. */
const colorAt = (i: number): string => COLORS[i] ?? "var(--muted)";
const H = 132;
const count = (v: number) => String(Math.round(v));
const LESS = "lower leaves more room.";

/** `on`: which subjects this screen shows. `samples`: this phone's own readings, drawn where there is no record. */
export function DeskHistory({ data, on, samples }: { data: DeskHistoryData; on: (k: DesktopSubject) => boolean; samples: readonly LocalRuntimeSample[] }) {
  const { view, machine, agents, none } = data;
  const marks = usePref("agentWarn");
  const machineOn = on("cpu") || on("memory") || on("disk"), agentsOn = on("agents");
  const m = machineOn && !none ? machine.doc : null, a = agentsOn && !missing(agents) ? agents.doc : null;
  const lead = m ? machine : a ? agents : null;
  // The two records began on different days, and each fills its own charts; the bar names the longer stretch.
  const spans = [m && machine.whole, a && agents.whole].filter((x): x is TimeSpan => !!x);
  const whole = spans.length ? { from: Math.min(...spans.map((s) => s.from)), to: Math.max(...spans.map((s) => s.to)) } : null;
  const apart = !view.zoom && !!m && !!whole && machine.whole!.from - whole.from > 0.05 * (whole.to - whole.from) && m.oldest;
  const moved = !!lead?.doc && !!lead.whole && waiting({ ...lead.whole, oldest: lead.doc.oldest }, { end: view.end, ms: spanMs(view.key) }, Date.now());
  const began = [m?.oldest, a?.oldest].filter((x): x is number => x != null);
  const doubt = [m && machine, a && agents].find((x) => x && x.doubt);
  const mShown = m && machine.whole && (view.zoom ?? machine.whole), aShown = a && agents.whole && (view.zoom ?? agents.whole);
  const charts = m && mShown && [m.cpu, m.used, m.diskFree, m.gpu].some((v) => hasAny(within(stepPts(m, v), mShown))) ? chartsOf(m, on) : [];
  const counted = !!a && !!aShown && hasAny(within(stepPts(a, a.total), aShown));
  // How to use a chart, and the way out of a zoom, are said once: under the first of them, or on the card that says there is none.
  const frame = (span: TimeSpan, first: boolean): Frame => ({ span, zoom: view.zoom, onZoom: view.setZoom, h: H, ...(first ? {} : { hint: "" }) });
  const out = view.zoom && <p><Button onClick={() => view.setZoom(null)}>show all of it</Button></p>;
  /** The charts end now, so their last reading is the one of now. */
  const upNow = (h: { res: { state: string } }) => view.end === null && !view.zoom && h.res.state === "fresh";
  const live = <LiveCharts on={on} samples={samples} />;
  return (
    <>
      {lead && <SpanBar view={view} whole={whole} busy={moved && lead.res.inflight} oldest={began.length ? Math.min(...began) : null}
        older={(!!m && machine.older) || (!!a && agents.older)} />}
      {machineOn && none && <><div className="set-group tc-note"><SetNote as="span">{NO_RECORD[none]} {on("cpu") || on("memory") ? `The charts show what this phone saw while it was open${on("disk") ? "; of the disk it keeps nothing" : ""}.` : "So there is no history of its disk to show."}</SetNote></div>{live}</>}
      {machineOn && !none && <div className="set-item"><Empty res={machine.res} empty={!m} thing="its record of itself" noun="record" /></div>}
      {machineOn && !none && !m && machine.res.state === "offline" && live}
      {a && (!machineOn || none) && <div className="set-item"><Empty res={agents.res} empty={false} noun="count" /></div>}
      {doubt && <HistoryNote doubt={doubt.doubt} again={doubt.again} />}
      {apart && <div className="set-group tc-note"><SetNote as="span">CPU, memory, disk and GPU are recorded since {dayTimeText(apart, datePattern())}; their charts start there.</SetNote></div>}
      {m && machine.whole && mShown && (charts.length ? <MachineCharts doc={m} charts={charts} frame={(k) => frame(machine.whole!, k === charts[0])} shown={mShown} live={upNow(machine)} out={out} />
        : <NoReading doc={m} on={on} shown={mShown} coarse={machine.coarse} doubt={!!machine.doubt}>{!counted && out}</NoReading>)}
      {agentsOn && (a && agents.whole && aShown ? !counted && agents.coarse ? !m && <ChartCard title={agents.doubt ? "The agents in this stretch are not known here" : "Reading this stretch…"}>{out}</ChartCard> : <AgentsChart doc={a} frame={frame(agents.whole, !charts.length)} shown={aShown} live={upNow(agents)} out={!charts.length && (counted || !m) ? out : null} /> : agents.res.state !== "loading" && <LiveAgents older={missing(agents)} said={machineOn && !!none} />)}
      {lead?.doc && <div className="set-group tc-note"><SetNote more={<>
        {m && <p>Every minute the desktop writes down its own readings, whether or not a phone is looking, and keeps them {MACHINE_KEEP_DAYS} days. A point is the average for CPU, GPU and memory, the most for swap, and the least for free disk space. On a Mac, free leaves out what the system could clear by itself.</p>}
        {a && <p>The agents are written down on every change and kept {AGENT_KEEP_DAYS} days; a point is the most there were in it. A session that waits has ended its own turn and runs no model: it is not in the total, its subagents are. {marksText(marks)}</p>}
      </>}>Each point is {lengthText(lead.doc.stepMs)}. A break in a line is time the desktop was not running.</SetNote></div>}
    </>
  );
}

type Frame = Pick<TimeChartProps, "span" | "zoom" | "onZoom" | "h" | "hint">;

/** Nothing to draw: the desktop was off, it has no such reading, or the stretch has not been read finely enough to tell. */
function NoReading({ doc, on, shown, coarse, doubt, children }: { doc: MachineHistory; on: (k: DesktopSubject) => boolean; shown: TimeSpan; coarse: boolean; doubt: boolean; children: ReactNode }) {
  const what = on("cpu") && on("memory") ? "the desktop" : on("cpu") ? "the CPU" : on("memory") ? "the memory" : "the disk";
  if (coarse) return <ChartCard title={doubt ? `What ${what} did in this stretch is not known here` : "Reading this stretch…"}>{children}</ChartCard>;
  const other = [doc.cpu, doc.used, doc.diskFree].some((v) => hasAny(within(stepPts(doc, v), shown)));
  return <ChartCard title={`No reading of ${what} here`} sub={other ? "The desktop recorded other readings in this time, but not this one." : emptyWords(doc.oldest, shown)}>{children}</ChartCard>;
}

/** `out`: the way out of a zoom, for a first chart that is a sentence and so has none of its own. */
function MachineCharts({ doc, charts, frame, shown, live, out }: { doc: MachineHistory; charts: readonly MachineChart[]; frame: (k: MachineChart) => Frame; shown: TimeSpan; live: boolean; out: ReactNode }) {
  const mark = useDiskMark();
  const p = (v: readonly (number | null)[], scale?: number) => stepPts(doc, v, scale), cut = (pts: readonly Pt[]) => within(pts, shown);
  const cpu = p(doc.cpu), cpuMax = p(doc.cpuMax), gpu = p(doc.gpu), gpuMax = p(doc.gpuMax), used = p(doc.used, 1 / GB), swap = p(doc.swap, 1 / GB);
  const unit = diskUnit(statsOf(p(doc.diskFree))?.max ?? 0), free = p(doc.diskFree, 1 / unit.bytes);
  const names = cardLabels(doc.cards.map((c) => c.name));
  const cards = doc.cards.map((c, i) => ({ key: String(i), label: names[i]!, color: colorAt(i), busy: p(c.busy), used: p(c.used, 1 / GB) }));
  // An older desktop sends none of these three, and its headlines then say less.
  const usedMax = doc.usedMax ? p(doc.usedMax, 1 / GB) : null, full = doc.cpuFullMs ? cut(p(doc.cpuFullMs)) : null, weights = doc.measuredMs ? cut(p(doc.measuredMs)) : null;
  const has = (k: MachineChart) => charts.includes(k);
  const early = shortRecord(cpu, doc.stepMs, doc.oldest, shown);
  /** Under two minutes a step, the average and the highest are one reading. */
  const both = doc.stepMs >= 2 * 60_000;
  const avg = (v: readonly Pt[], fmt: (v: number) => string) => { const x = meanOver(cut(v), weights); return x == null ? "no reading" : fmt(x); };
  const most = (v: readonly Pt[], fmt: (v: number) => string) => { const x = statsOf(cut(v)); return x ? fmt(x.max) : "no reading"; };
  const latest = (v: readonly Pt[], fmt: (v: number) => string) => latestText(cut(v), live, fmt);
  // With nothing picked the legend says what its words mean: the mean of what is shown, the highest of it, the reading of now.
  const share = (mean: Pt[], max: Pt[], word: string): Line[] => (both
    ? [{ key: "mean", label: "average", color: COLORS[0], pts: mean, rest: avg(mean, pctText) }, { key: "max", label: word, color: COLORS[0], pts: max, quiet: true, rest: most(max, pctText) }]
    : [{ key: "mean", label: "busy", color: COLORS[0], pts: mean, rest: latest(mean, pctText) }]);
  const card = (k: MachineChart, title: string, sub: string, x: Pick<TimeChartProps, "label" | "top" | "fmt" | "refs"> & { series: Line[] }) => (
    <DrawnCard title={title} sub={sub} shown={shown} out={k === charts[0] && out} chart={{ ...frame(k), stepMs: doc.stepMs, ...x }} />
  );
  const memTop = doc.memTotal / GB, swapMax = statsOf(swap)?.max ?? 0, diskMax = statsOf(cut(free))?.max ?? 0, markAt = (mark * GB) / unit.bytes;
  return (
    <>
      {early && <div className="set-group tc-note"><SetNote as="span">{early}.</SetNote></div>}
      {has("cpu") && card("cpu", cpuTitle(cut(cpu), cut(cpuMax), full, weights, shown), `Across: time. Up: CPU busy; ${LESS}`,
        { label: "CPU busy over time", top: 100, fmt: pctText, series: share(cpu, cpuMax, "busiest minute") })}
      {has("memory") && card("memory", memoryTitle(cut(used), usedMax && cut(usedMax), doc.stepMs, shown), `Across: time. Up: GB in use, of ${gbWords(memTop)}; ${LESS}`, {
        label: "memory in use over time", top: swapMax > memTop ? peakTop([swap]) : memTop, fmt: gbWords, series: [
          { key: "used", label: both ? "in use, average" : "in use", color: COLORS[0], pts: used, rest: both ? avg(used, gbWords) : latest(used, gbWords) },
          ...(both && usedMax ? [{ key: "max", label: "highest reading", color: COLORS[0], pts: usedMax, quiet: true, rest: most(usedMax, gbWords) }] : []),
          ...(swapMax > 0 ? [{ key: "swap", label: "swap, moved out to the disk", color: COLORS[1], pts: swap, rest: latest(swap, gbWords) }] : []),
        ],
      })}
      {has("disk") && card("disk", diskTitle(cut(free), unit.text, shown, GB / unit.bytes), `Across: time. Up: free on the home disk, of ${unit.text(doc.diskTotal / unit.bytes)}; lower is worse.`, {
        label: "free disk space over time", top: peakTop([cut(free)]), fmt: unit.text, refs: marksNear([markAt], diskMax).filter((v) => v > diskMax * 0.05).map((v) => ({ v, label: `your limit, ${unit.text(v)}` })),
        series: [{ key: "free", label: "free", color: COLORS[0], pts: free, rest: latest(free, unit.text) }],
      })}
      {has("gpu") && card("gpu", gpuTitle(cut(gpu), cut(gpuMax), weights, shown), `Across: time. Up: GPU busy; ${LESS}`,
        { label: "GPU busy over time", top: pctTop(statsOf(cut(both ? gpuMax : gpu))?.max ?? 0), fmt: pctText, series: share(gpu, gpuMax, "highest reading") })}
      {has("cards") && card("cards", cardsBusyTitle(cards.map((x) => ({ label: x.label, pts: cut(x.busy) })), weights), `Across: time. Up: each card busy; ${LESS}${cards.length > 1 ? " Below: each one's average." : ""}`,
        { label: "graphics cards busy over time", top: 100, fmt: pctText, series: cards.map((x) => ({ key: x.key, label: x.label, color: x.color, pts: x.busy, rest: avg(x.busy, pctText) })) })}
      {has("cardMemory") && card("cardMemory", cardsMemoryTitle(cards.map((x) => ({ label: x.label, pts: cut(x.used) })), shown),
        `Across: time. Up: GB in use on the graphics card${cards.length > 1 ? "s" : ""}, ${cardSizes(names, doc.cards.map((x) => x.total / GB))}; ${LESS}`,
        { label: "graphics card memory over time", top: Math.max(...doc.cards.map((x) => x.total / GB)), fmt: gbWords, series: cards.map((x) => ({ key: x.key, label: x.label, color: x.color, pts: x.used, rest: latest(x.used, gbWords) })) })}
    </>
  );
}

type Line = TimeSeries & { label: string };
/** A chart with its words; with next to nothing in it, the figures as a sentence instead of an empty frame. */
function DrawnCard({ title, sub, shown, out, chart }: { title: string; sub: string; shown: TimeSpan; out: ReactNode; chart: Omit<TimeChartProps, "series"> & { series: Line[] } }) {
  const has = chart.series.map((x) => ({ label: x.label, pts: within(x.pts, shown) }));
  return Math.max(...has.map((x) => measured(x.pts))) < FEW
    ? <ChartCard title={title} sub={fewWords(has, chart.fmt, (t) => atText(t, shown))}>{out}</ChartCard>
    : <ChartCard title={title} sub={sub}><TimeChart {...chart} /></ChartCard>;
}

const agentLines = (total: Pt[], subs: Pt[], waits: Pt[]): Line[] => [
  { key: "agents", label: "all at work", color: COLORS[0], pts: total },
  { key: "subagents", label: "subagents among them", color: COLORS[1], pts: subs },
  { key: "waiting", label: "waiting on their subagents, not in the total", color: COLORS[2], pts: waits },
];
/** Both marks in words: a mark far above the line is not drawn, and is still the person's. */
const marksText = ({ warn, alarm }: { warn: number; alarm: number }) =>
  [warn > 0 && `Your warning is ${warn}`, alarm > 0 && `your limit is ${alarm}`].filter(Boolean).join(", ").replace(/^y/, "Y") + (warn || alarm ? " (Settings › Look and feel); each is drawn once the count comes near it." : "");
function useAgentMarks(peak: number) {
  const { warn, alarm } = usePref("agentWarn");
  return [
    ...marksNear([warn], peak).map((v) => ({ v, label: `your warning, ${v}`, color: "var(--warn)" })),
    ...marksNear([alarm], peak).map((v) => ({ v, label: `your limit, ${v}`, color: "var(--dead)" })),
  ];
}

function AgentsChart({ doc, frame, shown, live, out }: { doc: AgentCountHistory; frame: Frame; shown: TimeSpan; live: boolean; out: ReactNode }) {
  const lines = agentLines(stepPts(doc, doc.total), stepPts(doc, doc.subagents), stepPts(doc, doc.waiting));
  const seen = lines.map((l) => within(l.pts, shown)), total = seen[0]!;
  const refs = useAgentMarks(statsOf(total)?.max ?? 0);
  if (!hasAny(total)) return <ChartCard title="No count of the agents here" sub={emptyWords(doc.oldest, shown)}>{out}</ChartCard>;
  return (
    <DrawnCard title={agentsTitle(total, shown)} sub={AGENTS_SUB} shown={shown} out={out} chart={{ ...frame, stepMs: doc.stepMs, label: "agents at once over time", top: peakTop(seen, true), fmt: count, refs,
      series: lines.map((l, i) => ({ ...l, rest: latestText(seen[i]!, live, count) })) }} />
  );
}

// ── no record: what this phone saw itself ─────────────────────────────────

const NO_RECORD = {
  old: "This desktop keeps no record yet: it needs an update.",
  off: `This desktop's record of itself is off (${envName("MACHINE_LOG")}=0), or the desktop has only just started.`,
} as const;

/**
 * A chart of this phone's own readings, a few minutes long: memory only, so a reload starts it again. `rows`: the latest
 * figures stand on rows above, so the legend gives only how far each moved.
 */
export function LiveChart({ ats, gapMs = SERIES_GAP_MS, lines, what, title, sub, top, whole, fmt, refs, rows = false }: {
  ats: readonly number[]; gapMs?: number; lines: readonly LiveLine[]; what: string; title?: string; sub: string; top?: number; whole?: boolean; fmt: (v: number) => string; refs?: TimeChartProps["refs"]; rows?: boolean;
}) {
  const from = ats[0], to = ats.at(-1);
  const series = lines.map((l, i) => ({ key: l.key, label: l.label, color: colorAt(i), pts: readingPts(ats, gapMs, l.series, l.scale) })).filter((x) => hasAny(x.pts));
  if (from == null || to == null || to <= from || !series.length) return null;
  const span = { from, to }, brief = to - from < 180_000, main = [...series].sort((a, b) => (statsOf(b.pts)?.max ?? 0) - (statsOf(a.pts)?.max ?? 0))[0]!;
  return (
    <ChartCard title={title ?? reached(what, main.pts, fmt, span)} sub={sub}>
      <TimeChart span={span} stepMs={gapMs / 3} h={H} fill={series.length === 1} label={`${what} over the last ${lengthText(to - from)}`} top={top ?? peakTop(series.map((x) => x.pts), whole)} fmt={fmt} refs={refs}
        moment={brief ? clockSec : undefined} hint={`${brief ? `${clockSec(from)} to ${clockSec(to)}; ` : ""}pick a moment for its value`} series={series.map((x) => ({ ...x, rest: restText(x.pts, fmt, rows) }))} />
    </ChartCard>
  );
}
const WAIT = "Nothing to draw yet. A reading arrives every few seconds while this screen or the strip is open; a reload starts again.";
export const liveWait = (ats: readonly number[]) => (ats.length > 1 ? null : <div className="set-group tc-note"><SetNote as="span">{WAIT}</SetNote></div>);

function LiveCharts({ on, samples }: { on: (k: DesktopSubject) => boolean; samples: readonly LocalRuntimeSample[] }) {
  const ats = samples.map((s) => s.at), memTotal = (samples.at(-1)?.memTotal ?? 0) / GB;
  return (
    <>
      {(on("cpu") || on("memory")) && liveWait(ats)}
      {on("cpu") && <LiveChart ats={ats} what="The CPU" lines={[{ key: "cpu", label: "busy", series: cpuSeries(samples) }]} top={100} fmt={pctText} sub={`Across: time. Up: CPU busy; ${LESS}`} />}
      {on("memory") && memTotal > 0 && <LiveChart ats={ats} what="Memory in use" lines={[{ key: "mem", label: "in use", series: memUsedSeries(samples), scale: 1 / GB }]} top={memTotal} fmt={gbWords}
        sub={`Across: time. Up: GB in use, of ${gbWords(memTotal)}; ${LESS}`} />}
      {on("cpu") && <LiveChart ats={ats} what="The GPU" lines={[{ key: "gpu", label: "busy", series: gpuSeries(samples) }]} top={100} fmt={pctText} sub={`Across: time. Up: GPU busy; ${LESS}`} />}
    </>
  );
}

/** `said`: the sentence that this desktop keeps no record already stands above. */
function LiveAgents({ older, said }: { older: boolean; said: boolean }) {
  const samples = useAgents((s) => s.samples);
  const ats = samples.map((s) => s.at), total = agentSeries(samples), span = { from: ats[0] ?? 0, to: ats.at(-1) ?? 0 };
  const peak = Math.max(0, ...total.map((v) => v ?? 0)), refs = useAgentMarks(peak);
  return (
    <>
      {!(older && said && samples.length > 1) && <div className="set-group tc-note"><SetNote as="span">{said ? "The agents' chart" : older
        ? "This desktop keeps no record of its agents yet: it needs an update. The chart shows what this phone saw while it was open."
        : "The desktop's record of its agents could not be read. The chart shows what this phone saw while it was open."}
        {samples.length < 2 && `${said ? "" : " It"} starts with the next reading, every 10 seconds.`}</SetNote></div>}
      <LiveChart ats={ats} gapMs={AGENT_SAMPLE_MS * 3} what="Agents at work" whole fmt={count} refs={refs} sub={AGENTS_SUB} title={agentsTitle(readingPts(ats, AGENT_SAMPLE_MS * 3, total), span)}
        lines={agentLines([], [], []).map((l, i) => ({ key: l.key, label: l.label, series: i ? agentSeries(samples, (s) => (i === 1 ? s.subagents : s.waiting)) : total }))} />
    </>
  );
}
