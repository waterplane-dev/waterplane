// ── Uploads that will never arrive ───────────────────────────────────
//
// A queue entry can be failed, discarded or evicted; the PATH it was going to
// land at does not disappear with it — it was copied into the compose draft (or
// a backlog item, or the clipboard) the moment the image was attached, and the
// draft outlives the queue. Sending that text later points the agent at a file
// nothing is uploading any more, and there is no entry left to notice.
//
// So the paths that died are remembered on their own: a bounded, per-device
// list consulted at send time. Bounded because it is only ever needed while the
// text that names one is still sitting in a box.
//
// This is the list maths, pure; `outbox.ts` reads `LS.deadUploads`, calls one of
// these and writes the result back. The stored shape is `{ p: relPath, r: reason }[]`.

/** One remembered dead path, as stored. */
export type DeadUpload = { p: string; r: string };

export const DEAD_UPLOADS_CAP = 40;

/** What a mark with no readable reason is said as (`sendGuards.ts`'s words for a dead upload). */
const NO_REASON = "it never uploaded";

/**
 * The stored list as READ, with malformed elements dropped — every reader goes
 * through this, so a corrupted store can neither throw (`null.p`) nor
 * false-match: `text.includes(undefined)` matches any text containing
 * "undefined", and `includes("")` matches every text. A path kept without a
 * readable reason still refuses, worded as `NO_REASON`. Nothing is written
 * back: the next mark or clear writes the cleaned list, a read never does.
 */
export function deadUploadsOf(stored: unknown): DeadUpload[] {
  if (!Array.isArray(stored)) return [];
  const out: DeadUpload[] = [];
  for (const x of stored as unknown[]) {
    if (typeof x !== "object" || x === null) continue;
    const { p, r } = x as { p?: unknown; r?: unknown };
    if (typeof p === "string" && p !== "") out.push({ p, r: typeof r === "string" ? r : NO_REASON });
  }
  return out;
}

/** The list with `relPath` marked dead (moved to the newest end), oldest beyond the cap dropped. */
export function withDeadUpload(all: readonly DeadUpload[], relPath: string, reason: string): DeadUpload[] {
  return [...all.filter((x) => x.p !== relPath), { p: relPath, r: reason }].slice(-DEAD_UPLOADS_CAP);
}

/** The list with `relPath` forgotten. */
export function withoutDeadUpload(all: readonly DeadUpload[], relPath: string): DeadUpload[] {
  return all.filter((x) => x.p !== relPath);
}

/** The first dead path `text` names, and why it is dead; null if it names none. */
export function deadUploadIn(all: readonly DeadUpload[], text: string): { relPath: string; reason: string } | null {
  for (const x of all) {
    if (text.includes(x.p)) return { relPath: x.p, reason: x.r };
  }
  return null;
}

/** The whole list as path → reason (a later entry for one path wins). */
export function deadUploadMap(all: readonly DeadUpload[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const x of all) out[x.p] = x.r;
  return out;
}
