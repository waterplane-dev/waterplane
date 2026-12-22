/**
 * **How this person writes a date, as this device holds it** — the store half
 * of `shared/datefmt.ts`. `repoColors.ts`'s shape: one value, ONE writer
 * (`saveDateFmt`), read as a MODULE value by every call site (a date is printed
 * mid-render in a hundred places; a hook at each is a hundred subscriptions to
 * a choice made once), and `useDateFmt()` for the RE-RENDER — `App` calls it.
 *
 * SYNCED (`LS.dateFormat` is on the allow-list): the write goes up through
 * `settings.ts`'s patched `setItem`; an adopted copy arrives through
 * `onSettingsChange`, where `App` calls `adoptDateFmt()`.
 *
 * Every date a screen prints goes through `dateText` / `dayText` /
 * `dayTimeText` / `dateTimeText` here — never `toLocaleDateString` of its own,
 * or that screen ignores the setting.
 */
import { useEffect, useState } from "react";
import * as shared from "@waterplane/shared";
import { LS, lsDel, lsGet, lsSet } from "./storage.ts";

let pattern = shared.DATE_FMT_DEVICE;
const listeners = new Set<(p: string) => void>();

function apply(next: string): void {
  pattern = next;
  shared.setDatePattern(next);
  for (const fn of listeners) fn(next);
}

const read = (): string => shared.cleanDateFmt(lsGet(LS.dateFormat));

/** The pattern every date in the app is answering with; `""` is the device's own. */
export const dateFmt = (): string => pattern;

/** The one writer. The device's own is never written back: the key is removed. */
export function saveDateFmt(next: string): void {
  const clean = shared.cleanDateFmt(next);
  if (clean) lsSet(LS.dateFormat, clean); else lsDel(LS.dateFormat);
  apply(clean);
}

/** Another device's copy landed. */
export function adoptDateFmt(): void { apply(read()); }

/** Subscribe for the re-render (`App`, the Settings row). */
export function useDateFmt(): string {
  const [v, setV] = useState(pattern);
  useEffect(() => {
    if (v !== pattern) setV(pattern);
    const fn = (p: string) => setV(p);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only subscription; `v` compared once to catch a copy adopted before the effect ran
  }, []);
  return v;
}

/** The full date, always with the year: `2026.11.26`. */
export const dateText = (ts: number): string => shared.dateText(ts, pattern);
/** The date, the year dropped when it is this one: `11.26`. */
export const dayText = (ts: number, now?: number): string => shared.dayText(ts, pattern, now);
/** `dayText` + HH:MM: `11.26 14:02`. */
export const dayTimeText = (ts: number, now?: number): string => shared.dayTimeText(ts, pattern, now);
/** `dateText` + HH:MM, for a moment read without context: `2026.11.26 14:02`. */
export const dateTimeText = (ts: number): string => shared.dateTimeText(ts, pattern);
/** HH:MM, 24-hour. */
export const clockText = (ts: number): string => shared.clockText(ts);

/** A file's own times in one line: `created …`, plus `changed …` once it was
 *  written again a minute or more later. With no creation time (an older host,
 *  a path opened from a mention) only `changed` is claimed. `""` knows nothing. */
export function fileTimesText(t: { mtime?: number; ctime?: number }): string {
  if (!t.ctime) return t.mtime ? `changed ${dateTimeText(t.mtime)}` : "";
  const again = t.mtime && t.mtime - t.ctime >= 60_000;
  return `created ${dateTimeText(t.ctime)}${again ? ` · changed ${dateTimeText(t.mtime!)}` : ""}`;
}

// Read at module load, before the first paint.
apply(read());
