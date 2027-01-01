/**
 * The Local runner tab's charts: its own daily ledger as columns, and each model's speed. Pure.
 *
 * Days only: the desktop's own screen has the minutes. A day the ledger holds nothing for is a measured zero, since the
 * host keeps every day it watched; before its first day there is no chart.
 */
import {
  addLocalDays, computeMs, dayToMs, fmtCount, fmtDurationMs, localDayKey, localModelTotals, type LocalModelDay, type LocalUsageDay, tokPerSec,
} from "@waterplane/shared";
import type { MixSeries } from "@waterplane/kit";
import { dayName, onDay } from "./chartWords.ts";

export interface RunnerDay { t: number; day: string; models: LocalModelDay[] }
export const NOT_NAMED = "model not identified";
const nameOf = (m: LocalModelDay): string => (m.model ?? NOT_NAMED).replace(/:latest$/, "");

/** Every calendar day of the span, from the first one kept to today. */
export function runnerDays(days: readonly LocalUsageDay[], from: string | undefined, now: number): RunnerDay[] {
  const first = days[0]?.day;
  if (!first) return [];
  const by = new Map(days.map((d) => [d.day, d.models]));
  const out: RunnerDay[] = [];
  const end = localDayKey(now), start = from && from > first ? from : first;
  for (let t = dayToMs(start); localDayKey(t) <= end; t = dayToMs(localDayKey(addLocalDays(t, 1)))) {
    const day = localDayKey(t);
    out.push({ t, day, models: by.get(day) ?? [] });
  }
  return out;
}

/** How many models get a colour of their own; the rest share one grey, named. */
const NAMED = 4;
export const OTHER = -1;

const ranked = (days: readonly LocalUsageDay[]) => localModelTotals(days).filter((m) => computeMs(m) > 0).sort((a, b) => computeMs(b) - computeMs(a));
/** Which colour a model has in every chart of this tab. */
export function modelSlots(days: readonly LocalUsageDay[]): Map<string, number> {
  return new Map(ranked(days).flatMap((m) => (m.model === null ? [] : [m.model])).slice(0, NAMED).map((m, i) => [m, i]));
}

/**
 * One part per model, ranked by its work over EVERY day on record, so a shorter span never recolours one. `at` is in minutes.
 * Work whose model the log does not name is grey with the small ones, and the legend says so.
 */
export function workSeries(days: readonly LocalUsageDay[]): MixSeries<RunnerDay>[] {
  const all = ranked(days), named = all.filter((m) => m.model !== null).slice(0, NAMED), rest = all.filter((m) => !named.includes(m));
  const of = (d: RunnerDay, want: ReadonlySet<string | null>) => d.models.reduce((n, m) => (want.has(m.model) ? n + computeMs(m) : n), 0) / 60_000;
  const one = (slot: number, name: string, set: ReadonlySet<string | null>) => ({ slot, name, at: (d: RunnerDay) => of(d, set) });
  const others = rest.filter((m) => m.model !== null).length;
  return [
    ...named.map((m, i) => one(i, nameOf(m), new Set([m.model]))),
    ...(rest[0] ? [one(OTHER,
      [others ? `${others} other ${others === 1 ? "model" : "models"}` : "", rest.length > others ? NOT_NAMED : ""].filter(Boolean).join(" and "),
      new Set(rest.map((m) => m.model)))] : []),
  ];
}

const sum = (d: RunnerDay, f: (c: NonNullable<LocalModelDay["compute"]>) => number) => d.models.reduce((n, m) => n + (m.compute ? f(m.compute) : 0), 0);
/** What a day's tokens were, in the colours these three have on every token chart. */
export const TOKEN_SERIES: MixSeries<RunnerDay>[] = [
  { slot: 0, name: "read new", at: (d) => sum(d, (c) => c.promptTok) },
  { slot: 1, name: "written", at: (d) => sum(d, (c) => c.genTok) },
  { slot: 2, name: "read again from its memory", at: (d) => sum(d, (c) => c.cachedTok) },
];

export const dayTotals = (rows: readonly RunnerDay[], series: readonly MixSeries<RunnerDay>[]): { t: number; v: number }[] =>
  rows.map((d) => ({ t: d.t, v: series.reduce((n, k) => n + (k.at?.(d) ?? 0), 0) }));

export const minutesText = (min: number): string => (min > 0 ? fmtDurationMs(min * 60_000) : "none");
/** An axis label: "40 min", "1.5 h", "30 s". */
export const minutesShort = (min: number): string => (min >= 90 ? `${+(min / 60).toFixed(1)} h` : min >= 1 || min === 0 ? `${+min.toFixed(1)} min` : `${Math.round(min * 60)} s`);

const best = (pts: readonly { t: number; v: number }[]) => pts.reduce<{ t: number; v: number } | null>((m, p) => (p.v > 0 && (!m || p.v > m.v) ? p : m), null);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Sun, Dec 27 was the busiest day: local models worked 1 h 7 min". */
export function workTitle(pts: readonly { t: number; v: number }[], now: number): string | null {
  const top = best(pts);
  if (!top) return null;
  const time = minutesText(top.v).replace(/ /g, "\u00a0");
  return pts.filter((p) => p.v > 0).length === 1
    ? `Local models worked ${time} ${onDay(top.t, now)}, the only day with work in it`
    : `${cap(dayName(top.t, now))} was the busiest day: local models worked ${time}`;
}
/** "The most tokens in a day were 3.2M, on Sun, Dec 27". */
export function tokensTitle(pts: readonly { t: number; v: number }[], now: number): string | null {
  const top = best(pts);
  if (!top) return null;
  return pts.filter((p) => p.v > 0).length === 1
    ? `${fmtCount(top.v)} tokens ${onDay(top.t, now)}, the only day with any`
    : `The most tokens in a day were ${fmtCount(top.v)}, ${onDay(top.t, now)}`;
}

/** A model with fewer requests than this is drawn, but no headline is made of it: one lucky answer is not a speed. */
export const SPEED_MIN_REQUESTS = 10;
export interface SpeedRow { key: string; name: string; write: number; read: number | null; frac: number; requests: number }
/** Writing speed per model over the span: tokens over the time they took, never a mean of days. Fastest first. */
export function speedRows(days: readonly LocalUsageDay[], from?: string): SpeedRow[] {
  const rows = localModelTotals(days, from).flatMap((m) => {
    const write = m.model === null ? null : tokPerSec(m.compute?.genTok, m.compute?.genMs);
    return write == null ? [] : [{ key: m.model!, name: nameOf(m), write, read: tokPerSec(m.compute?.promptTok, m.compute?.promptMs), requests: m.compute?.requests ?? 0 }];
  }).sort((a, b) => b.write - a.write);
  return rows.map((r) => ({ ...r, frac: r.write / rows[0]!.write }));
}
export const speedText = (v: number): string => (v >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(v < 10 ? 1 : 0));
const few = (r: SpeedRow): boolean => r.requests < SPEED_MIN_REQUESTS;
/** "gemma3:4b writes fastest: 93 tokens a second", among the models with enough requests. Null where none has. */
export function speedTitle(rows: readonly SpeedRow[]): string | null {
  const own = rows.filter((r) => !few(r)), a = own[0];
  return a ? `${a.name} ${own.length > 1 ? "writes fastest" : "writes"}: ${speedText(a.write)} tokens a second` : null;
}
/** Said under the headline where a drawn model is not in it. */
export const speedNote = (rows: readonly SpeedRow[]): string | null =>
  (rows.some(few) ? `The headline counts only models with ${SPEED_MIN_REQUESTS} requests or more.` : null);
export const fewText = (r: SpeedRow): string | null => (few(r) ? `${r.requests} ${r.requests === 1 ? "request" : "requests"}` : null);
