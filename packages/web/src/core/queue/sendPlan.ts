/**
 * The flusher's pure decisions (`send.ts`): how a whole queue is released
 * before a flush, how one lane is released, how a spent attempts ladder becomes
 * the next round, and the sentence a flush that sent nothing says.
 *
 * Each takes the list the caller read from `outboxRef.current` at the moment
 * the old inline code read it, and returns the next list (or a sentence);
 * the WRITE, the toast and the flush stay in `send.ts`, in the same order.
 * No React, no socket, no storage — `sendPlan.test.mjs` runs it under `node --test`.
 */
import { queueIdleReason, roundDelay, type BlockedEntry, type SessionInfo } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox";
import type { BackendList } from "../../backendCaps.ts";
import { serialTextFor } from "./serialStates.ts";
import { requeue } from "./logic.ts";

const NO_ANSWER = "the desktop hasn't answered yet";

/**
 * `flushOutbox(true)`'s release: every queued entry armed, its park gone.
 *
 * The park goes too — "send everything queued" is the same decision
 * `sendQueuedNow` makes, taken over the whole queue — except for a lane
 * sitting behind a wall a delivery would be typed into (`holdWall`): those
 * keep their hold and stay in the queue, so the sheet still explains them
 * instead of a prompt landing in a question box.
 */
export function armAllQueued(list: readonly OutboxEntry[], holdWall: (sessionId: string) => string | null): OutboxEntry[] {
  return list.map((e) => e.status === "queued"
    ? { ...e, armed: true, retryAt: undefined, waitReason: undefined,
        // A `pendingCreate` entry is the exception: its lane is a session
        // that does not exist yet, so its park is not a wait it is serving
        // now — it is the flag it needs AFTER `bindPendingSession` points it
        // at a real id (see `selectSendable`). Stripping it here would let a
        // prompt queued behind an open be typed while the CLI is still
        // starting up.
        holdUntilIdle: e.holdUntilIdle && (e.pendingCreate || holdWall(e.sessionId)) ? true : undefined }
    : e);
}

/**
 * `nextRound`'s rows: a whole attempts ladder spent with nobody ever answering
 * — so wait longer and try the lot again. Not a failure; a `failed` row is
 * left exactly as it is.
 *
 * A ladder can also be spent on ANSWERS: the desktop said each time why it
 * typed nothing (`wire.ts` keeps that as `waitReason`). Its last reason stays
 * on the row; only a row with none says nobody answered.
 *
 * The attempts counter resets (the next round is a fresh ladder) while
 * `tries` and `round` do not, so the wait grows 5 → 10 → 20 → 30 minutes and
 * stays there, for ever.
 */
export function nextRoundRows(list: readonly OutboxEntry[], ackId: string, now: number): OutboxEntry[] {
  return list.map((x) => {
    if (x.ackId !== ackId || x.status === "failed") return x;
    const round = (x.round ?? 0) + 1;
    const wait = roundDelay(round);
    return {
      ...x,
      status: "queued" as const,
      attempts: 0,
      round,
      retryAt: now + wait,
      waitReason: x.waitReason ?? NO_ANSWER,
    };
  });
}

/** One attempt whose receipt never came: back in the queue, and whatever the
 *  desktop said about an EARLIER attempt goes — this one it did not answer.
 *  `wasted` (the socket was gone) proves nothing new, so the reason stays. */
export function ackTimeoutRows(list: readonly OutboxEntry[], ackId: string, wasted: boolean): OutboxEntry[] {
  return list.map((x) => x.ackId === ackId
    ? { ...requeue(x, wasted), ...(wasted ? {} : { waitReason: undefined }) }
    : x);
}

/** Said once, on the FIRST round only. The point of the long backoff is that
 *  nobody has to watch it; a toast every five minutes would undo that, and
 *  the queue bar carries the countdown for anyone who does look.
 *  `e` is the row as it stands AFTER `nextRoundRows` was written. */
export function nextRoundToast(e: OutboxEntry | undefined): string | null {
  if (e && (e.round ?? 0) === 1) {
    const why = e.waitReason && e.waitReason !== NO_ANSWER ? e.waitReason : "the desktop hasn't confirmed yet";
    return `still sending — ${why}. Retrying in ${Math.round(roundDelay(1) / 60000)} min; your text is safe.`;
  }
  return null;
}

/**
 * `armLane`'s rows: everything already queued for ONE session released.
 * Null when nothing in that lane was parked (no write, no toast); otherwise
 * the next list and how many were parked, for the sentence.
 */
export function armLaneRows(list: readonly OutboxEntry[], sessionId: string): { rows: OutboxEntry[]; parked: number } | null {
  const parked = list.filter((e) => e.sessionId === sessionId && e.status === "queued" && !e.armed);
  if (!parked.length) return null;
  return {
    rows: list.map((e) => e.sessionId === sessionId && e.status === "queued" ? { ...e, armed: true } : e),
    parked: parked.length,
  };
}

export function armLaneToast(parked: number): string {
  return `sending ${parked} earlier queued message${parked > 1 ? "s" : ""} first`;
}

/**
 * The sentence a flush leaves in `flushIdleReason` (null when something went
 * out). `list` is the queue as it stands AFTER the send loop's writes;
 * `blocked` the ladder's refusals plus the user's switches, in queue order.
 */
export function flushIdleSentence(
  sent: number,
  blocked: readonly BlockedEntry[],
  list: readonly OutboxEntry[],
  sessions: readonly SessionInfo[],
  backends: BackendList | undefined,
): string | null {
  return sent
    ? null
    : queueIdleReason(blocked, {
        online: true,
        queued: list.filter((e) => e.status === "queued").length,
        serialText: (() => {
          const b = blocked.find((x) => x.reason === "serial");
          const e = b && list.find((x) => x.ackId === b.ackId);
          return e?.serial ? serialTextFor(e.serial, sessions, backends) : undefined;
        })(),
      });
}
