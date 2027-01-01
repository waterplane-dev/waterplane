/**
 * The ONE span every section under the sticky bar follows (2026-10-15).
 *
 * The screen used to run about eight time frames at once — a fixed seven-day
 * headline, the Totals box's live-window chips, the Over time box's calendar
 * chips and week stepper, a rolling 7-vs-7 per-request table, and an all-time
 * costliest list and clock — each honest on its own and, together, a screen
 * whose numbers could not be read against each other. The owner asked for one
 * filter that reaches everything; the live limit bars and the week's hour chart
 * above it are the one exception, because they are always NOW.
 *
 * A span is a LIVE rate-limit window (stepped back with `back`) or a run of
 * CALENDAR days ending today, or all time. Pure and node-tested
 * (`span.test.mjs`); the body does the reads.
 */
import {
  addCost, addTotals, type CostBreakdown, type TokenDay, type TokenGroup, type TokenHour, type TokenHourSlot,
  fmtCount, tokenTotal, type TokenTotals, type ModelSlice, undatedSince, undatedText, undatedWhy, windowStartHour, zeroCost, zeroTotals,
} from "@waterplane/shared";
import { TREND_DAYS } from "./constants.ts";
import { foldModels, type LiveWindowId, type WindowCut } from "./usageCut.ts";

export type SpanId = LiveWindowId | "30" | "90" | "all";

/** What is picked: `back` counts whole windows before the one running now, and is 0 for a calendar span. */
export interface SpanSel {
  id: SpanId;
  back: number;
}

export const SPANS: readonly { id: SpanId; label: string; days?: number }[] = [
  { id: "session", label: "5h session" },
  { id: "week", label: "Limit week" },
  { id: "30", label: "30 days", days: 30 },
  { id: "90", label: "90 days", days: 90 },
  { id: "all", label: "All time" },
];

/** The host's cost window folds at most this many days (`COST_WINDOW_MAX_MS`); a longer span ranks its
 *  repos from the day rows instead (`foldRepoDays`). */
export const COST_WINDOW_DAYS = 35;

export function isLiveSpan(id: SpanId): id is LiveWindowId {
  return id === "session" || id === "week";
}

export function spanDayCount(id: SpanId): number | null {
  return SPANS.find((s) => s.id === id)?.days ?? null;
}

/** A local instant's `YYYY-MM-DD`, the key `TokenDay.day` is written in. */
export function dayKeyOf(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Local midnight `n - 1` days before `now`'s day: where "the last n days" starts, today counted as one. */
export function calendarFrom(n: number, now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (n - 1)).getTime();
}

/**
 * The instants a span covers, `[from, to)`, or null for all time.
 *
 * A live span is its CUT's (`fromHour` is the hour edge the cut actually starts on, stated by
 * `cutSpan`), ending at its reset or now, whichever is first; a past one ends at the hour the next
 * one starts on, the edge its totals were folded to. A calendar span starts at local
 * midnight and runs to now. A live span with no cut has no instants — the caller falls back.
 */
export function spanRange(sel: SpanSel, cut: WindowCut | null, now: number): { from: number; to: number } | null {
  if (isLiveSpan(sel.id)) return cut ? { from: cut.fromHour, to: cut.back ? windowStartHour(cut.resetAt) : Math.min(cut.resetAt, now) } : null;
  const n = spanDayCount(sel.id);
  return n ? { from: calendarFrom(n, now), to: now } : null;
}

/**
 * The day rows a span touches. CALENDAR days, never "the last n rows": `days` holds only days
 * with a turn in them, so a slice of the last 30 rows was the last 30 ACTIVE days — weeks more
 * than the label said whenever there were days off. A live window's first and last day are
 * counted whole; the caller says so.
 */
export function spanDays(days: readonly TokenDay[], range: { from: number; to: number } | null): TokenDay[] {
  if (!range) return [...days];
  const lo = dayKeyOf(range.from);
  const hi = dayKeyOf(Math.max(range.from, range.to - 1));
  return days.filter((d) => d.day >= lo && d.day <= hi);
}

/**
 * A limit window's day rows cut at its hours, so the days add up to the window's own total: a day the window opens or
 * closes inside keeps only the hours in it, and goes when it has none. `hours` are the span's (`spanHours`) and must
 * cover all of it. Launches are kept by the day and not by the hour, so a cut day carries none (`agents` absent).
 */
export function cutEdgeDays(days: readonly TokenDay[], hours: readonly TokenHour[], range: { from: number; to: number }): TokenDay[] {
  const next = (day: string) => { const [y, m, d] = day.split("-").map(Number); return new Date(y!, m! - 1, d! + 1).getTime(); };
  return days.flatMap((d) => {
    if (dayKeyOf(range.from - 1) !== d.day && next(d.day) <= range.to) return [d];
    const inIt = hours.filter((h) => h.hour.slice(0, 10) === d.day);
    if (!inIt.length) return [];
    const models = new Map<string, ModelSlice>();
    for (const m of inIt.flatMap((h) => h.byModel ?? [])) {
      const s = models.get(m.model) ?? models.set(m.model, { model: m.model, totals: zeroTotals(), cost: zeroCost() }).get(m.model)!;
      addTotals(s.totals, m.totals);
      addCost(s.cost, m.cost);
    }
    return [{
      day: d.day, ...inIt.reduce<TokenTotals>((a, h) => addTotals(a, h), zeroTotals()), cost: inIt.reduce<CostBreakdown>((a, h) => addCost(a, h.cost), zeroCost()),
      ...(inIt.some((h) => h.byModel) ? { byModel: [...models.values()] } : {}),
    }];
  });
}

/** The hour rows inside `[from, to)`, by each bucket's own top-of-hour. */
export function spanHours(hours: readonly TokenHour[], range: { from: number; to: number } | null, hourToMs: (h: string) => number): TokenHour[] {
  if (!range) return [...hours];
  return hours.filter((h) => {
    const t = hourToMs(h.hour);
    return t >= range.from && t < range.to;
  });
}

/** Whether the kept hour record reaches back to the span's start — the hour charts and the clock are cut only then. */
export function hoursCover(hoursFrom: number | null | undefined, range: { from: number } | null): boolean {
  if (hoursFrom == null) return false;
  return range != null && hoursFrom <= range.from;
}

/**
 * A run of days' repos, summed from each day's `byRepo` — the repo split of a calendar span longer
 * than the host's cost window. Labels come from the all-time rows (same keys). Null when a day with
 * activity has no repo split, or a slice has no tokens or money (an older host): a sum missing
 * some days would be a floor that looks exact. No model split per day×repo, so no `byModel`.
 */
export function foldRepoDays(days: readonly TokenDay[], all: readonly TokenGroup[]): TokenGroup[] | null {
  const acc = new Map<string, { totals: TokenTotals; cost: CostBreakdown }>();
  for (const d of days) {
    if (!d.byRepo) { if (tokenTotal(d) > 0 || d.turns > 0) return null; continue; }
    for (const r of d.byRepo) {
      if (!r.totals || !r.cost) return null;
      const a = acc.get(r.repo) ?? acc.set(r.repo, { totals: zeroTotals(), cost: zeroCost() }).get(r.repo)!;
      addTotals(a.totals, r.totals);
      addCost(a.cost, r.cost);
    }
  }
  const label = new Map(all.map((g) => [g.key, g.label]));
  return [...acc.entries()]
    .filter(([, a]) => tokenTotal(a.totals) > 0 || a.cost.total > 0)
    .map(([key, a]) => ({ key, label: label.get(key) ?? (key.split("/").filter(Boolean).pop() || key), ...a.totals, cost: a.cost }));
}

/** A run of days' totals, money and model split — the Totals box under a calendar span. */
export interface DaysCut {
  totals: TokenTotals;
  cost: CostBreakdown;
  models: TokenGroup[];
  /** False when no day in the run carries a model split (an older host's scan). */
  modelSplit: boolean;
  days: TokenDay[];
}

export function daysCut(days: readonly TokenDay[], all: TokenGroup[]): DaysCut {
  const totals = days.reduce<TokenTotals>((acc, d) => addTotals(acc, d), zeroTotals());
  const cost = days.reduce<CostBreakdown>((acc, d) => addCost(acc, d.cost), zeroCost());
  const modelSplit = days.some((d) => Array.isArray(d.byModel));
  return { totals, cost, models: modelSplit ? foldModels(days, all) : [], modelSplit, days: [...days] };
}

/**
 * Hours folded onto the clock face: 24 slots, every one drawn (an hour nobody worked is a
 * reading). The slot is the bucket key's own hour, the same local zone the host wrote it in.
 */
export function clockOf(hours: readonly TokenHour[]): TokenHourSlot[] {
  const slots: TokenHourSlot[] = Array.from({ length: 24 }, (_, hour) => ({ hour, ...zeroTotals(), cost: zeroCost() }));
  for (const h of hours) {
    const n = Number(h.hour.slice(11, 13));
    if (!Number.isInteger(n) || n < 0 || n > 23) continue;
    const slot = slots[n];
    if (!slot) continue;
    addTotals(slot, h);
    addCost(slot.cost, h.cost);
  }
  return slots;
}

/** The undated fields a span cut reads (`TokenStatsDoc.undated`/`undatedUntil`/`undatedLogs`). */
export type UndatedFields = { undated?: number; undatedUntil?: number; undatedLogs?: Array<[number, number]> };

/**
 * The sentence a calendar span prints INSTEAD of its sum of days, or null to draw it: the ledger
 * holds records it could not date, in no day, and one of them could fall in `[from, …)` unless
 * every log holding one was last written before `from` (shared `undatedSince`). A sum of days
 * there is a floor that looks exact — the live window's cut refuses the same way.
 */
export function spanUndatedText(doc: UndatedFields | null | undefined, from: number): string | null {
  return undatedText(undatedSince(doc, from));
}

/**
 * Under ALL TIME the hero is `doc.totals`, which holds the records with no date, while the daily
 * bars and the running total sum `doc.days`, which hold none of them — so the line ends below the
 * hero. The split is said, never left for a reader to notice (a total is never printed without
 * it). Null when nothing is undated, on an older host, or when the field is not a count.
 */
export function allTimeUndatedText(doc: UndatedFields | null | undefined): string | null {
  const n = doc?.undated;
  if (typeof n !== "number" || !Number.isInteger(n) || n <= 0) return null;
  const one = n === 1;
  return `${fmtCount(n)} record${one ? " has" : "s have"} no date: ${one ? "it is" : "they are"} in the total above but in no day, so the days here add up to less than the total.`;
}

/**
 * The 7-day mean without the points whose seven days an undated record could fall in — CUT,
 * never drawn short. A point at local midnight `t` averages the `TREND_DAYS` days ending on it.
 */
export function trendWithoutUndated<P extends { t: number }>(points: readonly P[], doc: UndatedFields | null | undefined): P[] {
  return points.filter((p) => {
    const d = new Date(p.t);
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (TREND_DAYS - 1)).getTime();
    return !undatedWhy(undatedSince(doc, start));
  });
}
