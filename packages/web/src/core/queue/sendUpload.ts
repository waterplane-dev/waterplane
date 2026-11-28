/**
 * The pure half of a queued upload's settle (`send.ts`'s `runUpload`): what
 * the host's receipt says, and the predicted inbox path swapped for the one the
 * host actually used. The POST, the timers and the writes stay in `send.ts`.
 * No React, no socket, no storage — `sendUpload.test.mjs` runs it under `node --test`.
 */
import type { ClientMessage } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox";

/**
 * A 200 carrying `skipped` IS the host's verdict on this file (`.env`, an
 * unknown type) and will not change on a retry. Every other status now
 * rejects instead of landing here (see api.uploadInbox).
 *
 * `fail` — the reason to fail the row with, for good; else the first saved
 * entry (its mtime is the receipt's) and the path the host wrote.
 */
export function uploadReceipt<S extends { relPath?: string }>(
  r: { saved?: S[]; skipped?: { error?: string }[] },
): { fail: string } | { saved: S; relPath: string } {
  const savedFirst = r.saved?.[0];
  const actual = savedFirst?.relPath;
  if (!savedFirst || !actual) return { fail: r.skipped?.[0]?.error || "the host refused the file" };
  return { saved: savedFirst, relPath: actual };
}

/** Swap a predicted inbox path for the one the host actually used — in every
 *  queued message, and in the op payloads that carry prompt text. A row that
 *  does not name `from` is returned as the same object. */
export function rewritePathRows(list: readonly OutboxEntry[], from: string, to: string): OutboxEntry[] {
  return list.map((x) => {
    if (!x.text.includes(from)) return x;
    const text = x.text.split(from).join(to);
    if (x.mode === "op" && x.op) {
      const op = x.op as ClientMessage & { text?: string; prompt?: string };
      const patched = { ...op } as ClientMessage & { text?: string; prompt?: string };
      if (typeof patched.text === "string") patched.text = patched.text.split(from).join(to);
      if (typeof patched.prompt === "string") patched.prompt = patched.prompt.split(from).join(to);
      return { ...x, text, op: patched as ClientMessage };
    }
    return { ...x, text, label: x.mode === "backlog" ? text.slice(0, 40) : x.label };
  });
}

/** …and in the live compose draft (the path may still be sitting there
 *  unsent): the same string back when it does not name `from`. */
export function rewriteDraft(cur: string, from: string, to: string): string {
  return cur.includes(from) ? cur.split(from).join(to) : cur;
}
