/**
 * The pad's cap checks, pure: given the doc as stored and a note, the doc to write or the sentence
 * that refuses it. `outbox.ts`'s `addPadNote` / `updatePadNote` read the doc, ask here, and write —
 * a write the store refuses is theirs to word (`PAD_WRITE_REFUSED`). Nothing here sheds a note.
 */
import { padFullText, serializePad, upsertNote, PAD_BYTES, PAD_CAP, type PadDoc, type PadNote } from "@waterplane/shared";

/** `ok` ⇒ write `next`; otherwise `refusal` is the sentence to show, and nothing changes. */
export type PadVerdict = { ok: true; next: PadDoc } | { ok: false; refusal: string };

/** The "pad is full" sentence for the doc as it stands (count and size BEFORE the note). */
function fullOf(doc: PadDoc): string {
  return padFullText(doc.notes.length, Math.round(serializePad(doc).length / 1024));
}

/**
 * Add a note — or REFUSE, in words, and change nothing.
 *
 * This used to shed the oldest notes to make room and report the loss
 * afterwards, which deleted words for being old; a note is old exactly when
 * nobody has dealt with it yet. Refusing is better in every case that matters,
 * because the caller here is an editor: the words are still in its persisted
 * buffer, on screen, and the person who wrote them decides what goes.
 *
 * A note whose id is already on the pad is an upsert and is not counted against
 * `PAD_CAP`; either way the result may not serialize past `PAD_BYTES`.
 */
export function padAddVerdict(doc: PadDoc, note: PadNote): PadVerdict {
  if (!doc.notes.some((n) => n.id === note.id) && doc.notes.length >= PAD_CAP) return { ok: false, refusal: fullOf(doc) };
  const next = upsertNote(doc, note);
  if (serializePad(next).length > PAD_BYTES) return { ok: false, refusal: fullOf(doc) };
  return { ok: true, next };
}

/** Rewrite an existing note. The count cannot move, so only the bytes are
 *  checked — an edit that shrinks a note must never be refused for a cap it is
 *  not pushing against. */
export function padUpdateVerdict(doc: PadDoc, note: PadNote): PadVerdict {
  const next = upsertNote(doc, note);
  if (serializePad(next).length > PAD_BYTES) return { ok: false, refusal: fullOf(doc) };
  return { ok: true, next };
}

/**
 * A delete the store REFUSED (`outbox.ts`'s `removePadNotes`, the one pad delete): the notes and
 * their tombstones were not written, so they are still on the pad here and on every other device.
 * Said by the caller — never a silent "removed" — because a note that was just sent or filed and
 * quietly stays on the pad is a note somebody sends a second time.
 */
export function padRemoveRefusal(n: number): string {
  return n === 1
    ? "this phone's storage refused to delete the note — it is still on the pad; free some space, then delete it"
    : `this phone's storage refused to delete ${n} notes — they are still on the pad; free some space, then delete them`;
}
