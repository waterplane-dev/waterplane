/**
 * The chips over the open tabs: what each keeps, and what its number counts. Pure (node-tested).
 *
 * Two groups: what a tab is DOING (one state per tab, `sessionStatus`) and what it IS (a star, a flag, a fan-out, a
 * pinned file). Several in one group add up, the groups cut each other: "working" and "waiting" with "starred" is every
 * starred tab in either state. A chip counts what a tap on it alone would leave of its group, under the other group as
 * it is set, so the number and the rows are one rule (`keeps`).
 */
import type { StripTab } from "../../sessionTabs.ts";

export type TabFilter = "coding" | "wait" | "blocked" | "done" | "exited" | "starred" | "flagged" | "fanout" | "file";
type Group = "doing" | "is";
interface Def { group: Group; /** On the chip. */ label: string; /** In "3 of 20 …". */ words: string; keeps(x: StripTab): boolean }

const doing = (status: string, label: string, words = label): Def => ({ group: "doing", label, words, keeps: (x) => x.kind === "session" && x.tab.status === status });
/** In the order they stand. */
const DEFS: Record<TabFilter, Def> = {
  coding: doing("coding", "working"),
  wait: doing("wait", "waiting", "waiting for your answer"),
  blocked: doing("blocked", "blocked"),
  done: doing("done", "idle"),
  exited: doing("exited", "exited"),
  starred: { group: "is", label: "starred", words: "starred", keeps: (x) => x.kind === "session" && !!x.tab.starred },
  flagged: { group: "is", label: "flagged", words: "flagged for follow up", keeps: (x) => x.kind === "session" && !!x.tab.flagBy },
  fanout: { group: "is", label: "fan-out", words: "from a fan-out", keeps: (x) => x.kind === "session" && !!x.tab.fanout },
  file: { group: "is", label: "files", words: "pinned files", keeps: (x) => x.kind === "file" },
};
export const TAB_FILTERS = Object.keys(DEFS) as TabFilter[];

function passes(x: StripTab, on: readonly TabFilter[], group: Group): boolean {
  const mine = on.filter((k) => DEFS[k].group === group);
  return !mine.length || mine.some((k) => DEFS[k].keeps(x));
}
export const filterTabs = (list: readonly StripTab[], on: readonly TabFilter[]): StripTab[] =>
  list.filter((x) => passes(x, on, "doing") && passes(x, on, "is"));

export interface TabChip { key: TabFilter; label: string; count: number; on: boolean }
/** `all`: the tabs a chip is worth having for (it stays while its count is 0 under the other filters, so none jumps
 *  away under a finger); `found`: those the typed words leave, which is what is counted. */
export function tabChips(all: readonly StripTab[], found: readonly StripTab[], on: readonly TabFilter[]): TabChip[] {
  return TAB_FILTERS.filter((k) => on.includes(k) || all.some(DEFS[k].keeps)).map((key) => {
    const d = DEFS[key], other: Group = d.group === "doing" ? "is" : "doing";
    return { key, label: d.label, count: found.filter((x) => d.keeps(x) && passes(x, on, other)).length, on: on.includes(key) };
  });
}
export const toggleFilter = (on: readonly TabFilter[], key: TabFilter): TabFilter[] =>
  on.includes(key) ? on.filter((k) => k !== key) : TAB_FILTERS.filter((k) => k === key || on.includes(k));

/** " · working or waiting for your answer · starred", or "" with no chip on. */
export function filterWords(on: readonly TabFilter[]): string {
  return (["doing", "is"] as const).map((g) => on.filter((k) => DEFS[k].group === g).map((k) => DEFS[k].words).join(" or "))
    .filter(Boolean).map((w) => ` · ${w}`).join("");
}
