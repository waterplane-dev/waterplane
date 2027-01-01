/** The send queue's own verbs, for everything on this phone at once; one message is `actions.ts`. */
import { core } from "../../sdk";
import type { WaitingItem } from "../../waiting";
import { findItem } from "./data";
import { backloggable } from "./logic";
import { laneSteps } from "./orderLogic";

export function sendAll(): void {
  const c = core();
  c.say.track("action:waiting.sendAll");
  const n = c.queue.flush(true);
  c.say.toast(n ? "Sending them now." : c.queue.idleReason("nothing left to send"));
}

/** The queue says itself how many go out again, or why none does; what was put away stays away. */
export function againAll(): void {
  core().say.track("action:waiting.againAll");
  core().queue.verbs.retryFailedQueued();
}

/** One session's messages in this order, each with the pictures it names in front of it. */
export function sendInOrder(lane: string, items: readonly WaitingItem[]): boolean {
  const q = core().queue;
  const now = q.entries.filter((e) => e.sessionId === lane).map((e) => e.ackId);
  for (const id of laneSteps(now, items.map((it) => ({ id: it.id, files: it.files.map((f) => f.id) })))) q.verbs.moveQueued(id, -1);
  return true;
}

/**
 * These into the backlogs of their repos, where each waits for a tap. The new entry holds the words until the desktop has
 * them; only then does the old message leave the queue, so nothing can send it a second time. One that is refused stays.
 */
export function intoBacklog(items: readonly WaitingItem[]): boolean {
  const c = core(), q = c.queue;
  c.say.track("action:waiting.intoBacklog");
  let n = 0, kept = false;
  for (const it of items) {
    // As it is at this tap: one that is on its way by now is left alone.
    const now = findItem(it.key), e = now && backloggable(now) && now.row?.subject.source === "queue" ? now.row.subject.entry : null;
    const repo = e && c.world.repoForCwd(e.cwd);
    if (!e || !repo) continue;
    const text = e.text.trim(), sent = q.queueBacklog({ text, repoDir: repo.worktreePath, label: text.slice(0, 40), hold: true });
    if (sent === null) continue;
    q.drop(e.ackId);
    n++; kept = kept || sent;
  }
  const left = items.length - n;
  if (!n) { c.say.toast("None of them could be put in a backlog. They stay here."); return false; }
  c.say.toast(`${n} ${kept ? `${n === 1 ? "goes" : "go"} into the backlog once the desktop is back` : "put in the backlog"}. ${n === 1 ? "It waits" : "They wait"} for your tap there.${left ? ` ${left} stayed here.` : ""}`);
  return true;
}
