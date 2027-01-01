/**
 * Where a queue row IS — one reading for every screen that draws one.
 *
 * Before this, each reader spelled the phase itself from `status` and a
 * hand-picked set of `failState`s, and they drifted inside one sheet: the queue
 * sheet counted `stale`/`refused` rows into "try N again" while the tap
 * revived only rows with no recorded verdict (a count that was not its
 * filter), and it labelled a row the desktop was still confirming "not
 * delivered" while the strip and Activity called it confirming
 * (design review 2026-10-30 W3). Every reader now asks here;
 * `phase.test.mjs` ratchets a hand comparison anywhere else.
 *
 * Pure and type-only on its imports so node tests it directly.
 */
import type { OutboxEntry } from "../../outbox";   // type-only: erased before node sees it
import { LOST_LEDGER_REFUSAL, RELAY_STALE_REFUSAL } from "@waterplane/shared";
import { hostStillConfirming } from "../../sendConfirm.ts";

export type RowPhase =
  /** queued, nothing in its way but the link or its lane */
  | "waiting"
  /** queued, counting down a backoff between two delivery attempts */
  | "retrying"
  /** on the wire right now */
  | "sending"
  /** typed; the desktop is still asking whether it ran (`sendConfirm.ts`) */
  | "confirming"
  /** given up, provably un-run: a re-send with the same ackId is safe */
  | "failed-retryable"
  /** the words may already be in that session (`unconfirmed` after the
   *  window, `unsubmitted`): only a person looking can tell — a re-send could
   *  run them twice */
  | "failed-unknown"
  /** the desktop recorded a no (`stale`, `refused`): the same ackId is only
   *  ever refused again, so the way out is a rewrite */
  | "failed-final";

/**
 * May this row go back in the queue as it is — same ackId, same words?
 *
 * Only a failure with no recorded verdict. `unconfirmed`/`unsubmitted` say the
 * text may already be in that session, so a re-send is how a prompt runs
 * twice; `stale`/`refused` are a no the desktop REMEMBERS by ackId, so a
 * re-send comes straight back red. The bulk "try N again" counts this and
 * revives this — one predicate, so the number is the cut.
 */
export function revivable(e: OutboxEntry): boolean {
  return e.status === "failed" && (!e.failState || e.failState === "other");
}

/** A failed row whose words may already sit in that session — still being
 *  confirmed or not. Re-sending it is a person's decision, one at a time. */
export function mayBeInSession(e: OutboxEntry): boolean {
  return e.status === "failed" && (e.failState === "unconfirmed" || e.failState === "unsubmitted");
}

/** Host refusals whose own words say the prompt MAY already have run: the ledger forgot, so the
 *  "no" is about this attempt, not about the words. They arrive as `op.ack` `ok:false` and are
 *  recorded `refused`, so the reason is the only thing that tells them apart. */
const MAY_HAVE_RUN: ReadonlySet<string> = new Set([LOST_LEDGER_REFUSAL, RELAY_STALE_REFUSAL]);

/**
 * Did the HOST say this failed row never ran? Only `stale` (an answer refused, nothing written)
 * and `refused` (`op.ack` `ok:false`, returned before anything started) — minus the two refusals
 * that say it may have. Every other failure is a local give-up (timeout, cap, orphan, a cascade),
 * an `unconfirmed`/`unsubmitted` verdict, or `other` (nobody recorded whether it ran): unknown,
 * so false. What frees a row the background link wrote (`relayedRow.ts`'s `isRelayedLive`).
 */
export function hostSaidNotRun(e: Pick<OutboxEntry, "status" | "failState" | "reason">): boolean {
  if (e.status !== "failed") return false;
  if (e.failState === "stale") return true;
  return e.failState === "refused" && !MAY_HAVE_RUN.has(e.reason ?? "");
}

export function rowPhase(e: OutboxEntry, now: number): RowPhase {
  if (e.status === "pending") return "sending";
  if (e.status === "queued") return e.retryAt != null && e.retryAt > now ? "retrying" : "waiting";
  if (hostStillConfirming(e, now)) return "confirming";
  if (revivable(e)) return "failed-retryable";
  if (mayBeInSession(e)) return "failed-unknown";
  return "failed-final";
}

export function isFailedPhase(p: RowPhase): boolean {
  return p === "failed-retryable" || p === "failed-unknown" || p === "failed-final";
}

/**
 * The toast at the moment a delivery is given up on. `unconfirmed` is the
 * HOST's question (it re-asks and retypes a provably-absent prompt itself);
 * `unsubmitted` is known and waits on a person's Return — the host never
 * re-sends it (`sendConfirm.ts`), so it must not promise that.
 */
export function failToast(state: OutboxEntry["failState"], reason: string, inList: boolean, words = true): string {
  if (state === "unconfirmed") {
    return "Typed — the desktop is confirming it ran. It re-sends it itself if it never landed.";
  }
  if (state === "unsubmitted") {
    return "Typed, but it is still sitting in that session's box — open it and press Return. The desktop won't send it again.";
  }
  const why = reason.trim().replace(/\.$/, ""); // the desktop's own sentence may bring its full stop
  if (!words) return `Not sent — ${why}.`;
  // "below" is the recovery bar on the main screen — true there, and a lie
  // anywhere else. In the Backlog the message itself is on screen.
  return inList
    ? `Not sent — ${why}. Your words are kept in this list.`
    : `Not sent — ${why}. Your words are kept below — restore or re-aim them.`;
}

/** Ops a button sends with nothing typed in them: a toast about "your words" would send a person looking for none. */
const WORDLESS: ReadonlySet<string> = new Set(["build.run", "schedule.run", "intent.run", "intent.requeue", "backlog.name", "signin.continue"]);
export const carriesWords = (e: Pick<OutboxEntry, "mode" | "op">): boolean =>
  !(e.mode === "op" && !!e.op && (e.op.t === "intent.update" ? !e.op.patch.payload : WORDLESS.has(e.op.t)));

/** A failed row the desktop typed in and could not read back — the one verdict
 *  "save as done" is honestly an answer to (Activity). */
export function isUnconfirmed(e: OutboxEntry): boolean {
  return e.status === "failed" && e.failState === "unconfirmed";
}

/** Settled, and nobody can say it did not run: sending it again could run it twice. */
export function mayHaveRun(e: OutboxEntry, now: number): boolean {
  const phase = rowPhase(e, now);
  return phase === "failed-unknown" || (phase === "failed-final" && !hostSaidNotRun(e));
}
/** The words sit in that session's box; only the Return is missing. */
export const typedNotSent = (e: OutboxEntry): boolean => mayBeInSession(e) && !isUnconfirmed(e);
