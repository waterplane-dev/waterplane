/** The boxes of a grid in rows that fit, so each row can say from when to when it runs. Pure. */
import { datePattern, chartDayText } from "@waterplane/shared";

/** Kept free at each end of a row for its date, in px. */
export const HEAT_DATE_PX = 52;
/** How many boxes stand in a row `width` px wide. */
export const boxesPerRow = (width: number, box: number, gap: number): number =>
  Math.max(1, Math.floor((width - 2 * HEAT_DATE_PX + gap) / (box + gap)));

export interface HeatRow<T> { cells: T[]; from: string; to: string }
/** A row's dates are when its first and its last box began, the year said only where it is not this one. */
export function heatRows<T extends { openedAt: number }>(cells: readonly T[], per: number, now: number = Date.now()): HeatRow<T>[] {
  const out: HeatRow<T>[] = [], say = (t: number) => chartDayText(t, datePattern(), now);
  for (let i = 0; i < cells.length; i += per) {
    const own = cells.slice(i, i + per);
    out.push({ cells: own, from: say(own[0]!.openedAt), to: say(own[own.length - 1]!.openedAt) });
  }
  return out;
}
