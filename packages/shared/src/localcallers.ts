/**
 * Which callers belong to which local model (`wire/localcallers.ts`). Pure, and
 * the ONE cut: the number on a model's card and the rows under it both come
 * from `localCallersOf`, so they cannot disagree.
 */
import type { LocalCaller } from "./wire/localcallers.js";

/** Did (or does) this caller use this model? */
export function usesLocalModel(c: LocalCaller, model: string): boolean {
  return c.models[model] != null || c.runsOn === model || c.now?.model === model;
}

/** When it last used `model`, or any of them; null = never seen doing it (it only runs on it, or is connected). */
export function lastLocalUse(c: LocalCaller, model?: string): number | null {
  if (model !== undefined) return c.models[model] ?? null;
  const all = [...Object.values(c.models), ...(c.unknownAt != null ? [c.unknownAt] : [])];
  return all.length ? Math.max(...all) : null;
}

/** Sessions before programs, connected first, then open ones, then the latest use. */
function order(a: LocalCaller, b: LocalCaller, model?: string): number {
  const rank = (c: LocalCaller) => (c.kind === "session" ? 0 : 4) + (c.now ? 0 : c.live ? 1 : 2);
  return rank(a) - rank(b) || (lastLocalUse(b, model) ?? 0) - (lastLocalUse(a, model) ?? 0) || a.key.localeCompare(b.key);
}

/** Everything that used one model. */
export function localCallersOf(rows: readonly LocalCaller[], model: string): LocalCaller[] {
  return rows.filter((c) => usesLocalModel(c, model)).sort((a, b) => order(a, b, model));
}

/** The rest: who used a model that is none of `shown`, or one nobody could name; so a caller is never listed twice.
 *  One that is only connected, to nobody knows which, has used nothing yet and is left out. */
export function localCallersElsewhere(rows: readonly LocalCaller[], shown: readonly string[]): LocalCaller[] {
  return rows.filter((c) => !shown.some((m) => usesLocalModel(c, m)) && (c.runsOn !== undefined || lastLocalUse(c) !== null)).sort((a, b) => order(a, b));
}

/** How many open sessions ejecting `model` would make load it again: those that run on it, or are connected to it. */
export function localSessionsOn(rows: readonly LocalCaller[], model: string): number {
  return rows.filter((c) => c.kind === "session" && c.live && (c.runsOn === model || c.now?.model === model)).length;
}
