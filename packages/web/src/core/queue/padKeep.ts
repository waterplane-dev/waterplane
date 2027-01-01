/**
 * What of the prompt pad could be lost on this phone, kept on disk until the desktop has it (R-queue-030).
 *
 * The pad's merge (`shared/pad.ts`) goes by time stamps, and a stamp says nothing about what its author had seen.
 * The move of the pad stamps a delete on every note at once, so an edit made on a phone that was offline for weeks
 * can be older than the delete of the very note it changed. The merge drops it, and it must: a note deleted by hand
 * is dropped the same way. So the words this phone is about to lose go on a list here, and the mover (`padMove.ts`)
 * asks the desktop about them like about any note: words it has filed are named again, others become a row of their
 * own. Nothing travels for it, so an older bundle on another phone changes nothing.
 *
 * Not asked about: words deleted or replaced AFTER the desktop was heard to hold them. Whoever did that could see them.
 * The move's own deletes are stamped as old as they can be, so they never pass for one. After a reload nobody knows when
 * the desktop had the words, and then it is asked: a deleted note that comes back as a held row costs a tap.
 *
 * And a pad that cannot be read (a write cut short, an element of no known shape): the next write would replace it,
 * so its text is put aside first (`LS.padUnread`) for a person to read and copy.
 */
import { adoptPad, parsePad, unreadablePad, type PadNote } from "@waterplane/shared";
import { LS, lsDel, lsGet, lsJson, lsSetChecked } from "../../storage.ts";
import { padKeyOf } from "./padMove.ts";

/** What this phone's storage refused: held for as long as the page lives. */
const unsaved: { asks: PadNote[]; unread: string } = { asks: [], unread: "" };

/** Dropped by a merge, and the desktop has not answered for them yet. One note may be here in several versions. */
export function loadPadAsks(): PadNote[] {
  const raw = lsJson<unknown>(LS.padAsk, []);
  const saved = Array.isArray(raw) ? raw.flatMap((el) => parsePad(JSON.stringify([el])).notes) : [];
  return [...new Map([...saved, ...unsaved.asks].map((n) => [padKeyOf(n), n])).values()];
}
export function savePadAsks(notes: readonly PadNote[]): void {
  const ok = lsSetChecked(LS.padAsk, JSON.stringify(notes));
  unsaved.asks = ok ? [] : [...notes];
}

/** Note and words → when the desktop was first heard to hold them. */
const seen = new Map<string, number>();
/** The desktop says it holds this pad. */
export function noteDesktopPad(raw: string | undefined): void {
  if (raw) for (const n of parsePad(raw).notes) if (!seen.has(padKeyOf(n))) seen.set(padKeyOf(n), Date.now());
}

/** The text of a pad that could not be read; null = none. */
export const loadUnreadPad = (): string | null => [lsGet(LS.padUnread), unsaved.unread].filter(Boolean).join("\n\n") || null;
export function keepUnreadPad(raw: string | null | undefined): void {
  const odd = unreadablePad(raw), have = loadUnreadPad() ?? "";
  if (!odd || have.includes(odd)) return;
  const all = have ? `${have}\n\n${odd}` : odd;
  if (lsSetChecked(LS.padUnread, all)) unsaved.unread = ""; else unsaved.unread = unsaved.unread ? `${unsaved.unread}\n\n${odd}` : odd;
}
/** A person has read it and put it away. */
export function dropUnreadPad(): void { unsaved.unread = ""; lsDel(LS.padUnread); }

/** The pad's adopt guard (`settings.ts` `onAdopt`): the merge of both copies, after putting aside what it would lose. */
export function adoptPadHere(incoming: string, current: string | null): string {
  keepUnreadPad(current);
  keepUnreadPad(incoming);
  const { value, dropped } = adoptPad(incoming, current, Date.now());
  const left = parsePad(value), stamp = new Map([...left.notes.map((n) => [n.id, n.ts] as const), ...left.tombs.map((t) => [t.id, t.gone] as const)]);
  const ask = dropped.filter((n) => (stamp.get(n.id) ?? 0) <= (seen.get(padKeyOf(n)) ?? Infinity));
  if (ask.length) savePadAsks([...loadPadAsks(), ...ask]);
  noteDesktopPad(incoming);
  return value;
}
