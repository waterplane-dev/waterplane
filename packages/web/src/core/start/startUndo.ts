/**
 * Can what the box just started still be taken back, and how. Pure (node-tested).
 *
 * A row in this phone's queue that was never sent is taken out of it. One the desktop holds is called off there, by the id
 * this phone minted for it (a schedule, a timed prompt) or the one the desktop's receipt named (a backlog item). Words
 * that reached a session, and a session, build or sweep that has begun, are not undone: `null`, and no Undo is drawn.
 *
 * Calling off is `intent.cancel`, never a remove: a remove deletes a row that runs just as well as one that waits, while a
 * cancel is refused once it has started. What became of it is on the row (`undoWord`), and only that brings the words back.
 */
import type { ClientMessage, Intent } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox";
import type { FireAcks } from "../queue/fireFate.ts";
import { mayHaveLeft } from "../queue/logic.ts";

export type UndoStep = { from: "queue"; ackId: string }
  /** `clear`: takes the called-off row out of its list too; sent only once it is called off. */
  | { from: "desktop"; id: string; clear?: ClientMessage };

/** What each row of the send was, read while it still stood in the queue: a delivered row is gone from there. */
export interface SentRow { ackId: string; kind: "backlog" | "schedule" | "intent" | "other"; id?: string }

export function sentRow(e: Pick<OutboxEntry, "ackId" | "mode" | "op">): SentRow {
  if (e.mode === "backlog") return { ackId: e.ackId, kind: "backlog" };
  if (e.op?.t === "schedule.save") return { ackId: e.ackId, kind: "schedule", id: e.op.entry.id };
  if (e.op?.t === "intent.post") return { ackId: e.ackId, kind: "intent", id: e.op.intent.id };
  return { ackId: e.ackId, kind: "other" };
}

const BEGUN = new Set<Intent["state"]>(["starting", "running", "done", "failed", "canceled"]);

type Waiting = Pick<OutboxEntry, "ackId" | "status" | "attempts" | "tries" | "firstTryAt" | "sentAt">;

function stepOf(r: SentRow, outbox: readonly Waiting[], fires: FireAcks, intents: readonly Pick<Intent, "id" | "state">[]): UndoStep | null {
  const row = outbox.find((e) => e.ackId === r.ackId);
  // On the wire now, or once and without a receipt: the desktop may have run it, and dropping the row would also
  // drop the re-send it knows by this ackId. Nothing can promise to take it back.
  if (row) return row.status === "pending" || mayHaveLeft(row) ? null : { from: "queue", ackId: r.ackId };
  const id = r.id ?? (r.kind === "backlog" ? fires.get(r.ackId)?.runId : undefined);
  if (!id || r.kind === "other") return null;
  const state = intents.find((i) => i.id === id)?.state;
  if (state && BEGUN.has(state)) return null;
  return { from: "desktop", id, ...(r.kind === "backlog" ? { clear: { t: "backlog.remove" as const, id } } : r.kind === "schedule" ? { clear: { t: "schedule.remove" as const, id } } : {}) };
}

/** What a receipt says now: a start that had to wait stops saying so once its rows have left the queue. */
export const receiptWords = (r: { text: string; sentText?: string; sent?: { rows: readonly SentRow[] } }, outbox: readonly Pick<OutboxEntry, "ackId">[]): string =>
  r.sentText && r.sent?.rows.length && !r.sent.rows.some((x) => outbox.some((e) => e.ackId === x.ackId)) ? r.sentText : r.text;

/** Every step, or null when one of them cannot be taken back: half an undo would leave the words running and in the box. */
export function undoSteps(rows: readonly SentRow[], outbox: Parameters<typeof stepOf>[1], fires: FireAcks, intents: Parameters<typeof stepOf>[3]): UndoStep[] | null {
  if (!rows.length) return null;
  const steps = rows.map((r) => stepOf(r, outbox, fires, intents));
  return steps.every((s): s is UndoStep => !!s) ? steps : null;
}

// ── What the desktop said ────────────────────────────────────────────

/** What became of an Undo the desktop was asked for. `back`: every row was called off before it started. `ended`: they were
 *  over in another way. `part`: some of each. */
export type UndoWord = "back" | "started" | "ended" | "part";

/** Read off the desktop's own rows; null while one of them has not been heard about. `left`: rows of the same start that
 *  this phone's queue could not take out any more. */
export function undoWord(ids: readonly string[], intents: readonly Pick<Intent, "id" | "state" | "startedAt">[], left = 0): UndoWord | null {
  const rows = ids.map((id) => intents.find((i) => i.id === id));
  if (rows.some((r) => !r || !BEGUN.has(r.state))) return null;
  // Called off with a start on it: a run that was stopped, and its words went out.
  const back = rows.filter((r) => r?.state === "canceled" && !r.startedAt).length;
  if (back === rows.length && !left) return "back";
  if (back) return "part";
  return rows.every((r) => r?.state === "failed") ? "ended" : "started";
}

const EARLIER = "The arrow up under the box brings your words back.";
export const UNDO_ASKED = "Being taken back. Your words return when the desktop confirms it.";
/** The desktop has not said so in this time: it may be an old one, or the link went. */
export const UNDO_WAIT_MS = 8000;
export const UNDO_SILENT = `The desktop has not said that it took this back, so it may still run. ${EARLIER}`;
export const UNDO_BACK = "Taken back. Your words are in the box again.";
export const UNDO_BACK_ELSEWHERE = `Taken back. The box has moved on since. ${EARLIER}`;
export const UNDO_SAID: Record<Exclude<UndoWord, "back">, string> = { // closed: `undoWord` makes them
  started: "That start had already begun, so it was not taken back.",
  ended: `That start had already ended on the desktop, so there was nothing to take back. ${EARLIER}`,
  part: `Only a part was taken back, the rest had already gone. ${EARLIER}`,
};
