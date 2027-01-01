/**
 * The start page cut down to one repo (R-tabs-029): its tabs only, and the box above them starts there. The repo's KEY
 * (`SessionTab.repo`), or null for every tab. Kept while a session or a sheet covers the page, not over a reload.
 * One writer: `setRepoCut`.
 */
import { createStore } from "../../sdk/store.ts";

export const repoCut = createStore<string | null>(null);
export function setRepoCut(repo: string | null): void { repoCut.set(repo); }

/** How far a row must be pulled before letting go counts. */
export const SWIPE_AT = 72;
/** A row follows the finger no further than this: the words in the gap are read by then. */
export const SWIPE_MAX = 150;
const SLOP = 10;

/** Is this movement a pull to the side, a scroll, or not yet either? A slanted one is a scroll: the list moves far more often. */
export function pullKind(dx: number, dy: number): "side" | "scroll" | null {
  if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.5 ? "side" : "scroll";
}

export type PullAct = "only" | "all" | "cockpit";
/** What letting go of a row pulled that way does, or null for nothing: right keeps its repo's tabs, and right again
 *  brings every tab back; left shows it in Cockpit. */
export function pullDoes(dx: number, rowRepo: string, cut: string | null): PullAct | null {
  if (dx > 0 && cut !== null) return "all";
  return dx === 0 || !rowRepo ? null : dx > 0 ? "only" : "cockpit";
}
export function pullWords(act: PullAct, shown: string): string {
  switch (act) { // closed: `pullDoes` makes them
    case "only": return `only ${shown}`;
    case "all": return "all tabs";
    case "cockpit": return "show in Cockpit";
  }
}
