import { intentRow } from "./activityIntentRow.ts";
import { queueRow } from "./activityQueueRow.ts";
import type { ActivityInput, ActivityRow } from "./activityTypes.ts";

/**
 * Every posted piece of work, one row each: what this phone holds and what the desktop holds. In no order: the one
 * list (`waiting/items.ts`) groups and sorts. Same input, same output; `now` is passed in.
 */
export function activityRows(input: ActivityInput): ActivityRow[] {
  const rows: ActivityRow[] = [];
  for (const e of input.outbox ?? []) rows.push(queueRow(e, input));

  // A launch's id IS the create op's ackId. While the create is still in the send queue both hold it, and it is ONE
  // thing that happened: the desktop's row wins, being the later word on it.
  const queuedAcks = new Set((input.outbox ?? []).map((e) => e.ackId));
  for (const i of input.intents ?? []) {
    // A sweep is one row. Its children, and its follow-ups, are in the run built from them (`fanoutRuns`).
    if (i.groupId != null && i.groupId !== i.id) continue;
    if (queuedAcks.has(i.id) && (i.state === "queued" || i.state === "blocked" || i.state === "starting")) {
      const at = rows.findIndex((r) => r.subject.source === "queue" && r.id === i.id);
      if (at >= 0) rows.splice(at, 1);
    }
    rows.push(intentRow(i, input));
  }

  // The two things a person can say about a row are stamped last: no source knows them.
  for (const r of rows) {
    const away = input.dismissed?.get(r.key), ran = input.confirmedDone?.get(r.key);
    if (away != null) r.dismissedAt = away;
    if (ran != null) { r.confirmedDoneAt = ran; r.state = "done"; r.blockReason = null; }
  }
  return rows;
}
