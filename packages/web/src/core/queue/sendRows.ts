/**
 * The queue rows the ONE send path writes (`send.ts`) — each entry point's new
 * row, built here as a plain value so `sendRows.test.mjs` can pin its shape.
 *
 * Nothing here mints: every `ackId` is passed in, because `send.ts` is where a
 * message becomes a message (`queue.test.mjs` counts the `newAckId()` sites).
 * `now`, `offline` and every switch are passed in too, read by the caller at
 * the moment the old inline literal read them. No React, no socket, no storage.
 */
import { promptFingerprint, serialGroup, type SessionInfo } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox";
import type { DurableOp, QueueBacklogOpts } from "../../sdk/types.ts";

/** A compose/slash send (`submitInput`). An entry typed with the link UP is
 *  `armed` (tapping Send is the release); one typed while OFFLINE is not, so the
 *  reconnect prompt can ask about it. */
export function inputRow(a: {
  ackId: string; sessionId: string; cwd: string; text: string; kind: "prompt" | "command";
  offline: boolean; holdUntilIdle: boolean; readMode: boolean; now: number;
}): OutboxEntry {
  const { ackId, sessionId, cwd, text, kind, offline, holdUntilIdle, readMode, now } = a;
  // `view` — which screen this was written over. Stamped HERE, at the moment
  // the words are composed, because that is the fact being measured; by the
  // time the entry flushes the person may be looking at something else. It
  // changes nothing about the send (see `DeliveryShape` host-side).
  return { ackId, sessionId, cwd, text, ts: now, status: "queued", attempts: 0, kind, mode: "input", offline, armed: !offline, holdUntilIdle: holdUntilIdle || undefined, view: readMode ? "read" : "term" };
}

/**
 * "One session at a time in this repo", when the switch is on and this op
 * would actually START work — an open carrying a first prompt. The group is
 * the working directory, so a worktree (the thing this app makes to run work
 * in parallel SAFELY) is never held up by its parent checkout.
 */
export function opSerial(op: DurableOp, cwd: string, wantSerial: boolean): string | undefined {
  return wantSerial && op.t === "session.create" && op.prompt && cwd
    ? serialGroup(cwd) : undefined;
}

/** A durable ACTION (`queueOp`). The ackId is BAKED INTO the payload, because
 *  the payload is what gets re-sent: identical bytes on every retry is exactly
 *  what makes the host's ledger able to say "already did that". */
export function opRow(a: {
  op: DurableOp; ackId: string; laneKey: string; cwd: string; text: string;
  serial: string | undefined; focus: boolean | undefined; offline: boolean; now: number;
}): OutboxEntry {
  const { op, ackId, laneKey, cwd, text, serial, focus, offline, now } = a;
  return {
    ackId, sessionId: laneKey, cwd, text,
    ts: now, status: "queued", attempts: 0, mode: "op", serial,
    op: { ...op, ackId },
    // Only a tap made with the link up may steal the view when it lands.
    focus: focus && !offline ? true : undefined,
    offline, armed: !offline,
  };
}

/** An IMAGE parked in the queue (`queueImageUpload`); its bytes are in
 *  IndexedDB under the same ackId. */
export function uploadRow(a: {
  ackId: string; lane: string; cwd: string; repoId: string; name: string; relPath: string;
  size: number; type: string; now: number;
}): OutboxEntry {
  const { ackId, lane, cwd, repoId, name, relPath, size, type, now } = a;
  return {
    ackId, sessionId: lane, cwd, text: `file · ${name}`,
    ts: now, status: "queued", attempts: 0, mode: "upload",
    upload: { repoId, name, relPath, size, type: type || "application/octet-stream" },
    // Always released: an attached image is never the "text written against a
    // session state that has moved on" the reconnect prompt asks about, and
    // holding it would strand the prompt queued behind it in the same lane.
    armed: true,
  };
}

/** A BACKLOG work item (`queueBacklog`). `sessionId` is the lane (the target
 *  session, else the repo), so several items queued for one session keep the
 *  order they were added. The chain's shape is documented on `QueueBacklogOpts`. */
export function backlogRow(opts: QueueBacklogOpts, ackId: string, offline: boolean, now: number): OutboxEntry {
  return {
    ackId, sessionId: opts.targetSessionId ?? opts.repoDir, cwd: opts.repoDir, text: opts.text,
    ts: now, status: "queued", attempts: 0, mode: "backlog",
    label: opts.label, fire: opts.fire, autoFire: opts.autoFire, targetSessionId: opts.targetSessionId,
    steps: opts.steps && opts.steps.length > 1 ? opts.steps : undefined,
    resume: opts.resume || undefined,
    closeWhenDone: typeof opts.closeWhenDone === "boolean" ? opts.closeWhenDone : undefined,
    flagWhenDone: opts.flagWhenDone === true ? true : undefined,
    budget: opts.budget,
    launch: opts.launch,
    pastBudget: opts.pastBudget || undefined,
    hold: opts.hold || undefined,
    rescued: opts.rescued,
    offline, armed: !offline,
  };
}

/** An answer to the choice box `p` on session `s` (`answerPrompt`). `armed`,
 *  always: "send my answer the moment the link is back" is the entire feature. */
export function answerRow(a: {
  s: SessionInfo; p: NonNullable<SessionInfo["prompt"]>; data: string; label: string; submitBox?: boolean; choice?: number; text?: string;
  ackId: string; offline: boolean; now: number;
}): OutboxEntry {
  const { s, p, data, label, submitBox, choice, text, ackId, offline, now } = a;
  return {
    ackId, sessionId: s.id, cwd: s.cwd, text: data,
    ts: now, status: "queued", attempts: 0, mode: "input",
    // `text` rides the same entry as the option it goes with (`promptText`): one answer,
    // one ackId — a typed answer is never a second send.
    answer: { fingerprint: promptFingerprint(p), question: p.question, label, ...(submitBox ? { submitBox: true } : {}), ...(choice != null ? { choice } : {}), ...(text !== undefined ? { text } : {}) },
    // Nothing here is bounded by a clock any more, and an answer is the case
    // that argument was first made for: it is refused host-side once its
    // question is gone, so a late one is either still right or rejected —
    // which makes "the link came back an hour later and the session is still
    // waiting" the case to SERVE, not the case to give up on.
    offline, armed: true,
  };
}
