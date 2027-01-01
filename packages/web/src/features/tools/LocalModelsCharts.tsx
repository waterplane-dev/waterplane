/**
 * Which local models were loaded when, how fast they wrote and read, how busy they were and what memory they held, over
 * one stretch of time all the charts share (R-local-models-008; the numbers and words are `localModelsLogic.ts`).
 *
 * `read` is the caller's: the phone asks its desktop, VS Code's panel the desktop on the same machine
 * (`packages/vscode/webview/OverviewView.tsx`), so nothing here may import the phone's `api`.
 */
import { useRef, type ReactNode } from "react";
import type { MachineHistory, MachineModel } from "@waterplane/shared";
// By its package name, not `../../kit`: VS Code's build swaps that name for its own small set.
import {
  Button, ChartCard, FEW, HistoryNote, LaneChart, SpanBar, TIME_HINT, TimeChart, atText, fewWords, lengthText, measured, momentText, niceTop, stepPts, useHistory, useRemoteResource, useTimeView,
  type LaneChartProps, type Pt, type TimeChartProps, type TimeSeries, type TimeSpan, type TimeView,
} from "@waterplane/kit";
import { AGENT_SPANS, spanMs } from "../../agentCount";
import { Empty } from "../../Empty";
import * as L from "./localModelsLogic.ts";

type Read = (from: number, to: number, signal?: AbortSignal) => Promise<MachineHistory>;
const GB = 2 ** 30;

export interface SharedHistory {
  view: TimeView; history: ReturnType<typeof useHistory<MachineHistory>>;
  /** Another part of the screen has the bar of spans, says what could not be read, and has the way out of a zoom. */
  led: boolean;
}

/** `shared`: a screen that reads the same record already hands it over, and nothing is read twice. */
export function LocalModelsCharts({ read, shared }: { read: Read; shared?: SharedHistory }) {
  return shared ? <OverTime read={read} {...shared} /> : <OwnHistory read={read} />;
}
function OwnHistory({ read }: { read: Read }) {
  const view = useTimeView("24h");
  return <OverTime read={read} view={view} history={useHistory("machine", view, read)} led={false} />;
}

function OverTime({ read, view, history, led }: SharedHistory & { read: Read }) {
  const { res, doc, whole, older, coarse, doubt, again } = history;
  const slots = useRef<ReadonlyMap<string, number>>(new Map());
  // A desktop from before the record: whoever draws this screen says so.
  if (res.state === "error" && /^404\b|has no \/api\/host\/machine/.test(res.error ?? "")) return null;
  if (!doc || !whole) return led ? null : <Empty res={res} thing="the record of the local models" />;
  slots.current = L.colourSlots(slots.current, doc.models.map((m) => m.name));
  const cut = L.cutTo(doc, view.zoom ?? whole);
  return (
    <>
      {!led && <><SpanBar view={view} whole={whole} older={older} oldest={doc.oldest} busy={res.inflight} /><Empty res={res} empty={false} noun="record" /><HistoryNote doubt={doubt} again={again} /></>}
      {cut.models.length ? <Charts doc={cut} span={whole} view={view} slots={slots.current} led={led} coarse={coarse} live={view.end === null && res.state === "fresh"} />
        : coarse ? <Unread doubt={!!doubt} view={view} led={led} /> : <NoModel doc={cut} span={view.zoom ?? whole} view={view} read={read} led={led} />}
    </>
  );
}

const WayOut = ({ view }: { view: TimeView }) => <p><Button onClick={() => view.setZoom(null)}>show all of it</Button></p>;
/** The coarse steps hold nothing for a short stretch, which says nothing about the stretch. */
function Unread({ doubt, view, led }: { doubt: boolean; view: TimeView; led: boolean }) {
  return <ChartCard title={doubt ? "The local models in this stretch are not known here" : "Reading this stretch of the local models…"}>{!led && <WayOut view={view} />}</ChartCard>;
}

function Charts({ doc, span, view, slots, led, coarse, live }: { doc: MachineHistory; span: TimeSpan; view: TimeView; slots: ReadonlyMap<string, number>; led: boolean; coarse: boolean; live: boolean }) {
  const names = L.modelLabels(doc.models.map((m) => m.name)), label = (n: string | null) => names.get(n) ?? L.UNNAMED;
  const heads = L.headNames(doc.models.map((m) => m.name)), head = (n: string | null) => heads.get(n) ?? L.UNNAMED;
  // One order for every chart and legend: the coloured ones by their colour, the grey ones by name, the unnamed last.
  const rank = (m: MachineModel) => (m.name === null ? 99 : slots.get(m.name) ?? 50);
  const models = [...doc.models].sort((a, b) => rank(a) - rank(b) || label(a.name).localeCompare(label(b.name)));
  const when = (t: number) => atText(t, doc);
  const chart = { span, zoom: view.zoom, onZoom: view.setZoom, stepMs: doc.stepMs, hint: "" };
  const one = (m: MachineModel, pts: TimeSeries["pts"], rest?: string): TimeSeries => ({ key: m.name ?? "", label: label(m.name), color: L.colourOf(slots, m.name), pts, rest });
  const held = L.heldView({ ...doc, models });
  const gaps = L.unrecorded(doc);
  const lanes = models.filter((m) => m.spans.length > 0).sort((a, b) => L.loadedMs(b) - L.loadedMs(a));
  const busy = models.filter((m) => L.busyMs(m) > 0), busyPts = busy.map((m) => L.busyPts(doc, m)), busyTop = L.busyTop(busyPts);
  // How to use a chart, and the way out of a zoom, are said once: under the first of them.
  const first = led ? null : lanes.length ? "loaded" : models.some((m) => L.rateOf(m, "out") !== null) ? "out" : models.some((m) => L.rateOf(m, "in") !== null) ? "in" : busy.length ? "busy" : held.peak ? "held" : null;
  const out = first && first !== "loaded" && view.zoom ? <WayOut view={view} /> : null;
  const at = (k: string) => (first === k ? { ...chart, hint: undefined } : chart), rows = { span, zoom: view.zoom, onZoom: view.setZoom, live };
  return (
    <>
      {lanes.length > 0 && (
        <ChartCard title={L.loadedTitle(models, head)}
          sub={<>Across: time. Each row is a model, each bar a stretch it was loaded.
            {held.together.n > 1 && ` At most ${held.together.n} were loaded at once, first ${when(held.together.at)}.`}
            {gaps.length > 0 && " Where a row has no track, nothing was recorded."}</>}>
          <LaneChart {...rows} back={!led} gaps={gaps} label="when each local model was loaded"
            lanes={lanes.map((m) => ({ key: m.name ?? "", label: label(m.name), right: lengthText(L.loadedMs(m)), color: L.colourOf(slots, m.name), spans: m.spans }))} />
        </ChartCard>
      )}
      {busy.length === 0 && !coarse && <ChartCard title="No model answered anything in this time" sub="So there is no speed and no working time to show.">{!led && !first && view.zoom && <WayOut view={view} />}</ChartCard>}
      <Speed doc={doc} models={models} way="out" chart={at("out")} one={one} label={label} head={head} when={when} out={first === "out" && out} />
      <Speed doc={doc} models={models} way="in" chart={at("in")} one={one} label={label} head={head} when={when} out={first === "in" && out} />
      {busy.length > 0 && (L.filled(busyPts) < FEW ? <ChartCard title={L.busyTitle(models, head)} sub={L.fewBusyText(doc, busy, when, label)}>{first === "busy" && out}</ChartCard> : (
        <ChartCard title={L.busyTitle(models, head)}
          sub={<>Across: time. Up: share of the time a model was reading or writing; higher is busier. {L.askedText(models)} Below: how long {busy.length > 1 ? "each" : "it"} worked.{busyTop > 100 && ` ${L.OVER_100}`}</>}>
          <TimeChart {...at("busy")} mode="bars" h={130} stepMs={L.barMs(doc)} top={busyTop} label="how busy the local models were"
            series={busy.map((m, i) => one(m, busyPts[i]!, lengthText(L.busyMs(m))))} fmt={pct} />
        </ChartCard>
      ))}
      {held.peak && <Held doc={doc} models={models} held={held} chart={at("held")} one={one} head={head} label={label} when={when} out={first === "held" && out} />}
      {doc.cards.length > 0 && <Cards doc={doc} chart={chart} rows={rows} when={when} />}
    </>
  );
}

const pct = (v: number) => `${v > 0 && v < 1 ? "<1" : Math.round(v)}%`;
type Shared = Pick<TimeChartProps, "span" | "zoom" | "onZoom" | "stepMs" | "hint">;
type When = (t: number) => string;
type One = (m: MachineModel, pts: TimeSeries["pts"], rest?: string) => TimeSeries;

type Name = (n: string | null) => string;

/** `head` names a model in a headline, `label` in a legend. `out`: the way out of a zoom, where a sentence stands for the first chart. */
function Speed({ doc, models, way, chart, one, label, head, when, out }: { doc: MachineHistory; models: readonly MachineModel[]; way: L.Way; chart: Shared; one: One; label: Name; head: Name; when: When; out: ReactNode }) {
  const on = models.filter((m) => L.rateOf(m, way) !== null), pts = on.map((m) => L.ratePts(doc, m, way));
  if (!on.length) return null;
  const fmt = (v: number) => `${L.perSec(v)} /s`;
  const title = L.speedTitle(models, way, head);
  if (pts.reduce((n, p) => n + measured(p), 0) < FEW) return <ChartCard title={title} sub={fewWords(on.map((m, i) => ({ label: label(m.name), pts: pts[i]! })), fmt, when)}>{out}</ChartCard>;
  return (
    <ChartCard title={title} sub={`Across: time. Up: tokens ${way === "out" ? "written" : "read"} per second; higher is faster.${on.length > 1 ? " Below: each model's average." : " Below: its average."}`}>
      <TimeChart {...chart} fill={false} h={way === "out" ? 140 : 110} stepMs={L.barMs(doc)} top={niceTop(L.topOf(pts))} label={`how fast each local model ${way === "out" ? "wrote" : "read"}`}
        series={on.map((m, i) => one(m, pts[i]!, fmt(L.rateOf(m, way)!)))} fmt={fmt} />
    </ChartCard>
  );
}

function Held({ doc, models, held, chart, one, when, label, head, out }: { when: When; label: Name; head: Name; out: ReactNode; doc: MachineHistory; models: readonly MachineModel[]; held: L.HeldView; chart: Shared; one: One }) {
  const cards = doc.cards.reduce((x, c) => x + c.total, 0), whole = cards || doc.memTotal, peak = held.peak!.bytes;
  const top = peak <= whole ? whole : niceTop(peak / GB) * GB;
  const series = models.flatMap((m, k) => {
    const most = Math.max(0, ...held.perModel[k]!.map((v) => v ?? 0));
    return most > 0 ? [one(m, held.at.map((t, i) => [t, held.perModel[k]![i]!]), L.gb(most))] : [];
  });
  const title = L.heldTitle(held, whole, when, series.length === 1 ? head(series[0]!.key || null) : null), most = `${series.length > 1 ? " Below: the most each held." : " Below: the most it held."}`;
  if (L.filled(held.perModel.map((v) => v.map((x, i): Pt => [held.at[i]!, x]))) < FEW) return (
    <ChartCard title={title} sub={<>Too short a time to draw. {series.length > 1 && `At most: ${series.map((x) => `${label(x.key || null)} ${x.rest as string}`).join(", ")}. `}{L.onGpuText(models)}</>}>{out}</ChartCard>
  );
  return (
    <ChartCard title={title}
      sub={<>Across: time. Up: memory held, by model{peak <= whole && `; the top line is ${cards ? `all ${doc.cards.length > 1 ? `${doc.cards.length} cards` : "of the card"}` : "the whole machine"}`}; less leaves more room. {L.onGpuText(models)}{most}</>}>
      <TimeChart {...chart} mode="stack" h={130} top={top} label="memory the local models held" series={series} fmt={L.gb} />
    </ChartCard>
  );
}

/** A card's own small chart has its name and its highest over it: the picked value stands beside its moment instead of in a legend. */
const solo = (series: TimeSeries, fmt: (v: number) => string, ms: number): Pick<TimeChartProps, "series" | "legend" | "moment" | "fmt"> => (
  { series: [series], fmt, legend: false, moment: (t) => `${momentText(t, ms)}: ${L.valueAt(series.pts, t, fmt)}` });

/** Each card alone: the record does not say which model sat on which card, so no model is named or coloured here. */
function Cards({ doc, chart, rows, when }: { doc: MachineHistory; chart: Shared; rows: Pick<LaneChartProps, "span" | "zoom" | "onZoom">; when: When }) {
  const names = L.cardLabels(doc.cards.map((c) => c.name)), mem = L.cardMemTitle(doc, when), busy = L.cardBusyTitle(doc.cards);
  return (
    <>
      {mem && (
        <ChartCard title={mem} sub="Across: time. Up: memory in use on the card, by anything; the top line is its size. The record does not say which model was on which card. Reading graphics cards has so far been tested on sample data only.">
          {doc.cards.map((c, k) => c.total > 0 && (
            <div key={k}>
              <div className="tc-part"><b>{names[k]}</b><span>at most {L.gbOf(L.peakUsed(c), c.total)}</span></div>
              <TimeChart {...chart} h={84} top={c.total} label={`memory in use on ${names[k]}`}
                {...solo({ key: "used", label: names[k], color: "var(--fg)", pts: stepPts(doc, c.used) }, L.gb, doc.to - doc.from)} />
            </div>
          ))}
        </ChartCard>
      )}
      {busy && (
        <ChartCard title={busy} sub="Across: time. Each row is a card; the stronger the colour, the busier it was.">
          <LaneChart {...rows} back={false} gaps={L.unrecorded(doc, doc.cards[0]!.busy)} label="how busy each graphics card was" hint={TIME_HINT}
            lanes={doc.cards.map((c, k) => {
              const cells = L.busyCells(doc, c.busy);
              return { key: String(k), label: names[k]!, right: `${Math.round(L.meanOf(c.busy) ?? 0)}% on average`, color: "var(--fg)", spans: cells.map((x) => x.span), levels: cells.map((x) => ({ v: x.v / 100, text: `${pct(x.v)} busy` })) };
            })} />
        </ChartCard>
      )}
    </>
  );
}

/** No model in the stretch: said once, with the way to where there was one. */
function NoModel({ doc, span, view, read, led }: { doc: MachineHistory; span: TimeSpan; view: TimeView; read: Read; led: boolean }) {
  const zoomed = view.zoom !== null, before = doc.oldest !== null && doc.oldest < span.from;
  const last = useRemoteResource("machine:last-model", (signal) => { const now = Date.now(); return read(now - spanMs("90d"), now, signal).then(L.lastLoaded); }, { enabled: !zoomed && before, cache: false }).data;
  const key = last && AGENT_SPANS.find((s) => Date.now() - s.ms < last.until - 60_000)?.key;
  const none = L.noneWords(doc);
  return (
    <ChartCard title={none.title} sub={[none.sub, last && `The last one loaded was ${L.shortName(last.name)}, until ${momentText(last.until, Infinity)}.`].filter(Boolean).join(" ")}>
      {zoomed ? !led && <WayOut view={view} />
        : key && (key !== view.key || view.end !== null) && <p><Button onClick={() => view.setKey(key)}>show the last {AGENT_SPANS.find((s) => s.key === key)!.label}</Button></p>}
    </ChartCard>
  );
}
