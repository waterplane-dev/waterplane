/**
 * Which message an upload belongs to, one rule for every screen that draws them as one thing.
 * Every upload is its own delivery with its own ack, so the queue keeps them apart; a person sent
 * a message with a picture. Pure, and type-only on its imports so node tests it directly.
 */
import type { OutboxEntry } from "../../outbox";   // type-only: erased before node sees it

/** Upload ackId → ackId of the message naming its path, within ONE lane's entries. The first message wins. */
export function uploadOwners(lane: readonly OutboxEntry[]): Map<string, string> {
  const owner = new Map<string, string>();
  for (const e of lane) {
    if (e.mode === "upload" || !e.text) continue;
    for (const u of lane) {
      if (u.mode !== "upload" || !u.upload || owner.has(u.ackId)) continue;
      if (e.text.includes(u.upload.relPath)) owner.set(u.ackId, e.ackId);
    }
  }
  return owner;
}
