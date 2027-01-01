/**
 * Hours put together into columns wide enough to pick: 1, 2, 3, 6, 12 or 24 of them, on the clock's own marks. Pure.
 *
 * The width decides, so a week on a phone is drawn in steps of a few hours and a day by the hour. A step holds whole hours,
 * so the total never changes, and what a tap on it lists is exactly what it counts.
 */
import { addCost, addTotals, clockText, fmtUsd, type CostConvo, type WeekBucket, type WeekCut } from "@waterplane/shared";

const STEPS = [1, 2, 3, 6, 12, 24];
/** The narrowest a column's place may be, in px, before hours are put together. */
export const STEP_MIN_PX = 6;
/** How many hours one column holds, for `hours` of them across `width` px. */
export const hourStep = (hours: number, width: number): number =>
  STEPS.find((s) => (width * s) / Math.max(1, hours) >= STEP_MIN_PX) ?? STEPS[STEPS.length - 1]!;

/** The start of the step an hour lies in, on this device's clock: 3 h steps begin at 00:00, 03:00 and so on. */
export function stepStart(t: number, step: number): number {
  const d = new Date(t);
  return step > 1 ? d.setHours(Math.floor(d.getHours() / step) * step, 0, 0, 0) : t;
}
/** Where a step ends, by the clock: the night the clocks change, a step is an hour longer or shorter. */
export function stepEnd(t: number, step: number): number {
  if (step <= 1) return t + 3_600_000;
  const d = new Date(t);
  return d.setHours(d.getHours() + step, 0, 0, 0);
}
/** Said over the chart. Null for hours, which the axis says already. */
export const stepWords = (step: number, mark: "column" | "point" = "column"): string | null => (step > 1 ? `Each ${mark} is ${step} hours.` : null);

export interface HourPoint { t: number; v: number; day: string }
export interface StepPoint extends HourPoint { hours: HourPoint[] }
/** The hours as steps, oldest first; a step nothing ran in is left out, as an hour is. */
export function groupHours(pts: readonly HourPoint[], step: number): StepPoint[] {
  const by = new Map<number, StepPoint>();
  for (const p of pts) {
    const t = stepStart(p.t, step), cur = by.get(t);
    if (cur) { cur.v += p.v; cur.hours.push(p); } else by.set(t, { t, v: p.v, day: step > 1 ? `s${t}` : p.day, hours: [p] });
  }
  return [...by.values()].sort((a, b) => a.t - b.t);
}
/** What each hour of a picked step came to: "12:00 $3.10 · 13:00 $8.00". Null where the column is one hour. */
export function hoursInside(hours: readonly { t: number; v: number }[], step: number, fmt: (v: number) => string): string | null {
  const ran = hours.filter((h) => h.v > 0);
  return step > 1 && ran.length ? `By the hour: ${ran.map((h) => `${clockText(h.t)} ${fmt(h.v)}`).join(" · ")}` : null;
}

/** A column of the week's chart: `WeekBucket` over one hour or several. */
export interface WeekStep extends WeekBucket {
  end: number;
  hours: WeekBucket[];
  /** Folded sessions carry no names, so one that ran in two hours of a step cannot be told from two: at least this many. */
  restMin: number;
}
export interface WeekSteps {
  steps: WeekStep[];
  convosIn(key: string | null): CostConvo[];
  /** "3 of 41 sessions · Tue 12:00–15:00" */
  filterText(key: string | null): string | null;
  restText(key: string | null): string | null;
}

/** `weekCut`'s hours as steps. The column's sessions are the union of its hours', and the list it opens is made from that same set. */
export function weekSteps(cut: WeekCut, step: number, when: (s: { t: number; end: number }) => string): WeekSteps {
  const by = new Map<number, WeekBucket[]>();
  for (const b of cut.buckets) { const t = stepStart(b.t, step); by.set(t, [...(by.get(t) ?? []), b]); }
  const steps = [...by].sort(([a], [b]) => a - b).map(([t, hours]): WeekStep => {
    if (step <= 1) return { ...hours[0]!, end: stepEnd(t, 1), hours, restMin: hours[0]!.restConvos };
    const repos = new Map<string, WeekBucket["byRepo"][number]>();
    for (const r of hours.flatMap((h) => h.byRepo)) {
      const cur = repos.get(r.repo);
      repos.set(r.repo, cur ? { ...cur, cost: addCost(cur.cost, r.cost), totals: addTotals(cur.totals, r.totals) } : r);
    }
    return {
      hour: `s${t}`, t, end: stepEnd(t, step), hours, byRepo: [...repos.values()],
      usd: sum(hours.map((h) => h.usd)), tok: sum(hours.map((h) => h.tok)), convoIds: [...new Set(hours.flatMap((h) => h.convoIds))],
      restConvos: sum(hours.map((h) => h.restConvos)), restMin: Math.max(0, ...hours.map((h) => h.restConvos)),
    };
  });
  const find = (key: string | null) => (key == null ? undefined : steps.find((s) => s.hour === key));
  const convosIn = (key: string | null) => {
    if (key == null) return cut.convosIn(null);
    const ids = new Set(find(key)?.convoIds);
    return cut.convosIn(null).filter((c) => ids.has(c.id));
  };
  return {
    steps, convosIn,
    filterText: (key) => {
      const s = find(key);
      return s ? `${convosIn(key).length} of ${cut.total} ${cut.total === 1 ? "session" : "sessions"} · ${when(s)}` : null;
    },
    restText: (key) => {
      if (key == null) return cut.restText(null);
      const s = find(key);
      if (!s || !(s.restConvos > 0)) return null;
      const n = s.restMin, some = n < s.restConvos;
      return `${some ? "at least " : ""}${n} more ${n === 1 ? "session" : "sessions"} in ${step > 1 ? "these hours" : "this hour"} ${n === 1 ? "is" : "are"} not listed`;
    },
  };
}
const sum = (v: readonly number[]): number => v.reduce((n, x) => n + x, 0);
/** How many sessions a column's readout names, folded ones counted in. */
export function sessionsText(b: Pick<WeekStep, "convoIds" | "restConvos" | "restMin">): string {
  const n = b.convoIds.length + b.restMin;
  return `${b.restMin < b.restConvos ? "at least " : ""}${n} ${n === 1 ? "session" : "sessions"}`;
}
export const usdInside = (s: Pick<WeekStep, "hours">, step: number): string | null => hoursInside(s.hours.map((h) => ({ t: h.t, v: h.usd })), step, fmtUsd);
