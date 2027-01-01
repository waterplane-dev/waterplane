/**
 * What the backlog feature holds: the backlog and the assessment of it, and their read hooks. One writer:
 * `actions.ts`, called by the handlers in `index.ts`, the sheets and App's `op.ack` (`onAssessAck`).
 */
import type { AssessRun, AssessScope, BacklogItem, RepoTarget } from "@waterplane/shared";
import { createStore, useStore } from "../../sdk";
import { LS } from "../../storage";
import type { TogetherAim } from "./togetherLogic";
import { loadSnap } from "../../localState";

/**
 * The host's `backlog.list`, as ONE value so a frame lands in one emit.
 *
 * `items`, `auto` and `snapAt` (when it was written) are **seeded from the last copy** (`waterplane.snap.backlog`,
 * written on every live list), so the list is there without a connection.
 *
 * `waiting` is deliberately NOT kept: it says why an item isn't running this second, and read back offline it would
 * state something that ended an hour ago.
 */
export interface BacklogState {
  items: BacklogItem[];
  auto: boolean;
  waiting: Record<string, string>;
  snapAt: number | null;
}

function seed(): BacklogState {
  const snap = loadSnap<{ items?: BacklogItem[]; auto?: boolean; at?: number }>(LS.snapBacklog, {});
  return {
    items: snap.items ?? [],
    auto: snap.auto ?? false,
    waiting: {},
    snapAt: snap.at ?? null,
  };
}

export const backlog = createStore<BacklogState>(seed());

/**
 * Each repo's newest assessment run, keyed by worktree path. Host-held and
 * pushed on every state change (`assess.state`), never derived here, and not
 * persisted — a proposal is a diff waiting for a person, and a stale copy is
 * the one thing that screen must never show.
 */
export const assessRuns = createStore<ReadonlyMap<string, AssessRun>>(new Map());
/** The repo an open assessment sheet is about. Cleared only by the sheet's own
 *  close — a route OVER it (the plan, the backlog cut) must come back to it. */
export const assessRepo = createStore<RepoTarget | null>(null);
/** The cut the sheet was opened WITH (the backlog's filtered rows), or null for
 *  the whole repo — held because *run again* has to carry it. Cleared with the
 *  sheet: a scope is the tap, not a setting. */
export const assessScope = createStore<string[] | null>(null);
/** **What `assessScope`'s ids ARE**, when the sheet was opened by a slot check
 *  (the backlog's *check these N*, the ask after a timed send) — so *run
 *  again* is a slot check too. Cleared with the sheet, with `assessScope`. */
export const assessSlot = createStore<AssessScope | null>(null);
/** **What the page of items that start together is about** (`TogetherSheet.tsx`): the group it was opened on and
 *  the item just added. Never the group as it is now, which the page reads off `backlog` on every render. */
export const togetherAim = createStore<(TogetherAim & { repo: RepoTarget }) | null>(null);
/** The ack id of the check that page asked for last: "asked for" is said of that tap, not of any assess op. */
export const togetherAsked = createStore<string | null>(null);
/** Assess ops sent and not yet acked (their ackIds); the sheet's `busy`. */
export const assessBusy = createStore<ReadonlySet<string>>(new Set());

/** The backlog as the host last said it — App's compose strip, the launcher's
 *  badges and the fire-nav read it through this. */
export function useBacklog(): BacklogState {
  return useStore(backlog);
}
