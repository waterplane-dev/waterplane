/** What the pages of the Backlog show, worked out from the items: search, chips, order, time headings, and the sentences of the bands. */
import { categoryLabel, estimateDollars, intentPaused, valueRank, type Intent, type ScheduleEntry } from "@waterplane/shared";
import {
  BY_AGENT, OUTCOME_NAME, groupOf, inRepo, openOf, rowVerb, when, type WaitingItem, type WaitingKind, type WaitingOutcome, type WaitingPlace,
} from "../../waiting/index.ts";
import { isRelayedLive } from "../../relayedRow.ts";
import type { SlotCheck } from "../../slotCheck.ts";
import type { SortKey } from "./placeLogic.ts";

export type RepoName = (cwd: string) => string;

const intentOf = (it: WaitingItem): Intent | null => (it.row?.subject.source === "intent" ? it.row.subject.intent : null);

// ── Search ───────────────────────────────────────────────────────────

/** The word a person would type for what it is. */
const KIND_WORD: Record<WaitingKind, string> = { // closed: `WaitingKind` is the app's own
  work: "", launch: "session", rule: "repeats schedule", sweep: "fan out repos", build: "build", check: "check", words: "message", peer: "other desktop", pace: "usage week",
};

/** Of its line only the reason it did not run: a search for "day" is not for everything that is a day old. */
const words = (it: WaitingItem, name: RepoName): string => [
  it.title, it.group === "notrun" ? it.line.slice(0, Math.max(0, it.line.lastIndexOf(", "))) : "", it.row?.fullText ?? "", it.backlog?.text ?? "", it.backlog?.label ?? intentOf(it)?.label ?? "", KIND_WORD[it.kind],
  it.backlog?.category ? categoryLabel(it.backlog.category) : "", it.peer?.peer ?? "", ...it.repos.map(name),
].join("\n").toLowerCase();

/** Every word typed is somewhere in it: its text, why it did not run, its kind or its repo. */
export function searched(items: readonly WaitingItem[], q: string, name: RepoName): readonly WaitingItem[] {
  const want = q.toLowerCase().split(/\s+/).filter(Boolean);
  return want.length ? items.filter((it) => { const has = words(it, name); return want.every((w) => has.includes(w)); }) : items;
}

// ── Value, cost, order ───────────────────────────────────────────────

export type ValueChip = "high" | "medium" | "low" | "none";
export const VALUE_CHIPS: readonly (readonly [ValueChip, string])[] = [["high", "high value"], ["medium", "medium"], ["low", "low"], ["none", "no value set"]];

const valueOf = (it: WaitingItem) => it.backlog?.value ?? intentOf(it)?.value;
const dollarsOf = (it: WaitingItem): number | null => estimateDollars(it.backlog?.estimate ?? intentOf(it)?.estimate) ?? null;
export const valueChip = (it: WaitingItem): ValueChip => valueOf(it) ?? "none";

export interface Chip { id: string; label: string; n: number }
/** The chips of a group: each number is the items its tap leaves. None when they could not tell anything apart. */
export function chipsOf(group: WaitingPlace, items: readonly WaitingItem[]): Chip[] {
  const all: Chip[] = group === "tap" ? VALUE_CHIPS.map(([id, label]) => ({ id, label, n: items.filter((it) => valueChip(it) === id).length }))
    : group === "finished" ? (Object.keys(OUTCOME_NAME) as WaitingOutcome[]).map((id) => ({ id, label: OUTCOME_NAME[id], n: items.filter((it) => it.outcome === id).length }))
      : [];
  const some = all.filter((c) => c.n);
  return some.length > 1 ? some : [];
}
export const chipped = (group: WaitingPlace, items: readonly WaitingItem[], chip: string | null): readonly WaitingItem[] =>
  !chip ? items : items.filter((it) => (group === "tap" ? valueChip(it) : it.outcome) === chip);

export const SORT_NAME: Record<SortKey, string> = { newest: "newest first", oldest: "oldest first", value: "highest value first", cheapest: "cheapest first" };
/** Fewer than this are seen at a glance. */
const SORT_FROM = 6;
/** The orders worth offering: by value or cost only when something here has one. Nothing for what is in the order it starts. */
export function sortsOf(group: WaitingPlace, items: readonly WaitingItem[]): SortKey[] {
  if (items.length < SORT_FROM || group === "self" || group === "repeats" || group === "running" || group === "unsent") return [];
  return ["newest", "oldest", ...(items.some(valueOf) ? ["value" as const] : []), ...(items.some((it) => dollarsOf(it) != null) ? ["cheapest" as const] : [])];
}
/** Newest first is the order the list comes in. One with no value, or no cost, goes last. */
export function sorted(items: readonly WaitingItem[], sort: SortKey): readonly WaitingItem[] {
  const value = (it: WaitingItem) => valueRank(valueOf(it));
  const cost = (it: WaitingItem) => dollarsOf(it) ?? Number.MAX_VALUE;
  switch (sort) {
    case "newest": return items;
    case "oldest": return [...items].sort((a, b) => a.at - b.at);
    case "value": return [...items].sort((a, b) => value(a) - value(b) || cost(a) - cost(b));
    case "cheapest": return [...items].sort((a, b) => cost(a) - cost(b) || value(a) - value(b));
  }
}

// ── Starts by itself: under what starts them ─────────────────────────

export interface Section { key: string; head: string; items: WaitingItem[]; /** The heading says what the line would. */ said: boolean }
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** "As soon as its repo is free", "When something else is ready", then one heading per start time. In the order they come. */
export function sectionsOf(items: readonly WaitingItem[], now: number, name: RepoName): Section[] {
  const out = new Map<string, Section>();
  const put = (key: string, head: string, said: boolean, it: WaitingItem) => {
    const s = out.get(key) ?? { key, head, items: [], said };
    s.said &&= said; // one row with more to say, and the section's rows show their lines
    s.items.push(it);
    out.set(key, s);
  };
  for (const it of items) {
    if (it.nextAt != null) { const at = capital(when(it.nextAt, now)); put(at, at, it.line.toLowerCase() === at.toLowerCase(), it); }
    else if (it.repo && it.line.replace(BY_AGENT, "") === `when ${name(it.repo)} is free`) put("repo", "As soon as its repo is free", !it.line.endsWith(BY_AGENT), it);
    else put("else", "When something else is ready", false, it);
  }
  const first = ["repo", "else"].flatMap((k) => out.get(k) ?? []);
  return [...first, ...[...out.values()].filter((s) => !first.includes(s))];
}

/** What "change the order" puts in order: every item of the one repo on screen that has no time, whatever its line says
 *  holds it (the budget, who posted it). The desktop starts them in this order. */
export const untimedWork = (items: readonly WaitingItem[]): WaitingItem[] => items.filter((it) => it.kind === "work" && it.nextAt == null);

/** Under each time heading, the sets of two or more that start together in one repo; a set whose times are minutes apart stands at its first. */
export function togetherIn(sections: readonly Section[], checks: readonly SlotCheck[]): Map<string, SlotCheck[]> {
  const out = new Map<string, SlotCheck[]>();
  for (const c of checks) {
    const s = sections.find((x) => x.items.some((it) => it.nextAt != null && c.ids.includes(it.id)));
    if (s) out.set(s.key, [...(out.get(s.key) ?? []), c]);
  }
  return out;
}

/** What has a time, as the week picture reads it: rules, and single items with a time of their own. */
export function weekEntries(items: readonly WaitingItem[]): ScheduleEntry[] {
  return items.flatMap((it) => {
    const i = intentOf(it);
    return i?.trigger.kind !== "at" ? [] : [{
      id: i.id, name: it.title, enabled: i.nextAt != null, rule: i.trigger.rule, createdAt: i.createdAt, nextAt: i.nextAt ?? null, graceMin: 0,
      action: { kind: "backlog", repoDir: i.cwd, text: it.title },
    }];
  });
}

// ── The repos to choose from ─────────────────────────────────────────

export interface RepoChoice { cwd: string; name: string; n: number }
/** What the picker's numbers count: what is open on the list (null), and on a page what is on it. */
export const countedOn = (items: readonly WaitingItem[], at: WaitingPlace | null): readonly WaitingItem[] =>
  at === null ? openOf(items) : at === "unsent" ? items : groupOf(items, at);
/** What a tap on a repo, or on "All repos" (null), shows. Only a repo's own page has also `aside`: what the list over all of them leaves out. */
export const tappedOn = (items: readonly WaitingItem[], aside: readonly WaitingItem[], at: WaitingPlace | null, repo: string | null): readonly WaitingItem[] =>
  countedOn(repo ? [...items, ...aside] : items, at).filter((it) => inRepo(it, repo));
/** Every repo with an item here, the most first; the one picked stays in it even when nothing is left. `n` is what its tap shows. */
export function repoChoices(items: readonly WaitingItem[], at: WaitingPlace | null, picked: string | null, name: RepoName, mark: (cwd: string) => string | undefined, aside: readonly WaitingItem[] = []): RepoChoice[] {
  const counted = countedOn(items, at), pool = at ? counted : items;
  const cwds = new Set([...pool.flatMap((it) => it.repos), ...(picked ? [picked] : [])]);
  const names = [...cwds].map(name), twice = (n: string) => names.indexOf(n) !== names.lastIndexOf(n);
  const shown = (cwd: string) => { const n = name(cwd), m = twice(n) && mark(cwd); return m ? `${n} · ${m}` : n; };
  return [...cwds].map((cwd) => ({ cwd, name: shown(cwd), n: tappedOn(items, aside, at, cwd).length }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

// ── The bands ────────────────────────────────────────────────────────

/** A heading's number. Where a search or a chip hides some of it, it says so: "1 of 7". */
export const shownOf = (shown: number, all: number): string => (shown < all ? `${shown} of ${all}` : String(all));

/** Why what is on this phone is still here: the worst of it first, and of how many that is true. */
export function unsentWords(items: readonly WaitingItem[], online: boolean): string {
  const failed = items.filter((it) => it.row?.state === "failed");
  const refused = failed.find((it) => it.line.startsWith("the desktop said no"));
  const one = items.length === 1;
  if (refused) {
    const no = failed.filter((it) => it.line.startsWith("the desktop said no")), rest = items.length - no.length;
    const why = one ? `${capital(refused.line)}.` : no.every((it) => it.line === refused.line) ? `${no.length} of them: ${refused.line}.` : `The desktop said no to ${no.length} of them.`;
    return rest && !online ? `${why} The ${rest === 1 ? "other goes" : "others go"} out when the desktop is back.` : why;
  }
  if (!online) return `${one ? "It goes" : "They go"} out when the desktop is back.`;
  if (failed.length) return failed.length < items.length ? `The desktop did not answer for ${failed.length}.` : "The desktop did not answer.";
  return one ? `${capital(items[0]!.line)}.` : "They wait for their turn.";
}

/** Repeating ones the switch does not hold: they go on while nothing else starts by itself. */
export const goesOn = (it: WaitingItem): boolean => {
  const i = intentOf(it);
  return it.group === "repeats" && !!i && !i.manual && !intentPaused(i) && !it.facts.switchedOff;
};
/** The band while starting by itself is switched off: `self` items start anyway (a time or files of their own), `on` repeating ones go on. */
export function autoOffWords(self: number, on: number): { head: string; rest: string } {
  const go = on ? ` ${on} that ${on === 1 ? "repeats goes" : "repeat go"} on.` : "";
  return self ? { head: "Starting by itself is switched off,", rest: ` except for what is listed below.${go}` }
    : on ? { head: "Starting by itself is switched off.", rest: go } : { head: "Nothing starts by itself:", rest: " switched off" };
}

/** It gave up, and the desktop would take the very same message again. */
export const triable = (it: WaitingItem): boolean => it.row?.state === "failed" && it.row.actions.some((a) => a.id === "sendNow" && !a.disabledReason);

/** Typed words that were not delivered, or whose session is closed, and that surely did not run: they can wait in their repo's backlog instead. */
export function backloggable(it: WaitingItem): boolean {
  const e = it.row?.subject.source === "queue" ? it.row.subject.entry : null;
  return !!e && it.group === "unsent" && !it.facts.mayHaveRun && (e.mode ?? "input") === "input" && e.kind !== "command" && !e.answer && !isRelayedLive(e)
    && (it.row!.state === "failed" || (e.status === "queued" && it.row!.blockReason === "sessionGone")) && !!e.cwd && !!e.text.trim();
}

/** What a row draws, so one that looks the same is not drawn again each time the clock moves on. */
export const rowSign = (it: WaitingItem): string =>
  [it.key, it.group, it.title, it.line, it.repos.join(), it.row?.attachText ?? "", it.facts.online, it.facts.asked ?? "", !!it.facts.refused, it.facts.again, it.facts.mayHaveRun,
    it.facts.question, it.facts.signedOut, it.facts.sessionOpen, it.facts.netStalled, it.facts.holderAsks ?? "",
    // The button itself: it also asks first while another agent is in the checkout, which nothing above shows.
    JSON.stringify(rowVerb(it))].join("\u0000");
