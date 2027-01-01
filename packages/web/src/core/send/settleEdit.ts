/**
 * **The saves of an edit that are no send**, asked before `dispatchIntent`: a rule nobody changed, and an unsent
 * message whose words alone changed or that waits for a tap (the one WHEN no send arm has). `"send"` is everything
 * else, and goes the way it always went.
 */
import type { LaunchOpts, SessionInfo } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox";
import type { QueueCtx } from "../queue/types.ts";
import { editChanges, editTouched, previewOf, repoItemOpts, EDIT_NOTHING, type SendEdit, type SendIntent } from "../../sendIntent";
import { relayHeld } from "../queue/relayOwner.ts";
import { withRowAside } from "./aside.ts";
import { showToast } from "../../toast";
import { seedFromUnsent, unsentBlocker, unsentSave, UNSENT_BACK, UNSENT_SAVED } from "./unsentEdit.ts";

export type Settled = "send" | "saved" | "refused";
type Wire = (o: LaunchOpts) => LaunchOpts;
type Queue = Pick<QueueCtx, "queueBacklog" | "editQueued" | "removeQueued" | "writeOutbox">;

export function settleEdit(i: SendIntent, edit: SendEdit | undefined, d: Queue & { outboxRef: { readonly current: readonly OutboxEntry[] }; wireLaunch: Wire }): Settled {
  const say = (text: string, as: Settled): Settled => { showToast(text); return as; };
  if (!edit || edit.kind === "item") return "send";
  if (edit.kind === "rule") return editTouched(editChanges(i, edit)) ? "send" : say(EDIT_NOTHING, "saved");

  const outbox = d.outboxRef.current, e = outbox.find((x) => x.ackId === edit.id), how = unsentSave(i, edit, e);
  if (how === "nothing") return say(EDIT_NOTHING, "saved");
  // Until the background link has said what it wrote, a rewrite may be of words already on the desktop.
  if (relayHeld()) return say(UNSENT_BACK, "refused");
  // Asked again at the tap: the row may have gone on its way since the button was drawn.
  const why = unsentBlocker(i, edit, outbox, previewOf(i.when), null);
  if (why) return say(why, "refused");
  const steps = i.prompts.map((p) => p.trim()).filter(Boolean), first = steps[0] ?? "";
  if (how === "words") return d.editQueued(edit.id, first, steps) ? say(UNSENT_SAVED, "saved") : "refused";
  if (i.when.kind !== "held") return "send";
  // No send arm has this WHEN, and the nearest one would start it now.
  const t = i.target;
  if (t.kind !== "session" && t.kind !== "repo") return "refused";
  const q = withRowAside(edit.id, { outboxRef: d.outboxRef, writeOutbox: d.writeOutbox }, () => d.queueBacklog({
    ...(t.kind === "repo" ? repoItemOpts(t, i.when, steps, d.wireLaunch) : { text: first, steps, repoDir: t.cwd, label: first.slice(0, 40), targetSessionId: t.sessionId }),
    autoFire: e?.autoFire, rescued: e?.rescued, hold: true,
  }), (went) => went === null);
  if (q === null) return "refused";
  d.removeQueued(edit.id);
  return say(UNSENT_SAVED, "saved");
}

/** What `useSend` hands on, over the live queue. */
export const editDoors = (q: Queue & { outboxRef: { current: OutboxEntry[] } }, o: { sessions: readonly SessionInfo[]; wireLaunch: Wire; online(): boolean }) => ({
  settleEdit: (i: SendIntent, edit: SendEdit | undefined): Settled => settleEdit(i, edit, { ...q, wireLaunch: o.wireLaunch }),
  seedFromUnsent: (e: OutboxEntry, opts?: { repair?: boolean }) => seedFromUnsent(e, o.sessions, o.sessions.length > 0 || o.online(), opts),
});
