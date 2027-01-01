/**
 * The counts, as the items behind them: a number on a control is `.length` of exactly what its tap
 * shows, so the two can never differ.
 */
import type { BacklogItem } from "@waterplane/shared";
import { assessableInCut } from "../backlogFilter.ts";
import { OPEN_GROUPS } from "./group.ts";
import type { WaitingGroup, WaitingItem } from "./types.ts";

const OPEN: ReadonlySet<string> = new Set(OPEN_GROUPS);
const isOpen = (it: WaitingItem): boolean => OPEN.has(it.group);
export const inRepo = (it: WaitingItem, repo?: string | null): boolean => !repo || it.repos.includes(repo);

/** Did not run + Waits for your tap + Running + Starts by itself + Repeats, always. */
export const openOf = (items: readonly WaitingItem[], repo?: string | null): WaitingItem[] => items.filter((it) => isOpen(it) && inRepo(it, repo));

export const groupOf = (items: readonly WaitingItem[], group: WaitingGroup, repo?: string | null): WaitingItem[] =>
  items.filter((it) => it.group === group && inRepo(it, repo));

/** What is not shown and why, open items only: in repos the person hides, or outside the one repo the start page is set to. */
export function asideCounts(aside: readonly WaitingItem[], cwdHidden: (cwd: string) => boolean = () => true): { hidden: number; elsewhere: number } {
  const open = openOf(aside), hidden = open.filter((it) => it.repos.every(cwdHidden)).length;
  return { hidden, elsewhere: open.length - hidden };
}

export interface WaitingCut { keys: readonly string[]; label: string }

/** The items a door named, in the list's order, and how many of them are no longer there. A key may be an id. */
export function cutOf(items: readonly WaitingItem[], cut: WaitingCut): { items: WaitingItem[]; gone: number; label: string } {
  const keys = new Set(cut.keys);
  const shown = items.filter((it) => keys.has(it.key) || keys.has(it.id));
  const found = new Set(shown.flatMap((it) => [it.key, it.id]));
  return { items: shown, gone: [...keys].filter((k) => !found.has(k)).length, label: cut.label };
}

/** "Ask Claude to go through N items": what waits and what did not run, exactly the ids that are sent, so N is their number. */
export function goThroughIds(items: readonly WaitingItem[], repo?: string | null): string[] {
  const rows = openOf(items, repo).filter((it) => it.kind === "work" && it.group !== "running").map((it) => it.backlog);
  return assessableInCut(rows.filter((b): b is BacklogItem => !!b));
}
