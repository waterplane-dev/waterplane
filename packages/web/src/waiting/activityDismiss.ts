/**
 * What was put away on this phone, until it is brought back: a message of its own send queue, which the desktop does
 * not have. What the desktop holds is put away there (`backlog.archive`); marks an earlier version left on that still
 * count. A mark and never a delete: the words, the line and the buttons stay.
 */
import { LS, lsJson, lsSetJson } from "../storage.ts";

/** Row key → when it was filed. */
export type Dismissals = Map<string, number>;
function load(): Record<string, number> {
  const raw = lsJson<Record<string, number>>(LS.activityDismissed, {});
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  return out;
}

/** Everything filed, as the map `activityRows()` takes. */
export const dismissedRows = (): Dismissals => new Map(Object.entries(load()));

/** Put them away as of `now`. */
export function dismissRows(keys: readonly string[], now: number): Dismissals {
  const rec = { ...load(), ...Object.fromEntries(keys.map((k) => [k, now])) };
  lsSetJson(LS.activityDismissed, rec);
  return new Map(Object.entries(rec));
}

/** Put them back in the list. */
export function undismissRows(keys: readonly string[]): Dismissals {
  const rec = load();
  for (const k of keys) delete rec[k];
  lsSetJson(LS.activityDismissed, rec);
  return new Map(Object.entries(rec));
}
