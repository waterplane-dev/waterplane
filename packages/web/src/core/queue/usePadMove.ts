/** The prompt pad's mover (`padMove.ts`) on this phone: its storage, its link, and what the notice reads. */
import { useEffect } from "react";
import { padHoldsAllOf, parsePad } from "@waterplane/shared";
import { isDemo } from "../../demo/mode";
import { bindPadLeft, setPadLeft } from "../../features/padleft";
import { clearSheetDraft, loadPadDoc, loadSheetDraft, writePadDoc } from "../../outbox";
import { createStore } from "../../sdk/store.ts";
import { desktopHeard, desktopHolds, onSettingsChange } from "../../settings";
import { LS, lsGet, lsJson, lsSet, lsSetChecked } from "../../storage";
import { subscribeSync } from "../../syncState";
import { movePad } from "../../webapi/webapiPad";
import { dropUnreadPad, keepUnreadPad, loadPadAsks, loadUnreadPad, noteDesktopPad, savePadAsks } from "./padKeep.ts";
import { createPadMover, heldNotes, NO_ANSWER, padKeyOf, parsePadMoved, withAnswered, withMoved, type PadEditorDraft, type PadHeld, type PadMovedDoc } from "./padMove.ts";

/** The moves not answered yet (`LS.padMoved`); `core/launcher/PadMovedRow.tsx` draws them. */
export const padMoved = createStore<PadMovedDoc>(parsePadMoved(lsJson<unknown>(LS.padMoved, null)));

function saveMoved(next: PadMovedDoc): void {
  if (next === padMoved.get()) return;
  padMoved.set(next);
  lsSet(LS.padMoved, JSON.stringify(next));
}
export const answerPadMoved = (): void => saveMoved(withAnswered(padMoved.get()));

// ── Where the notes are ──────────────────────────────────────────────

/** The removed pad editor's draft keys. Nothing writes them any more; an older bundle in another tab still may. */
const EDITOR = "pad.editor";
function editorDraft(): PadEditorDraft | null {
  const words = loadSheetDraft(EDITOR);
  return words.trim() ? { words, id: loadSheetDraft(`${EDITOR}.id`), cwd: loadSheetDraft(`${EDITOR}.cwd`) } : null;
}
/** Only the draft this page found when it opened: one that changes since is being typed in that other tab. */
const foundDraft = JSON.stringify(editorDraft());

function read(): PadHeld {
  const draft = editorDraft();
  return { doc: loadPadDoc(), asks: loadPadAsks(), draft: JSON.stringify(draft) === foundDraft ? draft : null };
}
function write(next: PadHeld, was: PadHeld): boolean {
  if (next.doc !== was.doc) {
    keepUnreadPad(lsGet(LS.pad)); // this write leaves out whatever could not be read
    if (!writePadDoc(next.doc)) return false;
  }
  if (next.asks !== was.asks) savePadAsks(next.asks);
  if (was.draft && !next.draft) for (const k of [EDITOR, `${EDITOR}.id`, `${EDITOR}.cwd`]) clearSheetDraft(k);
  return true;
}

// ── What stays ───────────────────────────────────────────────────────

/** Kept on disk: with the link down after a reload, the notes that could not move are still named. */
function showLeft(why: ReadonlyMap<string, string>): void {
  const notes = heldNotes(read()).flatMap((note) => { const key = padKeyOf(note), w = why.get(key); return w ? [{ key, note, why: w }] : []; });
  setPadLeft({ notes, unread: loadUnreadPad() });
}
function saveLeft(why: ReadonlyMap<string, string>): void {
  const keep = JSON.stringify([...why].filter(([, w]) => w !== NO_ANSWER));
  if (keep !== (lsGet(LS.padStuck) ?? "[]")) lsSet(LS.padStuck, keep);
  showLeft(why);
}
function savedLeft(): Map<string, string> {
  const raw = lsJson<unknown>(LS.padStuck, []);
  return new Map(Array.isArray(raw) ? raw.filter((x): x is [string, string] => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string") : []);
}

const mover = createPadMover({
  ready: () => desktopHeard.get() && ((desktopHolds(LS.pad) ?? "") === (lsGet(LS.pad) ?? "") || padHoldsAllOf(loadPadDoc(), parsePad(desktopHolds(LS.pad)))),
  read, write,
  keepRaw: () => !loadPadDoc().notes.length || lsGet(LS.padRaw) !== null || lsSetChecked(LS.padRaw, lsGet(LS.pad) ?? "[]"),
  send: movePad,
  landed: (moved) => saveMoved(withMoved(padMoved.get(), moved)),
  stuck: saveLeft,
});

/** Runs on every connect, and whenever the pad changes: an older bundle on another phone can still write notes. */
export function usePadMove(connected: boolean): void {
  useEffect(() => {
    if (isDemo()) return;
    keepUnreadPad(lsGet(LS.pad));
    showLeft(savedLeft());
    return bindPadLeft({
      retry: () => mover.retry(),
      // The pad is written once without it, or the next look at the pad finds the same text again.
      putAway: () => { dropUnreadPad(); writePadDoc(loadPadDoc()); },
    });
  }, []);
  useEffect(() => {
    if (!connected || isDemo()) return;
    const kick = () => { noteDesktopPad(desktopHolds(LS.pad)); void mover.kick(); };
    const off = [onSettingsChange(kick, [LS.pad]), subscribeSync(kick), desktopHeard.subscribe(kick)];
    void mover.connected();
    return () => { mover.disconnected(); for (const f of off) f(); };
  }, [connected]);
}
