/**
 * The words every section repeats in its own head (the span, its day edges, the hour note), the clock
 * face and the costliest conversations for the span. Called where these stood in `TokenStatsBody`
 * (its one memo, the clock slots, keeps its place in the hook order pinned in
 * `tools/tokenstatspins.test.mjs`).
 */
import { useMemo } from "react";
import { type CostWindowDoc, dayToMs, type TokenConvo, type TokenDay, type TokenStatsDoc, chartDayText } from "@waterplane/shared";
import { clockOf, type spanHours } from "./span.ts";
import { foldStateText, type scopeSpan } from "./weekBands.ts";
import { type WindowCut } from "./usageCut.ts";

/** The costliest-conversations list for the span, with the tag and note that say what it counts. */
export interface SpanTop {
  rows: TokenConvo[];
  total: number;
  tag: string;
  note?: string;
  /** `total` is the whole record's money and not the span's. */
  everything?: boolean;
}

export function useSpanWords({ doc, active, calDays, days, range, hoursWhole, hoursFromWords, hourRows, ss, scopeDoc, scopeRes }: {
  doc: TokenStatsDoc | null;
  active: WindowCut | null;
  calDays: number | null;
  days: TokenDay[];
  range: { from: number; to: number } | null;
  hoursWhole: boolean;
  hoursFromWords: string | null;
  hourRows: ReturnType<typeof spanHours>;
  ss: ReturnType<typeof scopeSpan>;
  scopeDoc: CostWindowDoc | null;
  scopeRes: Parameters<typeof foldStateText>[0];
}) {
  /**
   * The words every section repeats in its own head, so a chart scrolled to in
   * the middle of a box still says what span it is drawing. One derivation per
   * box, shared by its caption and its sections.
   */
  const fmtDay = (d?: string) => d ? chartDayText(dayToMs(d)) : "";
  const scopeWords = active ? active.long : calDays != null ? `the last ${calDays} days` : "all time";
  const rangeWords = scopeWords;
  const dayEdges = days.length ? `${fmtDay(days[0]?.day)} – ${fmtDay(days[days.length - 1]?.day)}` : "";
  const oneDay = days.length === 1;
  const rangeCaption = !days.length
    ? "No days in this span."
    : active
      ? `Days touching ${active.long}, ${oneDay ? fmtDay(days[0]?.day) : dayEdges}. ${hoursWhole ? (oneDay ? "It is cut to the window’s hours." : "The first and last are cut to its hours.") : "The day charts count the first and last whole: there is no hour record that far back."}`
      : calDays != null
        ? `The last ${calDays} calendar days, ${range ? chartDayText(range.from) : ""} – today.`
        : `Every day on record, ${dayEdges}.`;
  const hourNote = range && !hoursWhole && hoursFromWords
    ? `Hourly detail is kept from ${hoursFromWords} on, so the hours here start there rather than at the start of the span.`
    : !range && hoursFromWords
      ? `Hourly detail is kept from ${hoursFromWords} on; everything before that is in the day charts only.`
      : null;
  const hourWords = hourNote && hoursFromWords ? `${rangeWords}, from ${hoursFromWords}` : rangeWords;
  /** The clock face: the span's hours where the record reaches its start; else every hour on record, said so. */
  const clockSlots = useMemo(() => (range && hoursWhole ? clockOf(hourRows) : null), [range, hoursWhole, hourRows]);
  const clock = clockSlots
    ? { slots: clockSlots, tag: scopeWords }
    : {
      slots: doc?.hourOfDay ?? [], tag: doc?.days[0] ? `every day since ${fmtDay(doc.days[0].day)}` : "all time",
      note: range ? `The hour record starts ${hoursFromWords ?? "later than this span"}, so this clock counts every hour on record rather than ${scopeWords}.` : undefined,
    };
  /** The costliest conversations for the span: the host's fold of it (cost INSIDE the span) where
   *  there is one, the all-time list at all time, and for a span with no fold the all-time list's
   *  rows that ran in it — whole-conversation cost, and said so. */
  const top: SpanTop = (() => {
    if (!doc) return { rows: [], total: 0, tag: "" };
    if (!range) return { rows: doc.top ?? [], total: doc.cost.total, tag: "all time" };
    if (ss) {
      if (!scopeDoc) return { rows: [], total: 0, tag: scopeWords, note: foldStateText(scopeRes, "window") };
      const rows = [...scopeDoc.convos].sort((x, y) => y.cost.total - x.cost.total);
      return { rows, total: scopeDoc.cost.total, tag: `${scopeWords}, counting only what each cost in it` };
    }
    const rows = (doc.top ?? []).filter((c) => c.lastAt != null && c.lastAt >= range.from);
    return {
      rows, total: doc.cost.total, everything: true, tag: `those that ran in ${scopeWords}, each at its whole cost`,
      note: `Of the ${doc.top?.length ?? 0} dearest conversations on record, the ones that ran in ${scopeWords} — each at its whole cost, and its share is of all time.`,
    };
  })();
  return { scopeWords, rangeWords, rangeCaption, hourNote, hourWords, clock, top };
}
