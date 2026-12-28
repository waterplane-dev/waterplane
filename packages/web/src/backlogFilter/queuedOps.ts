/** What this phone still holds for the desktop, read off the outbox, so a tapped row says it waits (R-ui-149). */
import type { ClientMessage } from "@waterplane/shared";

type Waiting = { status: string; op?: ClientMessage };

export const RUN_AGAIN_QUEUED = "queued to run again";
export const NAME_QUEUED_NOTE = "queued — the desktop has not started naming them yet";

/** An entry that gave up is no longer waiting: the row offers its button again. */
const waiting = (outbox: readonly Waiting[]) => outbox.filter((e) => e.status !== "failed");

export function queuedRequeueIds(outbox: readonly Waiting[]): Set<string> {
  return new Set(waiting(outbox).flatMap((e) => (e.op?.t === "intent.requeue" ? [e.op.id] : [])));
}

export function nameQueued(outbox: readonly Waiting[], repoDir: string): boolean {
  return waiting(outbox).some((e) => e.op?.t === "backlog.name" && e.op.repoDir === repoDir);
}
