/**
 * The headline of each chart, computed from the points it draws, and the names of its days and hours.
 *
 * A headline says what happened and nothing the chart cannot show: no advice, and null where there is nothing to say.
 */
import { addLocalDays, clockText, datePattern, chartDayText, fmtCount, fmtShare, fmtUsd } from "@waterplane/shared";
import { stepEnd } from "./hourSteps.ts";
import { resetWhen } from "./when.ts";

export interface Pt { t: number; v: number }

const midnight = (t: number): number => new Date(t).setHours(0, 0, 0, 0);

/** "today", "yesterday", "Sun, Dec 27" within the last six days, else the date. The axis under a chart names dates, so a weekday never stands alone. */
export function dayName(t: number, now: number = Date.now()): string {
  const d = midnight(t);
  if (d === midnight(now)) return "today";
  if (d === midnight(addLocalDays(now, -1))) return "yesterday";
  if (d < now && d > addLocalDays(midnight(now), -6)) return `${new Date(t).toLocaleDateString(undefined, { weekday: "short" })}, ${chartDayText(t, datePattern(), now)}`;
  return chartDayText(t, datePattern(), now);
}
const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** "on Tue, Dec 29", but "today" and "yesterday" as they are. */
export function onDay(t: number, now: number = Date.now()): string {
  const n = dayName(t, now);
  return n === "today" || n === "yesterday" ? n : `on ${n}`;
}
/** The newest value in a legend at rest: "$61.20 today", "$3.00 on Tue, Dec 29". */
export const valueOnDay = (value: string, t: number, now: number = Date.now()): string => `${value} ${onDay(t, now)}`;
/** A picked column's own name: always the date, with its hours where the column is one hour or several. */
export function bucketText(t: number, hours: number | false): string {
  const d = `${new Date(t).toLocaleDateString(undefined, { weekday: "short" })}, ${chartDayText(t, datePattern())}`;
  return hours ? `${d}, ${clockText(t)} to ${clockText(stepEnd(t, hours))}` : d;
}

/** Dollars (`true`), tokens (`false`), or a count of something else, by its name. */
export const amount = (v: number, money: boolean | string): string =>
  (money === true ? fmtUsd(v) : `${fmtCount(v)} ${money || "tokens"}`);
/** What up means on a chart of dollars or tokens. */
export const upWords = (money: boolean, added = false): string =>
  `${money ? `dollars at list prices${added ? ", added up" : ""}` : `tokens${added ? " added up" : ""}`}; lower is cheaper`;

/** Every entry level with the largest one: a tie is named as a tie, never as whichever came first. */
function leaders<T extends { v: number }>(xs: readonly T[]): T[] {
  const top = xs.reduce((m, x) => Math.max(m, x.v), 0);
  return top > 0 ? xs.filter((x) => x.v >= top * (1 - 1e-9)) : [];
}
const peakOf = (pts: readonly Pt[]): Pt | null => pts.reduce<Pt | null>((m, p) => (p.v > 0 && (!m || p.v > m.v) ? p : m), null);
export const sumOf = (pts: readonly Pt[]): number => pts.reduce((n, p) => n + p.v, 0);

/** "in the last 30 days", or "since Aug 28" where the span is all there is. */
export function spanWords(words: string, from: number | null, now: number = Date.now()): string {
  return words === "all time" && from != null ? `since ${chartDayText(from, datePattern(), now)}` : `in ${words}`;
}

/** The span in words where its edges could not be cut to the hour: what is counted is whole days, so it names them. */
export const wholeDaysWords = (first: number, last: number, now: number = Date.now()): string =>
  first === last ? `on the whole of ${chartDayText(first, datePattern(), now)}` : `on the whole days ${chartDayText(first, datePattern(), now)} to ${last === midnight(now) ? "today" : chartDayText(last, datePattern(), now)}`;

/**
 * "Half of the money in the last 30 days came since Dec 18". `when` is `spanWords` or `wholeDaysWords`. `hours`: the points
 * are hours, so the half is told to the hour. One dear day can carry far more than a half, and then the share is said. The
 * amount stands over the screen already, so it is said here only where this chart's own is another one (`own`), or where
 * there is no half to tell.
 */
export function runningTitle(pts: readonly Pt[], money: boolean, when: string, hours: boolean, now: number = Date.now(), own = false): string | null {
  const all = sumOf(pts);
  if (!(all > 0)) return null;
  let left = all, half: Pt | null = null;
  for (let i = pts.length - 1; i >= 0 && left > all / 2; i--) { left -= pts[i]!.v; half = pts[i]!; }
  const first = pts.find((p) => p.v > 0);
  if (!half || half.t === first?.t) return `${amount(all, money)} ${when}`;
  const part = (all - left) / all > 0.55 ? fmtShare((all - left) / all) : null, since = `since ${dayName(half.t, now)}${hours ? ` ${clockText(half.t)}` : ""}`;
  return own ? `${amount(all, money)} ${when}, ${part ?? "half"} of it ${since}` : `${part ?? "Half"} of the ${money ? "money" : "tokens"} ${when} came ${since}`;
}
/** A running line zoomed in: what it rose by between the two ends. Read off the line, so it is "about". `said`: the kit's `stretchWords`. */
export function risenTitle(line: readonly (readonly [number, number])[], s: { from: number; to: number }, money: boolean, said: string): string {
  const at = (t: number): number => {
    const i = line.findIndex(([x]) => x >= t), b = line[i], a = line[i - 1];
    if (!b) return line[line.length - 1]?.[1] ?? 0;
    return !a || b[0] === t ? b[1] : a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
  };
  const v = at(s.to) - at(s.from);
  return `${v > 0 ? `About ${amount(v, money)}` : "Nothing"} from ${said}`;
}
/** A line of readings zoomed in: from the first one in the stretch to the last. `unit` is said once, after them. */
export function fromToTitle(pts: readonly Pt[], s: { from: number; to: number }, fmt: (v: number) => string, unit: string, none: string, said: string): string {
  const own = pts.filter((p) => p.t >= s.from && p.t <= s.to), a = own[0], b = own[own.length - 1];
  if (!a || !b) return `${none} from ${said}`;
  return a === b || fmt(a.v) === fmt(b.v) ? `${fmt(a.v)} ${unit} from ${said}` : `From ${fmt(a.v)} to ${fmt(b.v)} ${unit}, ${said}`;
}

/** "Tue, Dec 29 was the busiest day: $61.20". */
export function busiestDayTitle(pts: readonly Pt[], money: boolean | string, now: number = Date.now()): string | null {
  const top = peakOf(pts);
  if (!top) return null;
  if (pts.filter((p) => p.v > 0).length === 1) return `${amount(top.v, money)} ${onDay(top.t, now)}, the only day with work in it`;
  const level = leaders(pts);
  if (level.length === 2) return `${upper(dayName(level[0]!.t, now))} and ${dayName(level[1]!.t, now)} were the busiest days: ${amount(top.v, money)} each`;
  if (level.length > 2) return `${level.length} days were equally busy, and no day more: ${amount(top.v, money)} each`;
  return `${upper(dayName(top.t, now))} was the busiest day: ${amount(top.v, money)}`;
}

/** "Tue, Dec 29 14:00 was the busiest hour: $12.30". `step`: how many hours a point holds (`hourSteps.ts`). */
export function busiestHourTitle(pts: readonly Pt[], money: boolean, now: number = Date.now(), step = 1): string | null {
  const top = peakOf(pts);
  if (!top) return null;
  if (step > 1) {
    const at = (p: Pt) => `${dayName(p.t, now)} ${clockText(p.t)} to ${clockText(stepEnd(p.t, step))}`, level = leaders(pts);
    if (pts.filter((p) => p.v > 0).length === 1) return `${amount(top.v, money)} ${onDay(top.t, now)} ${clockText(top.t)} to ${clockText(stepEnd(top.t, step))}, and nothing in the other hours`;
    if (level.length > 1) return `${level.length} stretches of ${step} hours were equally busy, and none more: ${amount(top.v, money)} each`;
    return `${upper(at(top))} were the busiest ${step} hours: ${amount(top.v, money)}`;
  }
  const at = (p: Pt) => `${dayName(p.t, now)} ${clockText(p.t)}`, level = leaders(pts);
  if (pts.filter((p) => p.v > 0).length === 1) return `${amount(top.v, money)} in the hour from ${at(top)}, the only one with work in it`;
  if (level.length === 2) return `${upper(at(level[0]!))} and ${at(level[1]!)} were the busiest hours: ${amount(top.v, money)} each`;
  if (level.length > 2) return `${level.length} hours were equally busy, and no hour more: ${amount(top.v, money)} each`;
  return `${upper(at(top))} was the busiest hour: ${amount(top.v, money)}`;
}

/** "The hour from 18:00 carries the most: 11% of the money". `values` are the 24 hours of a clock. */
export function clockTitle(values: readonly number[], money: boolean): string | null {
  const all = values.reduce((n, v) => n + v, 0), level = leaders(values.map((v, h) => ({ v, h })));
  if (!level[0]) return null;
  const at = (h: number) => `${String(h).padStart(2, "0")}:00`, share = `${fmtShare(level[0].v / all)} of the ${money ? "money" : "tokens"}`;
  if (level.length === 1) return `The hour from ${at(level[0].h)} carries the most: ${share}`;
  if (level.length === 2) return `The hours from ${at(level[0].h)} and ${at(level[1]!.h)} carry the most: ${share} each`;
  return `${level.length} of the 24 hours carry the most: ${share} each`;
}

export interface Part { name: string; v: number }
const KIND_SAYS: Record<string, string> = {
  input: "Fresh input was", output: "Output was", "cache read": "Cache reads were", "cache write": "Cache writes were",
};
/** "Cache reads were 96% of the tokens" / "opus-5-6 did 84% of the tokens". */
export function mostTitle(parts: readonly Part[], money: boolean): string | null {
  const all = parts.reduce((n, p) => n + p.v, 0);
  const top = parts.reduce<Part | null>((m, p) => (p.v > 0 && (!m || p.v > m.v) ? p : m), null);
  if (!top || !(all > 0)) return null;
  return `${KIND_SAYS[top.name] ?? `${top.name} ${money ? "cost" : "did"}`} ${fmtShare(top.v / all)} of the ${money ? "money" : "tokens"}`;
}

/** "shop took 79% of the money": the longest of a list of bars. */
export function longestTitle(parts: readonly Part[], money: boolean): string | null {
  const all = parts.reduce((n, p) => n + p.v, 0), level = leaders(parts), share = level[0] && `${fmtShare(level[0].v / all)} of the ${money ? "money" : "tokens"}`;
  if (!share) return null;
  return level.length === 1 ? `${level[0]!.name} took ${share}` : `${level.length === 2 ? `${level[0]!.name} and ${level[1]!.name}` : `${level.length} of these`} took ${share} each`;
}

/**
 * "shop took 79% of the $182.53 this week. Tue, Dec 29 was the busiest day". `hours` are the whole week's; with one day only
 * the day is left out. `total`: "$182.53", or "money" where the amount stands over the chart already. `when`: "this week", or "in the last 7 days".
 */
export function weekTitle(repos: readonly Part[], hours: readonly Pt[], total: string, when: string, now: number = Date.now()): string | null {
  const all = repos.reduce((n, p) => n + p.v, 0), top = repos.reduce<Part | null>((m, p) => (p.v > 0 && (!m || p.v > m.v) ? p : m), null);
  if (!top) return null;
  const days = new Map<number, number>();
  for (const h of hours) if (h.v > 0) days.set(midnight(h.t), (days.get(midnight(h.t)) ?? 0) + h.v);
  const best = days.size > 1 ? peakOf([...days].map(([t, v]) => ({ t, v }))) : null;
  return `${top.name} took ${fmtShare(top.v / all)} of the ${total} ${when}${best ? `. ${upper(dayName(best.t, now))} was the busiest day` : ""}`;
}

/**
 * "The 5 dearest conversations cost $96.10, 23% of the money". `costs` descend; `all` is what they are a share of.
 * `cut`: the list holds only the conversations somebody named, so these are not the dearest. `everything`: `all` is the
 * whole record's money and not the span's.
 */
export function costliestTitle(costs: readonly number[], all: number, { cut = false, everything = false }: { cut?: boolean; everything?: boolean } = {}): string | null {
  const top = costs.slice(0, 5).filter((v) => v > 0), sum = top.reduce((n, v) => n + v, 0);
  if (!top.length) return null;
  const n = top.length, dearest = cut && n < costs.length ? "dearest of these conversations" : "dearest conversations";
  const lead = cut && n === costs.length ? (n === 1 ? "This conversation" : `These ${n} conversations`)
    : n === 1 ? "The dearest conversation" : `The ${n} ${dearest}`;
  return `${lead} cost ${fmtUsd(sum)}${all > 0 ? `, ${fmtShare(Math.min(1, sum / all))} of ${everything ? "all the money on record" : "the money"}` : ""}`;
}

/** "29 subagents started, most of them on Tue, Dec 29". `when`: the whole days they are counted on, where the span starts or ends inside one. */
export function launchesTitle(pts: readonly Pt[], when: string | null = null, now: number = Date.now()): string | null {
  const all = sumOf(pts), top = peakOf(pts);
  if (!top) return null;
  const lead = `${all.toLocaleString("en-US")} ${all === 1 ? "subagent" : "subagents"} started${when ? ` ${when}` : ""}`;
  const days = pts.filter((p) => p.v > 0).length;
  if (days === 1) return `${lead}, ${all === 1 ? "" : "all "}${onDay(top.t, now)}`;
  return top.v > all / 2 ? `${lead}, most of them ${onDay(top.t, now)}` : `${lead}, at most ${top.v.toLocaleString("en-US")} in a day, ${onDay(top.t, now)}`;
}

/** "A request cost $0.11 in the last 7 days, 15% more than the week before". Null without a price at the end of the line. */
export function perRequestTitle(pts: readonly Pt[], now: number = Date.now()): string | null {
  const last = pts[pts.length - 1];
  if (!last) return null;
  const before = pts.find((p) => p.t === midnight(addLocalDays(last.t, -7)));
  const when = last.t === midnight(now) ? "in the last 7 days" : `in the 7 days to ${dayName(last.t, now)}`;
  const pct = before ? Math.round(((last.v - before.v) / before.v) * 100) : null;
  const move = pct == null ? "" : pct === 0 ? ", the same as the week before" : `, ${Math.abs(pct)}% ${pct > 0 ? "more" : "less"} than the week before`;
  return `A request cost ${fmtUsd(last.v)} ${when}${move}`;
}

/**
 * What a limit's curve says beside its percentage, which stands over the bar already: where it is heading, else how far
 * it came. `out` is null wherever a projection would be a guess, and then none is made. `back`: a week that is over.
 */
export function usageTitle({ out, back, peak, rise, since }: {
  out: { kind: "full"; at: number } | { kind: "lasts"; pctAtReset: number } | null;
  back: number; peak: number; rise: number; since: number;
}, now: number = Date.now()): string {
  if (back > 0) return `${back === 1 ? "Last week" : `The week ${back} weeks back`} reached ${peak}%`;
  if (out?.kind === "full") return `At this rate it is full around ${resetWhen(out.at, now)}`;
  if (out?.kind === "lasts") return `At this rate about ${Math.round(out.pctAtReset)}% is used by the reset`;
  return rise > 0 ? `Up ${Math.round(rise)} points since ${resetWhen(since, now)}` : `No change since ${resetWhen(since, now)}`;
}

/** The running total as a line: it stands level through a quiet stretch and rises inside the bucket that spent, so nothing slopes over a night. */
export function runningPoints(pts: readonly Pt[], stepEnd: (t: number) => number, from: number, to: number): [number, number][] {
  const out: [number, number][] = [[from, 0]];
  let sum = 0;
  const put = (t: number, v: number) => {
    const at = Math.max(from, Math.min(to, t)), last = out[out.length - 1]!;
    if (at > last[0]) out.push([at, v]); else last[1] = v;
  };
  for (const p of pts) {
    if (p.v <= 0) continue;
    if (p.t > out[out.length - 1]![0]) put(p.t, sum);
    sum += p.v;
    put(stepEnd(p.t), sum);
  }
  if (to > out[out.length - 1]![0]) out.push([to, sum]);
  return out;
}
