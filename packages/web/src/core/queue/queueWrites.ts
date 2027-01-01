/**
 * The pure half of the queue's core writers (`useQueue.ts`): what `addOutbox`'s cap does to the
 * list, what `failOutbox` turns a row into, which launches a dead upload must cancel, which creates
 * a held launch keeps alive on every write, and what a settled delivery does to its row.
 *
 * Nothing here writes, toasts or counts: each function returns the next list plus what the hook
 * must SAY about it (how many rows were stopped or dropped), and the hook does the saying and the
 * one write (`writeOutbox`) in the order it always did.
 *
 *     node --test packages/web/src/core/queue/queueWrites.test.mjs
 */
import type { LaunchIntent, OpenDelivery } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox";

/**
 * The creates a write must count as "somewhere" when it reconciles orphans (`orphans.ts`): every
 * launch the desktop is holding (not failed, not canceled), plus the create of any chain
 * `holdForLaunch` parked `noTtl` — the create's row is retired by then.
 */
export function heldLaunchIds(launches: readonly LaunchIntent[], incoming: readonly OutboxEntry[]): Set<string> {
  return new Set([
    ...launches.filter((l) => l.state !== "failed" && l.state !== "canceled").map((l) => l.id),
    // `holdForLaunch` marks the chain it parks `noTtl`; the create's row is retired by then.
    ...incoming.filter((e) => e.pendingCreate && (e as { noTtl?: boolean }).noTtl && e.createAck).map((e) => e.createAck!),
  ]);
}

/** The reason a row pushed past `OUTBOX_CAP` carries. */
export const QUEUE_FULL_REASON = "too many not sent yet — older messages were pushed out";

/**
 * `addOutbox`'s bound, applied to the list with the new row already in it.
 *
 * Past the cap the oldest live rows are FAILED, not removed: their words stay on screen, in
 * Activity, with the button that posts them to the repo they were written for. Failing is what a
 * bound may cost; deleting is not. `stopped` is how many were failed (the hook notes each one as
 * a failed send and says it in one toast).
 *
 * The real ceiling, and the ONLY delete left on this path, is `hardMax` (`OUTBOX_HARD_MAX`): past
 * it the localStorage quota is the next thing to give, and a refused write loses the whole queue
 * rather than the oldest few. Only `failed` rows are dropped there, oldest first — the rows the
 * cap step just failed included. `dropped` is how many; the hook says it out loud, because it is
 * words going away.
 */
export function capQueue(
  input: readonly OutboxEntry[], cap: number, hardMax: number, now: number,
): { list: OutboxEntry[]; stopped: number; dropped: number } {
  let list = [...input];
  let stopped = 0;
  let dropped = 0;
  if (list.length > cap) {
    const overflow = list.length - cap;
    const victims = new Set(list.filter((x) => x.status !== "failed").slice(0, overflow).map((x) => x.ackId));
    if (victims.size) {
      stopped = victims.size;
      list = list.map((x) => victims.has(x.ackId)
        ? { ...x, status: "failed" as const, reason: QUEUE_FULL_REASON, failedAt: now }
        : x);
    }
  }
  if (list.length > hardMax) {
    const dead = list.filter((x) => x.status === "failed");
    const drop = new Set(dead.slice(0, list.length - hardMax).map((x) => x.ackId));
    if (drop.size) {
      dropped = drop.size;
      list = list.filter((x) => !drop.has(x.ackId));
    }
  }
  return { list, stopped, dropped };
}

/** The live (not yet failed) row `failOutbox` acts on, or undefined — a failed row is never failed twice. */
export function liveRow(list: readonly OutboxEntry[], ackId: string): OutboxEntry | undefined {
  return list.find((x) => x.ackId === ackId && x.status !== "failed");
}

/**
 * Give up on a row: keep the text, stop retrying. `state` is the host's verdict when there was one,
 * stored rather than flattened into the reason (`other` when none) — the two ambiguous verdicts are
 * the rows the host can later settle.
 */
export function failRow(
  list: readonly OutboxEntry[], ackId: string, reason: string, state: OutboxEntry["failState"] | undefined, now: number,
): OutboxEntry[] {
  return list.map((x) => x.ackId === ackId
    ? { ...x, status: "failed" as const, reason, failState: state ?? "other", failedAt: now }
    : x);
}

/**
 * The launches a dead upload must cancel: those still `waiting` that need its path. Only a
 * `waiting` launch can be cancelled, so one that opened in the meantime is never named.
 */
export function launchesAwaiting(launches: readonly LaunchIntent[], relPath: string): string[] {
  return launches.filter((l) => l.state === "waiting" && l.needs.includes(relPath)).map((l) => l.id);
}

/**
 * What one resolved delivery does to the queue row it belongs to (`applyDeliverySettled`).
 *
 * Only a `failed` row is touched, and only by a verdict that is not `open`.
 *
 * `landed` DROPS the row: it ran, the red row was a false alarm from the start, and "did that
 * send?" is the question the row left open. Everything else restates the row with the host's
 * current sentence rather than the one from the moment it failed — and never re-sends, because a
 * re-send is the host's decision, made against the log it owns.
 */
export type SettleOutcome =
  | { kind: "none" }
  | { kind: "landed"; entry: OutboxEntry; list: OutboxEntry[] }
  | { kind: "restate"; entry: OutboxEntry; list: OutboxEntry[] };

export function settleDelivery(list: readonly OutboxEntry[], q: OpenDelivery): SettleOutcome {
  if (!q.ackId || q.verdict === "open") return { kind: "none" };
  const e = list.find((x) => x.ackId === q.ackId && x.status === "failed");
  if (!e) return { kind: "none" };
  if (q.verdict === "landed") return { kind: "landed", entry: e, list: list.filter((x) => x.ackId !== e.ackId) };
  // `composer`: typed, sitting one keypress from running. `absent`: it never
  // ran — and if the host re-sent it, its own row says so. `unknown`: the
  // sweep ran out of minutes without ever finding a readable log, which is a
  // different sentence from "never ran" and is the one nothing acts on.
  // The host writes the sentence, including for a row it re-sent: `onAbsent`
  // distinguishes "the session never became ready for the host's re-send"
  // from "re-sent once and still could not confirm it", and both of those are
  // the row's whole point. The `resentAt` branch that used to sit here
  // replaced them with "it never ran, so the desktop sent it again" — which
  // reads as a resolution on a row that is still red and still counted as not
  // delivered, i.e. the one sentence a person cannot act on. A re-send that
  // actually WORKED never reaches this line: it settles `landed` above.
  const reason = q.verdict === "composer"
    ? "still in that session's composer — open it and press Return"
    : q.reason ?? (q.verdict === "absent" ? "checked — it never landed" : "still unreadable — the desktop could not tell");
  // `hostSettled` is what takes the row OUT of "the desktop is still
  // confirming it" (`sendConfirm.ts`) and lets it read as a failure at last.
  // Until this arrives the host has re-sends left to spend, and a red row
  // over an open question is the one thing a person cannot act on safely.
  return { kind: "restate", entry: e, list: list.map((x) => x.ackId === e.ackId ? { ...x, reason, hostSettled: true } : x) };
}

/** The toast a `landed` settle says: the row's first 40 characters, and that it is cleared. */
export function landedToast(text: string): string {
  return `“${text.slice(0, 40)}${text.length > 40 ? "…" : ""}” did run after all — taken out of Not sent yet`;
}
