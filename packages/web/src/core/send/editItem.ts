/**
 * **Saving an edited backlog item** — the effects around `editPlan.ts`: refuse in words, hand the change to the send
 * queue, ask about the other items at the same time. It is refused with no connection, because the item may have run
 * by the time it is back; a save the desktop never confirmed stays in the queue with its words (`editReceipt.ts`).
 */
import type { Intent, LaunchOpts, UsageInfo } from "@waterplane/shared";
import { editBlocker, editToast, itemSteps, previewOf, type ItemEdit, type SendIntent } from "../../sendIntent";
import { newAckId } from "../../outbox";
import type { QueueCtx } from "../queue/types.ts";
import { showToast } from "../../toast";
import { track } from "../../usage";
import { expectSlotAsk } from "../../slotAskStore";
import { editOp } from "./editPlan.ts";
import { expectEdit, itemEdits } from "./editReceipt.ts";

export function saveItemEdit(i: SendIntent, edit: ItemEdit, live: Intent | null, d: {
  usage: UsageInfo | null; online: boolean;
  wireLaunch(o: LaunchOpts): LaunchOpts;
  queueOp: QueueCtx["queueOp"];
}): boolean {
  const at = previewOf(i.when, d.usage ?? undefined);
  const why = editBlocker(i, edit, live, at, { online: d.online, edits: itemEdits.get() });
  if (why) { showToast(why); return false; }
  const { op, changes } = editOp(i, edit, d.wireLaunch), done = editToast(i, edit, changes, at);
  track("action:backlog.edit");
  if (!op) { showToast(done); return true; }
  const { id, cwd } = edit.row, ackId = newAckId();
  expectEdit(ackId, done);
  // The item's own lane, as *run it again* has: two changes to one item land in the order they were made.
  d.queueOp(op, `intent:${id}`, (changes.words ? i.prompts.find((p) => p.trim()) : itemSteps(edit.row)[0]) ?? "", { cwd: op.patch.cwd ?? cwd, ackId });
  if (changes.when && i.when.kind === "at" && "cwd" in i.target) expectSlotAsk(id, i.target.cwd);
  return true;
}
