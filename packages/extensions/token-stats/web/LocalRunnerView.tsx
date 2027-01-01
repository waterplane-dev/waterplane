/**
 * The "Local runner" tab: what ollama itself did, per model — compute time,
 * tokens, memory (`GET /api/localusage`, words in `localRunner.ts`).
 *
 * A third document, never summed with the token ledgers beside it: those count
 * what a CLIENT sent; this counts what the RUNNER did, whichever client asked.
 * Charts first (`runnerCharts.ts`: per day, by model; the desktop's own screen has the minutes), then every
 * figure per model and per day, folded: each total with its split, an absent family as a sentence.
 */
import { dateTimeText } from "@waterplane/sdk";
import { type ReactNode, useState } from "react";
import { fmtCount, type LocalUsageAvailable, type LocalUsageDoc, localUsageNotes, chartDayText } from "@waterplane/shared";
import { Button, ChartCard, Empty, type RemoteResource, SLOT, useBoxWidth } from "@waterplane/kit";
import { NumRow } from "./LedgerParts.tsx";
import { RUNNER_SPANS, runnerDayRows, runnerViews, spanFromDay, type RunnerModelView, type RunnerSpan } from "./localRunner.ts";
import {
  dayTotals, fewText, minutesShort, minutesText, modelSlots, OTHER, runnerDays, speedNote, speedRows, speedText, speedTitle, TOKEN_SERIES, tokensTitle, workSeries, workTitle,
} from "./runnerCharts.ts";
import { StackChart } from "./charts/StackChart.tsx";

const fmtTime = (ms: number) => dateTimeText(ms);
const fmtDay = (d: string) => chartDayText(new Date(`${d}T00:00:00`).getTime());

/** A total and the parts it is made of, as one table row (`LedgerParts.tsx`). */
function Split({ total, split }: { total: string; split: string[] }) {
  return <NumRow label={total} value="" subs={split} />;
}

function ModelCard({ v, why }: { v: RunnerModelView; why: string }) {
  return (
    <details className="hint-more ts-fold">
      <summary>{[v.title, v.busy ? `busy ${v.busy.total}` : null, v.requests?.total].filter(Boolean).join(" · ")}</summary>
      {v.unidentified && <div className="empty ts-caveat">{why}</div>}
      <div className="empty ts-foot">Working time, by the runner’s own clock</div>
      {v.busy ? <Split total={`busy ${v.busy.total}`} split={v.busy.split} /> : null}
      {v.loads && <div className="empty">{v.loads}</div>}
      {v.answer && <div className="empty">{v.answer}</div>}
      {v.untimed && <div className="empty">{v.untimed}</div>}
      {v.requests && <Split total={v.requests.total} split={v.requests.split} />}
      {v.tokens && (
        <>
          <div className="empty ts-foot">Tokens, by the runner’s own count</div>
          <Split total={v.tokens.total} split={v.tokens.split} />
          {v.rates.length > 0 && <div className="empty">Throughput, measured sums: {v.rates.join(" · ")}.</div>}
        </>
      )}
      {v.memory.length > 0 && (
        <>
          <div className="empty ts-foot">Memory, as the runner reported it</div>
          {v.memory.map((l) => <div key={l} className="empty">{l}</div>)}
          {v.machine.map((l) => <div key={l} className="empty">{l}</div>)}
        </>
      )}
      {v.absent.map((a) => <div key={a} className="empty ts-caveat">{a}</div>)}
    </details>
  );
}

const colourOf = (slot: number) => SLOT[slot] ?? "var(--muted)";

/** `below`: the minute charts stand above and have the one headline about speed, so this one folds. */
function RunnerCharts({ doc, from, below }: { doc: LocalUsageAvailable; from: string | undefined; below: boolean }) {
  const [width, boxRef] = useBoxWidth();
  const now = Date.now();
  const rows = runnerDays(doc.days, from, now);
  const work = workSeries(doc.days);
  const worked = dayTotals(rows, work), tokens = dayTotals(rows, TOKEN_SERIES), speeds = speedRows(doc.days, from);
  const young = runnerDays(doc.days, undefined, now).length < 2;
  const maxColW = rows.length <= 14 ? 30 : undefined;
  const slots = modelSlots(doc.days), note = speedNote(speeds);
  const speed = (title: string | null) => (
    <ChartCard title={title} sub={`One bar per model: tokens written a second while it was writing, over the whole span. Longer is faster.${title && note ? ` ${note}` : ""}`}>
      <div className="ts-bars">
        {speeds.map((r) => (
          <div key={r.key}>
            <div className="ts-barhead">
              <span className="ts-barlabel">{r.name}</span>
              <span className="ts-barval">{speedText(r.write)}{r.read != null && <em>reads {speedText(r.read)}</em>}{fewText(r) && <em>{fewText(r)}</em>}</span>
            </div>
            <div className="ts-bartrack"><span className="ts-barfill" style={{ width: `${Math.max(1, r.frac * 100)}%`, background: colourOf(slots.get(r.key) ?? OTHER) }} /></div>
          </div>
        ))}
      </div>
    </ChartCard>
  );
  return (
    <>
      <div className="ts-probe" ref={boxRef} />
      {rows.length < 2 && <div className="empty ts-caveat">{young ? "The record began today, so there is one day so far: the charts by day start tomorrow." : "One day is one column, so the charts by day start at a longer span."}</div>}
      {rows.length > 1 && width > 0 && worked.some((p) => p.v > 0) && (
        <ChartCard title={workTitle(worked, now)} sub="Across: days. Up: how long local models worked that day, reading and writing, by model. Neither way is better.">
          <StackChart rows={rows} series={work} colorOf={colourOf} width={width} fmt={minutesShort} maxColW={maxColW}
            rest={(v) => minutesText(v)} total={minutesText} label="working time per day, by model" />
        </ChartCard>
      )}
      {rows.length > 1 && width > 0 && tokens.some((p) => p.v > 0) && (
        <ChartCard title={tokensTitle(tokens, now)} sub="Across: days. Up: tokens read and written that day. Neither way is better.">
          <StackChart rows={rows} series={TOKEN_SERIES} colorOf={colourOf} width={width} fmt={fmtCount} maxColW={maxColW}
            total={(v) => `${fmtCount(v)} tokens`} label="tokens per day, read and written" />
        </ChartCard>
      )}
      {speeds.length > 0 && (below
        ? <details className="hint-more ts-fold ts-fold-charts"><summary>how fast each model wrote, over these days</summary>{speed(null)}</details>
        : speed(speedTitle(speeds) ?? "How fast each model writes"))}
    </>
  );
}

/** `minutes`: charts of the desktop's own record, drawn first where the page has no other place for them (VS Code). Two records, so each has a heading. */
export function LocalRunnerView({ res, minutes = null }: { res: RemoteResource<LocalUsageDoc>; minutes?: ReactNode }) {
  const [span, setSpan] = useState<RunnerSpan>("7");
  const doc = res.data;
  const from = spanFromDay(span, Date.now());
  const ok = doc && doc.available === true ? doc : null;
  const views = ok ? runnerViews(ok.days, from) : [];
  const dayRows = ok ? runnerDayRows(ok.days, from) : [];
  return (<>
    {minutes && <><h3 className="ts-part">Minute by minute, from the desktop’s own record</h3>{minutes}<h3 className="ts-part">Day by day, from the runner’s log</h3></>}
    <div className="list ts-list">
      <Empty res={res} empty={!doc} thing="the local runner's ledger" noun="read">
        {null}
      </Empty>
      {doc && doc.available === false && <div className="empty ts-caveat">{doc.reason}</div>}
      {ok && (
        <>
          <div className="empty ts-caveat">
            What {ok.runner} itself did, whichever program asked, since {fmtTime(ok.since)}. Never added to the other tabs: those count what a client sent.
            {ok.loaded.length > 0 ? ` Loaded now: ${ok.loaded.join(", ")}.` : ""}
          </div>
          {localUsageNotes(ok, fmtTime).map((n) => <div key={n} className="empty ts-caveat">{n}</div>)}
          <div className="ts-filter" role="group" aria-label="span">
            <span className="ctx-stackpick-lab">over</span>
            {RUNNER_SPANS.map((s) => (
              <Button key={s.id} className={span === s.id ? "active" : undefined} onClick={() => setSpan(s.id)}>{s.label}</Button>
            ))}
          </div>
          {views.length === 0 && ok.days.length > 0 && <div className="empty ts-caveat">Nothing recorded in this span. A wider one has days.</div>}
          <RunnerCharts doc={ok} from={from} below={!!minutes} />
          {views.length > 0 && <ChartCard title="Every figure, by model" sub="Pick a model for its times, tokens and memory over the whole span.">
          {views.map((v) => <ModelCard key={v.key} v={v} why={ok.unattributedWhy} />)}
          </ChartCard>}
          {dayRows.length > 0 && (
            <details className="hint-more ts-fold ts-fold-days">
              <summary>every day and model, newest first</summary>
              {dayRows.map((r) => (
                <NumRow key={r.key} label={fmtDay(r.day)} value="" subs={[r.model, r.text]} />
              ))}
            </details>
          )}
        </>
      )}
    </div>
  </>);
}
