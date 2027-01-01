/**
 * What the start page, a repo's row, a session's row and the composer say about waiting work, cut out of the Backlog's
 * one reading (`waitingWork.ts` `useWaitingList`) and never counted a second way. Every number here is the length of
 * the items its tap opens. Pure, node-tested.
 */
import {
  HORIZON_LABEL, horizonBucket, horizonWords, intentPaused, isRescuedOpen, type HorizonBucket, type Intent, type ScheduleHorizon,
} from "@waterplane/shared";
import { isBudgetHeld } from "../sendIntent.ts";
import { groupOf, openOf, type WaitingItem, type WaitingList } from "../waiting/index.ts";

type Items = readonly WaitingItem[];
/** Folder → the name the launcher lists it under (a branch copy is its repo); "" = none. */
export type RepoOf = (cwd: string) => string;

export const intentOf = (it: WaitingItem): Intent | null => (it.row?.subject.source === "intent" ? it.row.subject.intent : null);
const keysOf = (items: Items): string[] => items.map((it) => it.key);
/** What opens a cut of these; one of them opens on its own. */
export interface Cut { keys: string[]; label: string }

// ── A repo's row ─────────────────────────────────────────────────────

export interface RepoOpen {
  n: number;
  /** Of them, how many wait for the usage budget. */
  budget: number;
  /** All of them are in this one folder, so the list on it shows the same number; null = more than one, then `keys` is the cut. */
  cwd: string | null;
  keys: string[];
}

/** Each repo's open items, by the name it is listed under. One that is for several repos counts once in each. */
export function openByRepo(items: Items, repoOf: RepoOf, now: number): Map<string, RepoOpen> {
  const open = openOf(items);
  const byId = new Map(items.flatMap((it) => { const i = intentOf(it); return i ? [[i.id, i] as const] : []; }));
  const m = new Map<string, { its: WaitingItem[]; cwds: Set<string> }>();
  for (const it of open) {
    for (const cwd of it.repos) {
      const name = repoOf(cwd);
      if (!name) continue;
      const r = m.get(name) ?? { its: [], cwds: new Set<string>() };
      if (r.its[r.its.length - 1] !== it) r.its.push(it);
      r.cwds.add(cwd);
      m.set(name, r);
    }
  }
  const held = (it: WaitingItem) => { const i = intentOf(it); return !!i && isBudgetHeld(i, now, byId); };
  return new Map([...m].map(([name, { its, cwds }]) => [name, {
    n: its.length, budget: its.filter(held).length, cwd: cwds.size === 1 ? [...cwds][0]! : null, keys: keysOf(its),
  }]));
}

/** Words the app kept by itself and filed, that still wait for a person (R-queue-028), by repo. */
export function rescuedByRepo(list: WaitingList, repoOf: RepoOf): Map<string, string[]> {
  const m = new Map<string, string[]>();
  const put = (it: WaitingItem) => { const n = it.repo ? repoOf(it.repo) : ""; if (n) m.set(n, [...(m.get(n) ?? []), it.key]); };
  for (const it of list.unsent) {
    const e = it.row?.subject.source === "queue" ? it.row.subject.entry : null;
    if (e?.mode === "backlog" && e.rescued && e.status !== "failed") put(it);
  }
  for (const it of openOf(list.items)) {
    const i = intentOf(it);
    if (i && isRescuedOpen({ rescued: i.rescued, status: i.state, archived: i.archived })) put(it);
  }
  return m;
}

// ── What starts at a set time ────────────────────────────────────────

/** It starts at a time by itself: set for one, or coming back at one. What is paused, waits for a tap or is held by the switched-off setting does not. */
function timed(items: Items): { it: WaitingItem; i: Intent }[] {
  return [...groupOf(items, "self"), ...groupOf(items, "repeats")].flatMap((it) => {
    const i = intentOf(it);
    return i && i.trigger.kind === "at" && !intentPaused(i) && !it.facts.switchedOff ? [{ it, i }] : [];
  });
}
export const timedKeys = (items: Items): string[] => timed(items).map(({ it }) => it.key);

/** The chip over the repos, "1 in 24h · 2 more this week": its words, and exactly the items they count, under a title that names them. */
export function timedChip(items: Items, now: number): (Cut & { words: string; rest: number }) | null {
  const h: ScheduleHorizon = { soon: 0, day: 0, twoDay: 0, week: 0, later: 0, unarmed: 0, total: 0 };
  const at = new Map<HorizonBucket, string[]>();
  const all = timed(items);
  for (const { it, i } of all) {
    const b = horizonBucket(it.nextAt ?? i.nextAt, now); // `it.nextAt` minds the run hours
    h.total++; h[b]++;
    at.set(b, [...(at.get(b) ?? []), it.key]);
  }
  const words = horizonWords(h);
  if (!words) return null;
  // The words name the nearest one or two spans that hold something: those are the items.
  const named = (Object.keys(HORIZON_LABEL) as HorizonBucket[]).filter((b) => at.has(b) && (b !== "unarmed" || h.unarmed === h.total)).slice(0, 2);
  const keys = named.flatMap((b) => at.get(b)!);
  return { words, keys, label: "Next to start", rest: all.length - keys.length };
}

/** The soonest of them, for the Agents page. */
export function nextTimed(items: Items, now: number, most: number): WaitingItem[] {
  return timed(items).map(({ it }) => it).filter((it) => it.nextAt != null && it.nextAt > now).sort((a, b) => a.nextAt! - b.nextAt!).slice(0, most);
}

// ── A session's row ──────────────────────────────────────────────────

/** Prompts that start by themselves in an open session, at a time. `nextAt` null: no time is known yet. */
export interface SessionReplies { keys: string[]; nextAt: number | null }
export function repliesBySession(items: Items): Map<string, SessionReplies> {
  const m = new Map<string, SessionReplies>();
  for (const { it, i } of timed(items)) {
    if (i.target.kind !== "session") continue;
    const cur = m.get(i.target.sessionId) ?? { keys: [], nextAt: null };
    cur.keys.push(it.key);
    const at = it.nextAt ?? i.nextAt;
    if (at != null) cur.nextAt = cur.nextAt == null ? at : Math.min(cur.nextAt, at);
    m.set(i.target.sessionId, cur);
  }
  return m;
}
/** Does any of these sessions have one? */
export const anyReply = (ids: readonly string[], by: ReadonlyMap<string, SessionReplies>): boolean => ids.some((id) => by.has(id));

// ── The composer, the connection strip, the bar over the composer ────

export interface Badge { open: number; notRun: number; title: string }
/** The composer's Backlog key: what is open in this repo, and how much of it did not run, in numbers and in words. */
export function composerBadge(items: Items, cwd: string | null, where: string): Badge {
  const open = openOf(items, cwd).length, notRun = groupOf(items, "notrun", cwd).length;
  const at = cwd ? ` in ${where}` : "";
  return { open, notRun, title: open ? `Backlog: ${open} open${at}${notRun ? `, ${notRun} of them did not run` : ""}` : `Backlog: nothing open${at}` };
}

/** Messages of this phone that were given up on and that nobody has dealt with. */
export const notDelivered = (list: WaitingList): WaitingItem[] =>
  [...list.unsent, ...openOf(list.items)].filter((it) => it.kind === "words" && it.row?.state === "failed");

/** The ones of these queue entries the Backlog has an item for: a count over them is what its tap shows. */
export function onList<E extends { ackId: string }>(list: WaitingList, entries: readonly E[]): E[] {
  const ids = new Set([...list.unsent, ...list.items].filter((it) => it.kind === "words").map((it) => it.id));
  return entries.filter((e) => ids.has(e.ackId));
}

/** Messages put away with their words, and the files they name (ackIds): "try all again" leaves them where they are. */
export const putAwayWords = (list: WaitingList): ReadonlySet<string> =>
  new Set(list.items.filter((it) => it.kind === "words" && it.putAway).flatMap((it) => [it.id, ...it.files.map((f) => f.id)]));

/** Where "N not sent yet" leads: one opens by itself, more are the group itself. Never a list of keys: a corrected message has a new one. */
export const unsentDoor = (list: WaitingList): { item: string } | { group: "unsent" } =>
  list.unsent.length === 1 ? { item: list.unsent[0]!.key } : { group: "unsent" };
