import type { IntentKind } from "@waterplane/shared";
import type { OutboxEntry } from "../outbox";
import type { ActivityAction, ActivityActionId } from "./activityTypes.ts";

/** Enough to recognise which prompt this was; the full words are `fullText`. */
const TITLE_MAX = 260;
export const clip = (s: string): string => { const one = s.trim(); return one.length > TITLE_MAX ? `${one.slice(0, TITLE_MAX)}…` : one; };

/** The key a queue entry's row gets, for a caller that points the list AT one of them. */
export const queueRowKey = (ackId: string): string => `queue:${ackId}`;

/** The same for what the desktop holds. */
export const intentRowKey = (id: string): string => `intent:${id}`;

/**
 * Which failed row the recovery bar's *Restore* should put back — or null.
 *
 * **Not every failed row is text.** Ops were already excluded because their
 * `text` is a description ("open myapp · main"), and an UPLOAD's is the same kind
 * of thing: the label `file · 1000074239-….jpg`. Restoring one opened the send
 * sheet holding a filename as the message, ready to post the name of a picture
 * that had just failed to upload — which is the exact thing the person was
 * trying to recover FROM. A failed upload's recovery is re-attaching its bytes,
 * never re-sending its label.
 *
 * The newest is the one offered: a bad link tends to kill an upload and then the
 * prompt that names it, and the prompt is the row with the words in it.
 */
export function restorableFailed<T extends { status: string; mode?: string }>(entries: readonly T[]): T | null {
  const text = entries.filter((e) => e.status === "failed" && e.mode !== "op" && e.mode !== "upload");
  return text[text.length - 1] ?? null;
}

/** True when the only thing that failed is files — so *Restore* has nothing to
 *  put in a box, and the honest next step is the attachment's own button. */
export function onlyUploadsFailed<T extends { status: string; mode?: string }>(entries: readonly T[]): boolean {
  const failed = entries.filter((e) => e.status === "failed");
  return failed.length > 0 && failed.every((e) => e.mode === "upload");
}

/** The WORDS on a queue entry: a `session.create` carries its prompt inside the op, and its `text` is only a label. */
export function entryProse(e: OutboxEntry): string {
  return e.mode === "op" && e.op?.t === "session.create"
    ? ((e.op as { prompt?: string }).prompt || e.text)
    : e.text;
}

export const act = (id: ActivityActionId, label: string, disabledReason?: string): ActivityAction =>
  ({ id, label, ...(disabledReason ? { disabledReason } : {}) });

/**
 * The queue LANE a *run it now* takes, per kind — each a rule that already
 * existed. A build shares its repo's build lane (one build per worktree), a
 * schedule shares the fan-out lane: firing one by hand spawns real
 * sessions, and a sweep is a herd of claude processes either way. Everything
 * else gets a lane of its own — a work item is one prompt into one session,
 * and parking it behind an unrelated sweep is a wait nothing asked for.
 */
export function runLane(kind: IntentKind, i: { id: string; cwd: string }): string {
  return kind === "build" ? `build:${i.cwd}`
    : kind === "schedule" ? "fanout"
    : `intent:${i.id}`;
}
