/** A history's equal steps as chart points, each drawn at the middle of its step. Pure. */
import type { Pt } from "./timeGeom.ts";

export const stepPts = (doc: { from: number; stepMs: number }, values: readonly (number | null)[], scale = 1): Pt[] =>
  values.map((v, i) => [doc.from + (i + 0.5) * doc.stepMs, v == null ? null : v * scale]);

/**
 * Where a window begins to be worth drawing: a record younger than the span asked for fills the chart from its own
 * start, instead of two thirds of nothing. Null: as asked. Never under an hour, so a new record is not one fat minute.
 */
export function recordStart(w: { from: number; to: number; oldest: number | null }): number | null {
  if (w.oldest == null || w.oldest <= w.from + (w.to - w.from) * 0.05 || w.oldest >= w.to) return null;
  const at = Math.min(w.oldest, w.to - 3_600_000);
  return at > w.from ? at : null;
}

/** Mean and highest of what was measured, with when; null with nothing measured. */
export function statsOf(pts: readonly Pt[]): { mean: number; max: number; maxAt: number; min: number; minAt: number; last: number } | null {
  let n = 0, sum = 0, max = -Infinity, maxAt = 0, min = Infinity, minAt = 0, last = 0;
  for (const [t, v] of pts) {
    if (v == null) continue;
    n++; sum += v; last = v;
    if (v > max) { max = v; maxAt = t; }
    if (v < min) { min = v; minAt = t; }
  }
  return n ? { mean: sum / n, max, maxAt, min, minAt, last } : null;
}
