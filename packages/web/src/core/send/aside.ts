/**
 * **The unsent row a save replaces, out of every send path while its replacement is queued** (`unsentEdit.test.mjs`).
 * Queueing a message arms its lane and flushes at once, so a row still `queued` then is typed BEFORE its own
 * replacement. It stands as `failed` (nothing sends that by itself, and its words stay on disk) until the caller
 * retires it; a refused replacement puts it back as it was.
 */
import type { OutboxEntry } from "../../outbox";

export const REPLACED = "replaced by a newer copy";

export interface AsideBox { outboxRef: { readonly current: readonly OutboxEntry[] }; writeOutbox(rows: OutboxEntry[]): unknown }

export function withRowAside<T>(ackId: string | undefined, box: AsideBox, queue: () => T, refused: (went: T) => boolean): T {
  const row = box.outboxRef.current.find((e) => e.ackId === ackId && e.status === "queued");
  if (!row) return queue();
  const put = (next: OutboxEntry) => box.writeOutbox(box.outboxRef.current.map((e) => (e.ackId === ackId ? next : e)));
  put({ ...row, status: "failed", reason: REPLACED, failedAt: Date.now() });
  const went = queue();
  if (refused(went)) put(row);
  return went;
}
