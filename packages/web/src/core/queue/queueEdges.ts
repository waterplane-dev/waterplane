/**
 * The pure half of the queue hook's EDGES (`useQueue.ts`): what each socket-status, session-list
 * and mount edge decides, handed the values the hook read at that moment (refs read by the hook,
 * never captured here).
 *
 * - `holdWallOf` — why a `holdUntilIdle` row cannot be forced out by a tap.
 * - `drainStep` — the reconnect drain's state machine (does THIS status change drain?).
 * - `rollbackStuck` — the socket went away with rows `pending`: put them back, attempt rolled back.
 * - `requeueOnMount` — the previous tab's `pending` rows, put back, plus the strict orphan sweep.
 * - `laneSweep` — busy lanes, budget-held lanes, busy serial repos and whether a lane FREED.
 *
 * Timers and ack deadlines stay in the hook: `rollbackStuck` only NAMES the rows whose ack timers
 * the hook must clear, before it writes the list this returns.
 *
 *     node --test packages/web/src/core/queue/queueEdges.test.mjs
 */
import { busySerialGroups, laneBusy, sessionWall, type SerialWatch, type SessionInfo } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox";
import type { BackendList } from "../../backendCaps.ts";
import { laneStateOf, serialStates } from "./serialStates.ts";
import { budgetHeldLaneSet, budgetReleased } from "./logic.ts";
import { reconcileOrphans } from "./orphans.ts";

/**
 * A row typed while the link was down and not released yet — what the reconnect question is
 * about (`parkedSends`, the drain, the relay claim's "about to ask").
 */
export const isParked = (e: OutboxEntry): boolean => e.status === "queued" && !!e.offline && !e.armed;

/**
 * Why a `holdUntilIdle` entry cannot be forced out RIGHT NOW — or null when
 * an explicit tap may drop the park and send.
 *
 * "Hold until idle" is one flag over four different facts (`laneBusy`), and
 * only three of them survive a decision made by a person. A turn in flight is
 * the ordinary case: typing into a working session is normal, which is why
 * every un-held entry does exactly that — so "send this one now" must beat the
 * park, the same way it already beats `serial` and the retry backoff. The
 * other three are not a wait, they are a WALL: prose delivered into an open
 * question box goes into the box (it neither runs nor answers), and one
 * delivered into a limit-blocked session is typed at a menu. Those keep the
 * hold and get named instead, because "nothing happened" is the one answer a
 * tap must never give.
 */
export function holdWallOf(sessions: readonly SessionInfo[], backends: BackendList | undefined, sessionId: string): string | null {
  const s = sessions.find((x) => x.id === sessionId);
  if (!s) return null; // no session to be parked against — attempt it and let the ack say why
  // The same three walls `laneBusy`, `sessionBlocker` and `autoFireBlocker`
  // ask about (`shared/queue.ts`'s `sessionWall`) rather than a fourth copy
  // of the ladder. `sessionBusy` is deliberately dropped: a busy TURN is not
  // a wall here — an explicit send types into one, which is the whole point
  // of "send now" beating the park.
  // `turnActive` dropped on purpose (above); `laneStateOf` carries whether a trust box waits for a person.
  const wall = sessionWall({ ...laneStateOf(s, backends), turnActive: undefined });
  if (wall === "limit") return "blocked on a usage limit — it goes out at the reset";
  if (wall === "auth") return "that session is signed out — it goes out once you sign in there";
  if (wall === "net") return "the desktop is retrying that session's last turn after a network error — it goes out once that gets through";
  if (wall === "awaitingAnswer") {
    return s.awaitingInput
      ? "a dialog is open in that session — answer it first"
      : "a question is on screen in that session — answer it first";
  }
  return null;
}

/**
 * One step of the reconnect drain, on every run of its effect (`[status, relayHeld]`).
 *
 * `seen` is the status the drain last saw (null before the first run), `deferred` whether an
 * open edge arrived while the background relay held the queue. Returns the next two, whether
 * the relay's sent-count must be cleared (the link dropped after an open: a new story, which
 * must not inherit the last question's count) and whether the drain RUNS now.
 *
 * It runs on the edge INTO `open`, or — once — when the relay gate opens after such an edge
 * was deferred; never on a re-run with nothing new, so a visible/resume claim never asks the
 * reconnect question a second time.
 */
export function drainStep(
  seen: string | null, deferred: boolean, status: string, relayHeld: boolean,
): { seen: string; deferred: boolean; clearRelaySent: boolean; run: boolean } {
  const edge = seen !== status;
  const clearRelaySent = seen === "open" && status !== "open";
  if (status !== "open") return { seen: status, deferred: false, clearRelaySent, run: false };
  if (relayHeld) return { seen: status, deferred: edge ? true : deferred, clearRelaySent, run: false };
  if (!edge && !deferred) return { seen: status, deferred, clearRelaySent, run: false };
  return { seen: status, deferred: false, clearRelaySent, run: true };
}

/**
 * The socket went away with sends still `pending` (uploads excepted — they do not travel over
 * the socket). Put them back NOW with the attempt rolled back and NO backoff: the socket going
 * away is not this entry failing, and the reconnect flush is the moment it should go out.
 * Returns the ackIds whose ack timers the hook must clear first, and the next list; null when
 * nothing was stuck (no write).
 *
 * Safe because the re-send carries the SAME ackId: if the host did receive it and is
 * mid-delivery, the retry joins that delivery or is re-acked from the ledger — never typed twice.
 */
export function rollbackStuck(list: readonly OutboxEntry[]): { ids: string[]; list: OutboxEntry[] } | null {
  const stuck = list.filter((e) => e.status === "pending" && e.mode !== "upload");
  if (!stuck.length) return null;
  const ids = new Set(stuck.map((e) => e.ackId));
  return {
    ids: stuck.map((e) => e.ackId),
    list: list.map((e) => ids.has(e.ackId)
      // Deliberately NO backoff: the socket going away is not this entry
      // failing, and the reconnect flush is the moment it should go out.
      ? { ...e, status: "queued" as const, attempts: Math.max(0, (e.attempts ?? 1) - 1), retryAt: undefined, waitReason: undefined }
      : e),
  };
}

/**
 * Mount: an entry the previous tab left `pending` was written to a socket we no longer have, so
 * its receipt can never arrive. It is NOT lost — back in the queue (attempts kept: the host
 * de-dupes on ackId, so a re-send that already landed is re-ACKed, not retyped). Then the strict
 * orphan sweep (`orphans.ts`): no session and no launch is known yet, so a parked chain is not
 * spared. `orphaned` is how many rows that failed (the hook notes each as a failed send).
 */
export function requeueOnMount(list: readonly OutboxEntry[]): { list: OutboxEntry[]; orphaned: number } {
  const next = list.map((e) => e.status === "pending" ? { ...e, status: "queued" as const, retryAt: undefined, waitReason: undefined } : e);
  const swept = reconcileOrphans(next, new Set(), new Set());
  return { list: swept.keep, orphaned: swept.orphaned.length };
}

/**
 * The lane sets the flusher consults, recomputed on a session-list (or backend-list) change, and
 * whether that change should flush.
 *
 * - `busyLanes` — sessions `laneBusy` says cannot take a held prompt now (mid-turn, a question
 *   or dialog up, a usage limit) — only `holdUntilIdle` entries care.
 * - `budgetHeld` / `released` — sessions over their own budget now, and whether any lane was
 *   released since `prevBudgetHeld` (over → ok flushes, like busy → free).
 * - `serialBusy` / `watches` — the same facts folded up to the REPO (`busySerialGroups`), with
 *   the startup watches that cover a session that has run no turn yet.
 * - `busy` / `finished` — the next busy-per-session map (sessions that are gone are forgotten,
 *   so it cannot grow for the tab's lifetime) and whether any lane went busy → FREE. Flushing on
 *   that edge only: a working session emits many updates, and a flush on each buys nothing.
 */
export function laneSweep(
  sessions: readonly SessionInfo[], backends: BackendList | undefined,
  prevBudgetHeld: ReadonlySet<string>, watches: readonly SerialWatch[], prevBusy: ReadonlyMap<string, boolean>, now: number,
): {
  busyLanes: Set<string>; budgetHeld: Set<string>; released: boolean;
  serialBusy: Set<string>; watches: SerialWatch[]; busy: Map<string, boolean>; finished: boolean;
} {
  const busyNow = (s: SessionInfo) => laneBusy(laneStateOf(s, backends));
  const busyLanes = new Set(sessions.filter(busyNow).map((s) => s.id));
  const budgetHeld = budgetHeldLaneSet(sessions);
  const released = budgetReleased(prevBudgetHeld, budgetHeld);
  const g = busySerialGroups(serialStates(sessions, backends), watches, now);
  let finished = false;
  const busy = new Map(prevBusy);
  for (const s of sessions) {
    const b = busyNow(s);
    if (busy.get(s.id) && !b) finished = true;
    busy.set(s.id, b);
  }
  // Forget sessions that are gone, so the map can't grow for the tab's lifetime.
  const live = new Set(sessions.map((s) => s.id));
  for (const id of busy.keys()) if (!live.has(id)) busy.delete(id);
  return { busyLanes, budgetHeld, released, serialBusy: g.busy, watches: g.watches, busy, finished };
}
