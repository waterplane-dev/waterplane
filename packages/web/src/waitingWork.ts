/**
 * The doors of waiting work, as top-level state: a feature never imports another, so what one of them offers the
 * others comes through here. No React.
 *
 * - **`openWaiting`** opens the Backlog screen (`features/waiting`, overlay id `waiting`): the whole list, one group,
 *   one repo, exactly the items a count named, or one item. The one door for anything that shows waiting work; the
 *   others here (`openBacklogCut`, `openSchedules`, …) are this one with its words filled in.
 * - **`useWaitingList`** is that screen's one reading, for every number about waiting work outside it: a count made any
 *   other way could contradict the list (`tools/waitingcounts.test.mjs`).
 * - **`goThrough`** is the backlog feature's "ask Claude to go through these", for a link on that screen.
 */
import type { RepoTarget } from "@waterplane/shared";
import { notDelivered } from "./core/waitingCounts";
import { createStore } from "./sdk";
import { isCreateOp, isEditableEntry } from "./outbox";
import { parseHash, setWaitingCarrier, waitingAlias, waitingShown, type Overlay, type WaitingHash } from "./routing";
import type { WaitingItem, WaitingList, WaitingPlace } from "./waiting";

// ── The Backlog screen ───────────────────────────────────────────────

/** What a door wants shown. `item` (key or id) wins over `keys`, `keys` over `group`; nothing = the whole list. */
export interface WaitingAim {
  /** A group, or `unsent`: what is still on this phone. */
  group?: WaitingPlace;
  /** Only this repo's (its folder). */
  repo?: string;
  /** Exactly these items (keys or ids), under `label`: a count is a filter. One of them opens its own page. */
  keys?: readonly string[];
  label?: string;
  item?: string;
}
const screen = createStore<((aim: WaitingAim) => void) | null>(null);
/** `features/waiting` hands in its opener at load. */
export function registerWaitingScreen(open: (aim: WaitingAim) => void): void { screen.set(() => open); }

export function openWaiting(aim: WaitingAim = {}): void { screen.get()?.(aim); }

/** An old id (`activity`, `queue`, `backlog`, `schedule`) opened by name: where it lands on the one list. False = not one of them. */
export function openOldWaiting(o: Overlay): boolean {
  const to = waitingAlias(o);
  if (to) openWaiting(to.group ? { group: to.group } : {});
  return !!to;
}

/** A repo's items; with `ids`, exactly those, under `label`. */
export function openBacklogCut(cwd: string, ids?: string[], label?: string): void {
  openWaiting(ids?.length ? { repo: cwd, keys: ids, label: label ?? `${ids.length} items` } : { repo: cwd });
}
/** The list on a repo (the session's, the composer's), or on all of them. */
export function openBacklogIn(cwd: string | null | undefined): void { openWaiting(cwd ? { repo: cwd } : {}); }

/** Everything that starts by itself. */
export function openSchedules(): void { openWaiting({ group: "self" }); }
/** Exactly these, whatever starts them. */
export function openScheduleCut(ids: string[], label: string, repoDir?: string): void {
  openWaiting({ keys: ids, label, ...(repoDir ? { repo: repoDir } : {}) });
}

// ── The one reading ──────────────────────────────────────────────────

const NOTHING: WaitingList = { items: [], unsent: [], aside: [], hidden: 0, elsewhere: 0 };
/** `use` re-draws with the list; `now` is for a handler or an effect. */
export interface WaitingReading { use: () => WaitingList; now: () => WaitingList }
const reading = createStore<WaitingReading>({ use: () => NOTHING, now: () => NOTHING });
/** `features/waiting` hands in its own at load, before anything is drawn. */
export function registerWaitingReading(r: WaitingReading): void { reading.set(r); }

export function useWaitingList(): WaitingList { return reading.get().use(); }
export const waitingListNow = (): WaitingList => reading.get().now();
/** The messages that were not delivered, for a feature's screen (a feature may not import core/). */
export const useNotDelivered = (): WaitingItem[] => notDelivered(useWaitingList());

/** The page with what is not sent yet is on screen: what goes wrong with a message is read there already. */
export const onUnsentPage = (o: Overlay | string | null): boolean => o === "waiting" && waitingShown()?.page === "unsent";

/** What the send queue answers about its own entries, for the list's core (`waiting/`), which imports neither. */
export const queueWords = { isEditableEntry, isCreateOp };
/** The group and the repo in this page's address; null: the address is another screen's. */
export function placeInAddress(): WaitingHash | null { const h = parseHash(); return h.overlay === "waiting" ? h.waiting ?? {} : null; }
/** Who says what the address carries while the screen is open. */
export const carryPlace: (say: () => WaitingHash) => void = setWaitingCarrier;

/** Where a repo's "go through these" stands: nothing going, running now, suggestions nobody has decided on, or a run that came to nothing. */
export type GoThroughState = "none" | "running" | "undecided" | "failed";
export interface GoThroughDoor {
  /** Repo folder → its state; absent = none. */
  states: () => ReadonlyMap<string, GoThroughState>;
  /** Start one over exactly these ids. False: not sent, and it said why. */
  ask: (repo: RepoTarget, ids: string[]) => boolean;
  /** Open what it found, is finding, or why it failed: asking again is a tap there. */
  see: (repo: RepoTarget) => void;
}
/** Set by `features/backlog`; a new object whenever a state changed, so a reader re-draws. */
export const goThrough = createStore<GoThroughDoor | null>(null);
