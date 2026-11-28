import { createView } from "../sdk/store.ts";
import type { LinkSnapshot, Section } from "./linkTypes";

/**
 * The store's change bus: which sections are dirty, who is listening, and the
 * one `emit`. A LEAF, so the slices that invalidate and emit (status, pulse,
 * sync, log, ops) import it instead of `linkStore`, which reads every one of
 * them to build the snapshot — the two directions used to be one import cycle.
 *
 * The listeners and the cached snapshot are one `createView` (`sdk/store.ts`).
 * The snapshot builder is HANDED in by `linkStore` at its import
 * (`setSnapshotBuilder`). A subscriber can only come through `linkStore`, so
 * whenever the view has anybody to tell, the builder is set.
 */

export const dirty = new Set<Section>();

/**
 * Mark a section changed. The next `linkSnapshot()` rebuilds that section and
 * the top-level object; everything else keeps the object it already had.
 *
 * The previous snapshot is deliberately KEPT here rather than cleared — it is
 * what the rebuild copies the untouched sections out of, and dropping it is how
 * a memoization like this quietly stops memoizing anything while still looking
 * correct.
 */
export function invalidate(...s: Section[]): void {
  for (const x of s) dirty.add(x);
}

let build: (() => LinkSnapshot) | null = null;

/** `linkStore`'s one call, at its import: how the view gets a snapshot. */
export function setSnapshotBuilder(fn: () => LinkSnapshot): void {
  build = fn;
}

export const linkView = createView<LinkSnapshot>(() => (build as () => LinkSnapshot)());

export function emit(): void {
  if (!build) return;
  try { linkView.touch(); } catch { /* a subscriber's throw never reaches the slice that emitted */ }
}
