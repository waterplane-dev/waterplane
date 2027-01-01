/** The Over time box and the clock face under it, hook-free: every value is a render value of TokenStatsBody. */
import { type ComponentProps, type ReactNode } from "react";
import { addLocalDays, fmtCount, fmtUsd, type TokenStatsDoc } from "@waterplane/shared";
import { ScopeCard } from "./TokenInsights.tsx";
import { PerRequestSection } from "./PerRequestSection.tsx";
import { type DayPoint, HOUR_MS, modelBands, Button, ChartCard } from "@waterplane/kit";
import { TREND_DAYS } from "./constants.ts";
import { ClockChart } from "./charts/Bars.tsx";
import { DayChart } from "./charts/DayChart.tsx";
import { AgentDayChart, agentSeries, MixChart, mixSeries } from "./charts/MixChart.tsx";
import { RunningCard } from "./charts/RunningChart.tsx";
import { busiestDayTitle, busiestHourTitle, launchesTitle, mostTitle, spanWords, sumOf, upWords, wholeDaysWords } from "./chartWords.ts";
import { groupHours, hoursInside, hourStep, stepStart, stepWords } from "./hourSteps.ts";
import { TableView } from "./TableView.tsx";

/**
 * The Over time box: the calendar chips, the week stepper, the day, hour and
 * subagent charts, the table twin of them, and the clock face under it. Hook-free
 * for the same reason as `TotalsCard`; `boxRef` is the body's one width probe and
 * goes onto the same element it always did.
 */
export function OverTimeCard({ doc, money, table, dayCharts, narrow, chips = null, lead = null, reqSpan = null, undatedNote = null, span, hoursWhole, rangeCaption, rangeWords, clock, hourNote, boxRef, width, dayView, setDayView, canModel, mixBy, setMixBy, dayArea, setDayShape, dayAreaOk, dailyFilled, daily, trend, mixFilled, mixRows, launchRows, edges, bands, days, agentDays, young = false, hourWords, hourRows, hourArea, setHourShape, hourlyFilled, hourly }: {
  doc: TokenStatsDoc;
  money: boolean;
  table: boolean;
  /** False under the five-hour span: a day chart of one or two days says nothing the hours do not. */
  dayCharts: boolean;
  /** Few enough days that a column would be absurdly wide — capped like the old week view. */
  narrow: boolean;
  /** A span control of the box's OWN, in its head — only the VS Code panel, which has no sheet-wide
   *  span filter; the phone's span is the sticky bar's. With `lead`, drawn first in the body. */
  chips?: ReactNode;
  lead?: ReactNode;
  /** The span's own day edges (inclusive keys) for the cost-per-request section, which then
   *  compares it with as many days before it. Absent = the drawn days, 7 against 7. */
  reqSpan?: { from: string; to: string } | null;
  /** Under all time: the records with no date, in the hero's total and in no day (`allTimeUndatedText`).
   *  Said above every day chart and the table, so the running line ending short is never unexplained. */
  undatedNote?: string | null;
  /** The instants the charts run over, and the last day a running week still has; null at all time. */
  span: { from: number; to: number; lastDay: number } | null;
  /** The hour record reaches the span's start, so a running total may be told to the hour. */
  hoursWhole: boolean;
  rangeCaption: ReactNode;
  rangeWords: string;
  /** The clock face's slots and what span they cover (the span when the hour record reaches it). */
  clock: { slots: TokenStatsDoc["hourOfDay"]; tag: string; note?: string };
  /** Why the hour chart covers less than the span, or null. */
  hourNote: string | null;
  boxRef: (el: HTMLDivElement | null) => void;
  width: number;
  dayView: "total" | "mix" | "share";
  setDayView: (v: "total" | "mix" | "share") => void;
  canModel: boolean;
  mixBy: "kind" | "model";
  setMixBy: (v: "kind" | "model") => void;
  dayArea: boolean;
  setDayShape: (v: "bars" | "area") => void;
  dayAreaOk: boolean;
  dailyFilled: DayPoint[] | null;
  daily: DayPoint[];
  trend: NonNullable<ComponentProps<typeof DayChart>["trend"]>;
  mixFilled: ComponentProps<typeof MixChart>["rows"] | null;
  mixRows: ComponentProps<typeof MixChart>["rows"];
  /** The same days never cut to a window's hours: launches are kept by the day only. */
  launchRows: ComponentProps<typeof MixChart>["rows"];
  /** A limit window opens and closes inside a day: those two are `cut` to its hours, or `whole` where the hour record
   *  does not reach it, and then every headline of days says so. Null: the span is made of whole days. */
  edges: "cut" | "whole" | null;
  bands: ReturnType<typeof modelBands>;
  days: TokenStatsDoc["days"];
  agentDays: number;
  /** The running week in its first two days (`youngWeek`): the day and clock charts fold away, with a sentence. */
  young?: boolean;
  hourWords: string;
  hourRows: TokenStatsDoc["hours"];
  hourArea: boolean;
  setHourShape: (v: "bars" | "area") => void;
  hourlyFilled: DayPoint[] | null;
  hourly: DayPoint[];
}) {
  const domain = span ? { from: new Date(span.from).setHours(0, 0, 0, 0), to: span.lastDay } : null;
  const sums = hoursWhole && hourly.length ? hourly : daily;
  const by = canModel ? mixBy : "kind";
  const parts = mixSeries(by, money, bands).map((k) => ({ name: k.name, v: mixRows.reduce((n, d) => n + (k.at?.(d) ?? 0), 0) }));
  const agents = agentSeries(bands, launchRows);
  const launches = agentDays > 0
    ? launchRows.map((d) => ({ t: d.t, v: agents.series.reduce((n, k) => n + (k.at?.(d) ?? 0), 0) })) : [];
  const unit = upWords(money);
  // Across the whole axis, quiet hours too: that is what a column's place is cut from.
  const firstHour = span && hoursWhole ? span.from : hourly[0]?.t ?? 0, lastHour = span && hoursWhole ? span.to : hourly[hourly.length - 1]?.t ?? 0;
  const step = width > 0 ? hourStep((lastHour - firstHour) / HOUR_MS, width) : 1;
  const stepped = groupHours(hourArea && hourlyFilled ? hourlyFilled : hourly, step);
  const daysWords = (rows: readonly { t: number }[]) => wholeDaysWords(rows[0]?.t ?? 0, rows[rows.length - 1]?.t ?? 0);
  const whole = edges === "whole", acrossDays = whole ? "Across: days, the first and last counted whole." : "Across: days.";
  const when = whole ? daysWords(daily) : spanWords(rangeWords, sums[0]?.t ?? null);
  const dayCard = (
        <ChartCard title={dayView === "total" ? busiestDayTitle(daily, money) ?? "Nothing in this span" : mostTitle(parts, money) ?? "Nothing in this span"}
          sub={`${acrossDays} Up: ${dayView === "share" ? `each day’s ${money ? "dollars" : "tokens"} as 100%, neither way is better` : unit}.`}>
          {/* Three questions of the same days, then what a stack is split by, then the form. The
              chips sit on the chart they change, never in the bar above, which scopes the WINDOW. A
              choice that does not apply is absent, never dimmed. */}
          <span className="ts-seg-chips">
            {([["total", "total"], ["mix", "mix"], ["share", "share"]] as const).map(([id, label]) => (
              <Button key={id} className={dayView === id ? "active" : undefined}
                onClick={() => setDayView(id)}>{label}</Button>
            ))}
            {dayView !== "total" && canModel && <>
              <span className="ts-seg-sep" aria-hidden="true" />
              <Button className={mixBy === "kind" ? "active" : undefined}
                onClick={() => setMixBy("kind")}
                title="what the traffic was made of — input, output, cache read, cache write">kind</Button>
              <Button className={mixBy === "model" ? "active" : undefined}
                onClick={() => setMixBy("model")}
                title="which model carried it — the one split a migration is visible in">model</Button>
            </>}
            <span className="ts-seg-sep" aria-hidden="true" />
            <Button className={!dayArea ? "active" : undefined}
              onClick={() => setDayShape("bars")}
              title="one mark per bucket — exact, and right while a column still has a width">bars</Button>
            {dayAreaOk && (
              <Button className={dayArea ? "active" : undefined}
                onClick={() => setDayShape("area")}
                title="the same numbers as a filled band — readable at a width where a column is a hairline">area</Button>
            )}
          </span>
          {width > 0 && (dayView === "total"
            ? <DayChart pts={dayArea && dailyFilled ? dailyFilled : daily} width={width}
                kind={dayArea ? "area" : "columns"} money={money} trend={trend} domain={domain}
                label={money ? "spend per day" : "tokens per day"}
                maxColW={narrow ? 30 : undefined} />
            : <MixChart rows={dayArea && mixFilled ? mixFilled : mixRows} width={width}
                normalize={dayView === "share"} shape={dayArea ? "area" : "bars"}
                by={by} money={money} bands={bands} domain={domain}
                maxColW={narrow ? 30 : undefined} />)}
        {/* An absence is said, never folded: a mean that is not drawn, a form that is not offered. */}
        {dayView === "total" && trend.length < 2 && (
          <div className="empty ts-caveat">No {TREND_DAYS}-day mean yet: {trend.length ? "it has one point so far, and a line needs two." : `the record in this span is shorter than ${TREND_DAYS} days.`}</div>)}
        {!dayArea && !dayAreaOk && (
          <div className="empty ts-caveat">
            Columns only: over a span this long, an area would slope across the days off.
          </div>
        )}
        <details className="hint-more ctx-method">
          <summary>how to read this chart</summary>
          <p>
          {dayView === "total" ? <>
            The dashed line is the <b>mean of {TREND_DAYS} calendar days</b>, quiet days counted as zero. It starts {TREND_DAYS} days
            into the record, because a shorter one would rise only because it was still filling.
          </> : dayView === "share" ? (by === "model" ? <>
            Every column is stretched to 100%, so this shows which model carried the work and not how much there was. A move
            from one model to another is one band crossing the other.
          </> : <>
            Every column is stretched to 100%, so this shows what the day was made of and not how much there was. More
            cache writes than usual means conversations were rebuilt more often, and that costs far more than its share of
            the tokens says.
          </>) : <>
            The same columns as <b>total</b>, in parts. A small part is drawn as small as it is; <b>share</b> shows the
            proportions.
          </>}
          {dayArea ? (dayView === "share"
            ? <> A day with nothing in it has no mix, so the bands stop there and are not joined across it.</>
            : <> Days without work are drawn at zero: every log on this desktop was read, so nothing in it means nothing ran.</>) : null}
          </p>
        </details>
        </ChartCard>
  );
  const fanCard = agentDays > 0 && (
        <ChartCard title={launchesTitle(launches, edges && launchRows.length > 1 ? daysWords(launchRows) : null)} sub="Across: days. Up: subagents started, by model, neither way is better.">
          {width > 0 && <AgentDayChart rows={launchRows} width={width} bands={bands} domain={domain} maxColW={narrow ? 30 : undefined} />}
          {agents.others.length > 1 && (
            <details className="hint-more ctx-method">
              <summary>the {agents.others.length} others</summary>
              <p>{agents.others.map((o) => `${o.name} ${o.v.toLocaleString("en-US")}`).join(" · ")}</p>
            </details>
          )}
          <details className="hint-more ctx-method">
            <summary>how these are counted</summary>
            <p>
              Starts, not tokens: their spend is already in every chart above. A subagent counts on the day it began, under
              the model it ran on. {fmtCount(doc.subagentLogs)} of their transcripts are on this desktop.
            </p>
          </details>
        </ChartCard>
  );
  const hourCard = (
        <ChartCard title={busiestHourTitle(stepped, money, Date.now(), step) ?? "No hours in this span"} sub={hourRows.length > 0 ? `Across: hours, ${hourWords}.${step > 1 ? ` ${stepWords(step, hourArea ? "point" : "column")}` : ""} Up: ${unit}.` : undefined}>
          {hourRows.length > 1 && (
            <span className="ts-seg-chips">
              <Button className={!hourArea ? "active" : undefined}
                onClick={() => setHourShape("bars")}>bars</Button>
              {!!hourlyFilled && (
                <Button className={hourArea ? "active" : undefined}
                  onClick={() => setHourShape("area")}>area</Button>
              )}
            </span>
          )}
        {hourRows.length > 0 ? <>
            {width > 0 && <DayChart pts={stepped} width={width}
              kind={hourArea ? "area" : "columns"} money={money}
              label={`${money ? "spend" : "tokens"} per ${step > 1 ? `${step} hours` : "hour"}`}
              more={(k) => hoursInside(stepped.find((q) => q.day === k)?.hours ?? [], step, money ? fmtUsd : fmtCount)}
              stepMs={step * HOUR_MS} maxColW={10}
              domain={span && hoursWhole ? { from: stepStart(span.from, step), to: stepStart(Math.max(span.from, Math.floor(span.to / HOUR_MS) * HOUR_MS), step) } : null} />}
          {/* A fact about what is NOT on the chart: how far back the hours reach. */}
          {hourNote && <div className="empty ts-caveat">{hourNote}</div>}
          <details className="hint-more ctx-method">
            <summary>how the hours are bucketed</summary>
            <p>
              In this desktop’s own time, one {hourArea ? "point" : "column"} {step > 1 ? `for ${step} hours, the narrowest step a finger can pick over this span` : "an hour"}. The days are made of the same hours, so the two always agree.
              {step > 1 && busiestHourTitle(hourly, money) ? ` ${busiestHourTitle(hourly, money)}.` : ""}
            </p>
          </details>
        </> : (
          <div className="empty">
            {(doc.hours?.length ?? 0) === 0
              ? "No hourly detail yet — the host records it from the next scan of the conversation logs onward."
              : hourNote ?? `Nothing in ${rangeWords} at hourly resolution.`}
          </div>
        )}
        </ChartCard>
  );
  const clockCard = width > 0 && <ClockChart slots={clock.slots} width={width} money={money} tag={clock.tag} note={clock.note} />;
  return (
    <>

      {/* ── OVER TIME: one box, its calendar window in its own head ──── */}
      <ScopeCard title="Over time" chips={chips} caption={rangeCaption}>
        {/* The box's one width probe: an empty line, so it measures the same content width
            every chart below draws into, whichever of them the span leaves on screen. */}
        <div className="ts-probe" ref={boxRef} />
        {lead}
        {undatedNote && <div className="empty ts-caveat">{undatedNote}</div>}
        {!table ? <>
        {!dayCharts && <div className="empty ts-caveat">A five-hour window is drawn by the hour only — a day chart of it would be one or two columns.</div>}
        {dayCharts && <>
        {sumOf(sums) > 0 && (
          <RunningCard key={`${span?.from ?? 0}`} pts={sums} hours={sums === hourly} money={money} when={when} own={whole || !!undatedNote}
            across={whole ? "days, the first and last counted whole" : rangeWords}
            from={(whole ? domain?.from : span?.from) ?? sums[0]?.t ?? 0} to={(whole && domain ? addLocalDays(domain.to, 1) : span?.to) ?? Date.now()} />
        )}

        {!young && dayCard}

        {/* ── what one request costs ──────────────────────────────────── */}
        {days.length > 0 && width > 0 && (
          <div data-ev="requests">
            <PerRequestSection doc={doc} from={reqSpan?.from ?? days[0]?.day ?? ""} to={reqSpan?.to ?? days[days.length - 1]?.day ?? ""} compare={!!reqSpan} table={false} />
          </div>
        )}

        {/* ── how often the work fans out ─────────────────────────────── */}
        {!young && fanCard}
        </>}

        {/* ── intraday ────────────────────────────────────────────────── */}
        {hourCard}

        {young && <>
          <div className="empty ts-caveat">This week is under two days old, so its charts by day and by clock time would draw the same few columns again. They open below, and stand here by themselves from the third day.</div>
          <details className="hint-more ts-fold ts-fold-charts">
            <summary>the charts by day and by clock time</summary>
            {dayCard}
            {fanCard}
            {clockCard}
          </details>
        </>}

        </> : <>
          <TableView doc={doc} days={days} part="days" />
          {days.length > 0 && (
            <PerRequestSection doc={doc} from={reqSpan?.from ?? days[0]?.day ?? ""} to={reqSpan?.to ?? days[days.length - 1]?.day ?? ""} compare={!!reqSpan} table />
          )}
        </>}
        {!(young && !table) && clockCard}
      </ScopeCard>

    </>
  );
}
