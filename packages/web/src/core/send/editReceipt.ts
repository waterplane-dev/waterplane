/**
 * **What a saved edit is waiting to hear.** The save rides the send queue (`queueOp`), so its words are on this phone
 * until the desktop confirms them, and "Saved" is said only then. Refused (the item started, ended or was removed
 * first), the words become an item of their own that waits for a tap; the queue row goes once they are there.
 */
import { createStore } from "../../sdk/store";
import { rescueAuto, rescueFiledToast, type OutboxEntry } from "../../outbox";
import { EDIT_SAVED, EDIT_WAITS, editRefusedToast } from "../../sendIntent";
import { RESCUE_WHY } from "../../rescueFile";
import { showToast } from "../../toast";

/** Does this desktop take an item's whole edit (`intent.list`'s `edits`)? False until its list has come. Written by
 *  the frame's handler alone. */
export const itemEdits = createStore(false);

/** How long a tap on Save may stay without an answer before the screen says where the change is. */
const WAITS_MS = 2500;
const expected = new Map<string, { done: string; timer: ReturnType<typeof setTimeout> }>();

/** The save is in the queue: remember what its receipt says. */
export function expectEdit(ackId: string, done: string): void {
  expected.set(ackId, { done, timer: setTimeout(() => showToast(EDIT_WAITS), WAITS_MS) });
}

/** The words of a queued edit, or none when it changed something else. */
export function editWords(e: Pick<OutboxEntry, "op">): string[] {
  const p = e.op?.t === "intent.update" ? e.op.patch.payload : undefined;
  return p?.kind === "prompt" ? p.steps.filter((s) => s.trim()) : [];
}

/**
 * The desktop's answer. True: the queue row may go. False: it was refused and nothing could take the words, so the
 * row keeps them, marked failed, as any refused send.
 */
export function editAnswered(e: OutboxEntry, ack: { ok: boolean; reason?: string }): boolean {
  const mine = expected.get(e.ackId);
  if (mine) { clearTimeout(mine.timer); expected.delete(e.ackId); }
  if (ack.ok) { showToast(mine?.done ?? EDIT_SAVED); return true; }
  const [text, ...steps] = editWords(e);
  if (!text) { showToast(editRefusedToast(ack.reason, null)); return true; }
  const out = rescueAuto({ text, ...(steps.length ? { steps } : {}), cwd: e.cwd, why: RESCUE_WHY.editRefused });
  if (out.where !== "backlog") return false;
  showToast(editRefusedToast(ack.reason, rescueFiledToast(out.cwd, out.offline)));
  return true;
}
