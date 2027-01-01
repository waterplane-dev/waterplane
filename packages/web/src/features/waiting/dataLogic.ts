/** The one reading of waiting work, without React or the core: what goes in, when it is worked out again, what is kept for a start without the desktop. */
import type { BacklogItem, Intent, SessionInfo, WeekBurnStatus } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox.ts";
import { waitingItems, type WaitingInput, type WaitingItem, type WaitingList, type WaitingPeerJob } from "../../waiting/index.ts";

/** How often the lines move with the clock. A message in flight shows after this long, so never slower. */
export const TICK_MS = 10_000;

/** Everything the list is made of, as read at one moment. */
export interface WaitingReading {
  now: number;
  online: boolean;
  outbox: readonly OutboxEntry[];
  blocked: NonNullable<WaitingInput["queueBlocked"]>;
  gone: readonly string[];
  intents: readonly Intent[];
  sessions: readonly SessionInfo[];
  backlog: readonly BacklogItem[];
  /** Names of repos change with the list of them. */
  repos: unknown;
  auto: boolean | null;
  dismissed: ReadonlyMap<string, number>;
  confirmedDone: ReadonlyMap<string, number>;
  pace: WeekBurnStatus | null;
  peerJobs: readonly WaitingPeerJob[];
  budgetUntil: number | null;
  cwdVisible: (cwd: string) => boolean;
  /** Changes only together with `cwdVisible`. */
  cwdHidden: (cwd: string) => boolean;
  deps: WaitingInput["deps"];
}

/** What a new list depends on. `deps` are left out: they are functions over the sessions, entries and repos already here. */
export const keyOf = (r: WaitingReading): readonly unknown[] => [
  r.outbox, r.blocked, r.gone.join("|"), r.intents, r.sessions, r.backlog, r.repos, r.auto, r.dismissed, r.confirmedDone, r.pace, r.peerJobs,
  r.budgetUntil, r.cwdVisible, r.online, Math.floor(r.now / TICK_MS),
];

const listOf = (r: WaitingReading): WaitingList => waitingItems({
  now: r.now, online: r.online, deps: r.deps, outbox: r.outbox, queueBlocked: r.blocked, goneLanes: new Set(r.gone),
  intents: r.intents, sessions: r.sessions, dismissed: r.dismissed, confirmedDone: r.confirmedDone,
  backlog: new Map(r.backlog.map((b) => [b.id, b])), peerJobs: r.peerJobs, pace: r.pace, auto: r.auto, budgetUntil: r.budgetUntil, cwdVisible: r.cwdVisible, cwdHidden: r.cwdHidden,
});

/** One list per change, however many read it: the same object comes back until something it is made of is different. */
export function sharedList(make: (r: WaitingReading) => WaitingList = listOf): (r: WaitingReading) => WaitingList {
  let last: { key: readonly unknown[]; list: WaitingList } | null = null;
  return (r) => {
    const key = keyOf(r);
    if (!last || key.some((v, i) => v !== last!.key[i])) last = { key, list: make(r) };
    return last.list;
  };
}

/** Settled work kept for a start without the desktop: the newest of it, beside all that is open. */
const KEEP_SETTLED = 60;
export function intentsToKeep(intents: readonly Intent[]): Intent[] {
  const settled = intents.filter((i) => i.settledAt).sort((a, b) => (b.settledAt ?? 0) - (a.settledAt ?? 0)).slice(0, KEEP_SETTLED);
  return [...intents.filter((i) => !i.settledAt), ...settled];
}

/** What the desktop said in this run; before it has said anything, what it said last time. */
export const intentsNow = (live: readonly Intent[], kept: readonly Intent[] | null, synced: boolean): readonly Intent[] =>
  live.length || synced ? live : kept ?? live;

/** What goes into the session a queued open makes, in the order it goes: the words it is opened with, then what was written for it. */
export const wordsFor = (list: WaitingList, createAck: string): WaitingItem[] => [...list.unsent, ...list.items].filter((it) => {
  const e = it.row?.subject.source === "queue" ? it.row.subject.entry : null;
  return !!e && (e.createAck === createAck || (e.ackId === createAck && e.op?.t === "session.create" && !!e.op.prompt));
}).sort((a, b) => a.order - b.order);
