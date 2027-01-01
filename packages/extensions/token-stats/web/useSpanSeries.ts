/**
 * What the span covers and the day and hour series cut to it: the range, its day rows, the daily
 * total, the 7-day trend, the mix rows and their model bands, the hours, and the
 * filled twins an area may be drawn over. Called where these memos always stood in `TokenStatsBody`
 * (hook ORDER is pinned in `tools/tokenstatspins.test.mjs`).
 */
import { useMemo } from "react";
import {
  type CostBreakdown, dayToMs, hourKeyMs, type TokenDay, type TokenStatsDoc, type TokenTotals, zeroCost, zeroTotals, chartDayText } from "@waterplane/shared";
import { type DayPoint, fillMix, fillSeries, HOUR_MS, hourPoints, modelBands, rollingMean } from "@waterplane/kit";
import { TREND_DAYS } from "./constants.ts";
import {
  calendarFrom, cutEdgeDays, hoursCover, isLiveSpan, spanDayCount, spanDays, spanHours, spanRange, spanUndatedText, trendWithoutUndated,
  type SpanSel,
} from "./span.ts";
import { type WindowCut } from "./usageCut.ts";

export function useSpanSeries({ doc, span, active, valueOf }: {
  doc: TokenStatsDoc | null;
  span: SpanSel;
  active: WindowCut | null;
  valueOf: (t: TokenTotals & { cost?: CostBreakdown }) => number;
}) {
  /**
   * What the span covers. A live span that cannot be cut (no reset instant, a rolled-over scrape,
   * an hour record too short) has no instants and falls to ALL TIME — the limit block above says
   * why in a sentence, and the bar lights the chip that is actually in force.
   */
  /** A calendar span whose sum of days could be missing undated records (`spanUndatedText`)
   *  falls to ALL TIME the same way, and this sentence says why. */
  const daysRefused = !isLiveSpan(span.id) && spanDayCount(span.id) != null && doc
    ? spanUndatedText(doc, calendarFrom(spanDayCount(span.id)!, Date.now()))
    : null;
  const effId = (isLiveSpan(span.id) && !active) || daysRefused ? "all" : span.id;
  const range = useMemo(() => spanRange({ id: effId, back: span.back }, active, Date.now()), [effId, span.back, active]);
  const hoursWhole = hoursCover(doc?.hoursFrom, range);
  /** The day rows the span touches. A limit window opens and closes inside a day, and where the hour record reaches it
   *  those two days are cut to its hours; `whole` are the same days uncut, for what is only counted by the day. */
  const { days, whole } = useMemo(() => {
    const whole = spanDays(doc?.days ?? [], range);
    return { whole, days: active && range && hoursWhole ? cutEdgeDays(whole, spanHours(doc?.hours ?? [], range, hourKeyMs), range) : whole };
  }, [doc, range, active, hoursWhole]);
  const calDays = spanDayCount(effId);

  const daily: DayPoint[] = useMemo(
    () => days.map((d) => ({ day: d.day, t: dayToMs(d.day), v: valueOf(d) })),
    [days, valueOf],
  );

  /**
   * The 7-day mean, computed over the WHOLE day series and clipped to the
   * window afterwards.
   *
   * Over the whole series because a mean of the seven days on screen is one
   * point in the middle of them, which restates the total rather than showing a
   * trend; clipped afterwards so the line entering from the left edge carries
   * the real average of the week before it.
   */
  const trend = useMemo(() => {
    const all = (doc?.days ?? []).map((d) => ({ day: d.day, t: dayToMs(d.day), v: valueOf(d) }));
    // A mean whose seven days an undated record could fall in is CUT, never drawn short.
    const mean = trendWithoutUndated(rollingMean(all, TREND_DAYS), doc);
    if (!daily.length) return [];
    const lo = daily[0]?.t ?? 0;
    const hi = daily[daily.length - 1]?.t ?? 0;
    return mean.filter((m) => m.t >= lo && m.t <= hi);
  }, [doc, valueOf, daily]);

  /**
   * The days of the visible window, as the mix chart wants them.
   *
   * The whole `TokenDay` rides along as `src` rather than only its flat totals:
   * the per-model split and the subagent launches are on it, and a row reduced
   * to `TokenTotals` is a row the by-model stack cannot be drawn from.
   */
  const rowOf = (d: TokenDay) => ({ t: dayToMs(d.day), day: d.day, totals: d as TokenTotals, src: d });
  const mixRows = useMemo(() => days.map(rowOf), [days]);
  const launchRows = whole.map(rowOf);
  /**
   * Which model wears which colour, over the WHOLE document and not the visible
   * window — see `modelBands`. Folded by alias, so a dated snapshot and its
   * alias are one band rather than two that look like a migration.
   */
  const bands = useMemo(() => modelBands(doc?.models ?? []), [doc]);
  /** Whether there is more than one model to stack at all. A stack of one band
   *  is the flat fill wearing a legend, so the chip is absent rather than
   *  dead. */
  const canModel = bands.bands.length + (bands.restSlot != null ? 1 : 0) > 1
    && days.some((d) => (d.byModel?.length ?? 0) > 0);
  /** Subagents started inside the visible window. Zero means the section is not
   *  rendered at all: a chart of no launches teaches a reader to scroll past
   *  this part of the screen, and the sentence it would carry is already in the
   *  subagent KPI tile above. */
  const agentDays = useMemo(
    () => whole.reduce((n, d) => n + (d.agents ?? []).reduce((m, a) => m + a.count, 0), 0),
    [whole],
  );

  /**
   * The hours inside the span, cut exactly. The host keeps a bounded window of hours
   * (`hoursFrom`), so a span reaching further back is drawn from where the record starts AND says
   * so (`hourNote`) — never a chart quietly narrower than its tag.
   */
  const hourRows = useMemo(() => spanHours(doc?.hours ?? [], range, hourKeyMs), [doc, range]);
  const hoursFromWords = doc?.hoursFrom != null
    ? chartDayText(doc.hoursFrom)
    : null;

  const hourly: DayPoint[] = useMemo(
    () => hourPoints(hourRows, (h) => valueOf(h), hourKeyMs),
    [hourRows, valueOf],
  );

  /**
   * The same three series with their quiet buckets drawn in as zeros — what an
   * area may be drawn over, and only that.
   *
   * `fillSeries`/`fillMix` return null when the window is too wide to fill, and
   * that null travels all the way to the chips: the *area* control is NOT
   * RENDERED rather than dimmed, and the sentence under the chart says why.
   * See `fillSeries` for why filling this particular series is honest and
   * filling the usage readings is not.
   */
  const dailyFilled = useMemo(() => fillSeries(daily), [daily]);
  const mixFilled = useMemo(
    () => fillMix(mixRows, (t, day) => ({
      t, day, totals: zeroTotals(),
      // A day nothing happened on: no model ran and no agent started. Both
      // stated as empty rather than left off, which is what makes a filled day
      // a measured zero instead of a hole the stack has to guess at.
      src: { day, ...zeroTotals(), cost: zeroCost(), byModel: [], agents: [] },
    })),
    [mixRows],
  );
  const hourlyFilled = useMemo(() => fillSeries(hourly, HOUR_MS), [hourly]);
  return {
    daysRefused, effId, range, days, calDays, daily, trend, mixRows, launchRows, bands, canModel, agentDays,
    hourRows, hoursWhole, hoursFromWords, hourly, dailyFilled, mixFilled, hourlyFilled,
  };
}
