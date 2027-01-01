/**
 * What a tap on a piece of waiting work sends, where that is more than one line: the message, its lane in the send
 * queue, what goes with it, and the guard against running words twice. The receipts are the caller's (`actions.ts`).
 */
import { intentKind, type Intent, type IntentKind } from "@waterplane/shared";
import { RUN_AGAIN_LABEL } from "../../backlogFilter";
import { askConfirm } from "../../Confirm";
import { startDownload } from "../../download";
import type { OutboxEntry } from "../../outbox";
import { isRelayedLive, isRelayedStuck, relayedRefusal, removeRelayedStuck } from "../../relayedRow";
import { core } from "../../sdk";
import { runLane } from "../../activityRows";

/**
 * Start it now. Durable: a tap made while the tunnel is down is a decision, and its ackId keeps it from running twice.
 * It carries what the tap saw of its end, so one that has finished since is refused by the desktop, not run again.
 * A prompt's session opens by itself once it has started; `follow: false` for several at once. True: kept for later.
 */
export function startIntent(i: Intent, receipt: (kind: IntentKind, offline: boolean) => string): boolean {
  const c = core(), kind = intentKind(i);
  const offline = c.queue.queueOp({ t: "intent.run", id: i.id, settledAt: i.settledAt ?? null }, runLane(kind, i), i.label || i.title || "run it now", { cwd: i.cwd });
  c.say.toast(receipt(kind, offline));
  if (!offline && kind === "work") c.nav.followFire(i.id);
  return offline;
}

/**
 * Put a failed one back in line. Durable, and safe to arrive late: the desktop refuses anything that is not still
 * failed AT THE `failedAt` THE TAP SAW (App's `op.ack` says that refusal). No receipt: one tap may send several.
 */
export function requeueIntent(id: string, failedAt: number | undefined): boolean {
  const c = core(), i = c.world.intents.find((x) => x.id === id);
  return c.queue.queueOp({ t: "intent.requeue", id, failedAt }, `intent:${id}`, i?.label || i?.title || RUN_AGAIN_LABEL, { cwd: i?.cwd });
}

/** Delete a rule, and the runs of it that still wait on this phone: they name a rule that is about to be gone. */
export function removeRule(id: string, blocked: string, receipt: (waiting: number) => string): boolean {
  const c = core(), rows = c.queue.verbs.scheduleQueueRows(id);
  const sent = c.conn.liveSend({ t: "schedule.remove", id }, receipt(rows.length), blocked);
  if (sent) c.queue.verbs.dropScheduleQueue(rows);
  return sent;
}

/** What a finished run made, onto this phone. One file words its own receipt (`startDownload`); several get one sentence. */
export function downloadMade(i: Intent): boolean {
  const c = core(), repoName = c.world.repoForCwd(i.cwd)?.repoName;
  const files = (i.result?.artifacts ?? []).map((a) => ({ ...a, repoDir: i.cwd, repoName }));
  const only = files[0];
  if (!only) { c.say.toast("that run left no files"); return false; }
  if (files.length === 1) { startDownload(only); return true; }
  for (const a of files) startDownload(a, { silent: true });
  c.say.toast(`downloading ${files.length} files — see Downloads`);
  return true;
}

/**
 * Words still on this phone, opened in the Send sheet as themselves; `repair` also checks the files they name. Never
 * for a row the background link already wrote: a fresh ackId would run it a second time.
 */
export function openUnsent(e: OutboxEntry, repair: boolean): boolean {
  const c = core();
  if (isRelayedLive(e)) { c.say.toast(relayedRefusal("rewritten", e)); return false; }
  const seed = c.send.seedFromUnsent(e, { repair });
  if (!seed) { c.say.toast("This one cannot be rewritten: it is an action, not words."); return false; }
  c.nav.openSend({ ...seed, repoId: c.queue.repoIdOf(e) });
  return true;
}

/**
 * Delete words still on this phone. One the background link wrote and that failed gets no receipt from the desktop, so
 * this is its way out: asked first, then taken off the list here, and never called deleted. True: gone already.
 */
export function discardUnsent(e: OutboxEntry): boolean {
  const c = core(), v = c.queue.verbs;
  if (isRelayedStuck(e)) {
    void removeRelayedStuck(e, { ask: askConfirm, remove: (a) => v.removeQueued(a, { mayHaveRun: true }), toast: c.say.toast });
    return false;
  }
  return v.removeQueued(e.ackId);
}
