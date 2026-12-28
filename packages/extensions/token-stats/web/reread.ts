/** What a tap on "re-read" turned into, read off the reading's own instant: the desktop sends nothing back when it keeps a reading. */
import { USAGE_STALE_MS } from "./constants.ts";

/** Past the desktop's own probe timeout (20 s): no newer reading by now means none is coming. */
export const REREAD_WAIT_MS = 30_000;

/** `from`: the reading's instant at the tap (0 = never read); `fresh`: young enough that the desktop keeps it. */
export interface Reread { from: number; at: number; fresh: boolean }

export function rereadView(w: Reread | null, checkedAt: number, now: number): "reading" | "kept" | "none" | null {
  if (!w || checkedAt !== w.from) return null;
  if (w.fresh) return now - checkedAt < USAGE_STALE_MS ? "kept" : null;
  return now - w.at < REREAD_WAIT_MS ? "reading" : "none";
}

export const keptWords = (age: string): string =>
  `Read ${age}. The desktop reads again once this is ${USAGE_STALE_MS / 60_000} minutes old.`;

export const noneWords = (age: string | null): string =>
  age ? `No newer reading came. What is shown was read ${age}.` : "No reading came from the desktop.";
