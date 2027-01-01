import type { PadMoveAnswer, PadNote } from "@waterplane/shared";
import { readAnswerOrRefusal } from "./webapiAnswer";
import { nfetch } from "./webapiFetch";

/** Each note costs the desktop a few writes to disk, so a batch may take a while on a slow one. */
const MOVE_MS = 90_000;

/** The pad's notes, filed once as held backlog rows (`core/queue/padMove.ts`, the only caller). `error` = the desktop refused the
 *  whole request, in its own words; null = an older one that has no such route. Throws when there is no answer. */
export async function movePad(notes: PadNote[]): Promise<PadMoveAnswer | { error: string } | null> {
  const r = await nfetch("/api/pad/move", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ notes }) }, MOVE_MS);
  if (r.status === 404) return null;
  const a = await readAnswerOrRefusal<PadMoveAnswer & { error?: string }>(r, MOVE_MS);
  if (!a) throw new Error(`${r.status} /api/pad/move`);
  return a.error ? { error: a.error } : a;
}
