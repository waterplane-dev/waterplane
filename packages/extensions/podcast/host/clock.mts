/** The spans of an episode and the daily time, on this desktop's own clock. Pure. */
import type { SpanId } from "../shared/wire.mjs";

/** A day of work begins at five: what was done after midnight belongs to the evening before. */
const DAY_STARTS = 5;

const daysBack = (now: number, days: number): number => { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - days, DAY_STARTS).getTime(); };

/** From when on. `newestTo`: where the newest episode ended, null when there is none. */
export function spanFrom(span: SpanId, now: number, newestTo: number | null): number {
  if (span === "last") return newestTo !== null && newestTo <= now ? newestTo : daysBack(now, 1);
  return daysBack(now, span === "yesterday" ? 1 : span === "days3" ? 3 : 7);
}

const two = (n: number): string => String(n).padStart(2, "0");
/** "2026-12-26", here. */
export function dayOf(at: number): string { const d = new Date(at); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; }

export const isTime = (v: unknown): v is string => typeof v === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Today's `at` as a moment. */
export function todayAt(now: number, at: string): number {
  const d = new Date(now), [h = 0, m = 0] = at.split(":").map(Number);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
}
