/**
 * Something outside the app (a notification, another app's button) opens a screen, and that closes the sheet that is open. A prompt
 * being edited there has no other home, so it is asked about first (R-navigation-028). Long text only (`textarea`): a name or a search
 * is quickly typed again. The message box is no part of a sheet, and keeps its words by itself.
 */
import { askConfirm } from "../../Confirm";
import { loadSheetDraft } from "../../outbox";
import { SEND_DRAFT } from "../../sendIntent";

type Box = Pick<HTMLTextAreaElement, "value" | "readOnly">;
/** What stood in a box at the first touch of its sheet: what differs from it was written since. */
const first = new WeakMap<object, string>();
export const noteBoxes = (boxes: Iterable<Box>): void => { for (const b of boxes) if (!first.has(b)) first.set(b, b.value); };
/** Is there writing in one of `boxes` that `kept` (the drafts that come back by themselves) does not hold? */
export const unsaved = (boxes: Iterable<Box>, kept: readonly string[]): boolean =>
  [...boxes].some((b) => !b.readOnly && !!b.value.trim() && first.has(b) && first.get(b) !== b.value && !kept.some((k) => k.split("\f").includes(b.value)));

const boxes = (): NodeListOf<HTMLTextAreaElement> => document.querySelectorAll<HTMLTextAreaElement>(".sheet textarea");
/** Every touch, focus and key, before the page acts on it: words that were spoken come without a focus. */
export function watchBoxes(): () => void {
  const note = (): void => noteBoxes(boxes()), on = ["pointerdown", "focusin", "keydown"] as const;
  for (const e of on) document.addEventListener(e, note, true);
  return () => { for (const e of on) document.removeEventListener(e, note, true); };
}

export const LEAVE_ASK = {
  title: "Leave what you are writing?",
  lines: ["Something outside this screen wants to open another one. The text you are editing here is not saved yet."],
  confirmLabel: "Leave it", cancelLabel: "Stay here",
};
/** `go` at once, or after a yes when there is unsaved writing. `ask` says who is leaving: the app's own top-left button has its own words. */
export function leaveTyped(go: () => void, ask: Parameters<typeof askConfirm>[0] = LEAVE_ASK): void {
  // An item's edit is not kept by its draft: Back returns to it, but from anywhere else those words also come back as a NEW
  // message (the edit itself returns only with its item, `parkedEdit.ts`).
  const edit = document.querySelector(".sheet[data-unsaved]");
  if (!unsaved(boxes(), edit ? [] : [loadSheetDraft(SEND_DRAFT)])) { go(); return; }
  void askConfirm(ask).then((yes) => { if (yes) go(); });
}
