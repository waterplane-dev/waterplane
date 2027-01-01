/**
 * What the start page's box holds, each with one writer (this file): its words, the choices a
 * person made, the held files and the receipt. Words and choices are on disk at every change, files in IndexedDB, so a
 * reload, a killed tab and the trip through the annotator all come back to the same box.
 */
import { appendDictation } from "@waterplane/shared";
import { createStore } from "../../sdk/store.ts";
import { idbDel, idbGet, idbKeys, idbSet } from "../../idb.ts";
import { clearLoss, reportLoss } from "../../lossNotice.ts";
import { LS, lsGet, lsJson, lsDel, lsSetChecked, lsSetJson } from "../../storage.ts";
import { historyStep } from "../compose/composeHistory.ts";
import { createHeldFiles, type HeldFile } from "./heldFiles.ts";
import { NO_CHOICES, onlyMine, type StartChoices } from "./startLogic.ts";
import type { StartOffer } from "./startPlan.ts";
import type { SentRow, UndoStep } from "./startUndo.ts";

const WHAT = "start box draft";

export const startWords = createStore<string>(lsGet(LS.startBox) ?? "");
/** The one writer of the words: disk first, so what is on screen is what a reload finds. */
export function setStartWords(next: string): void {
  if (next) {
    if (lsSetChecked(LS.startBox, next)) clearLoss(`refused:${WHAT}`); else reportLoss({ kind: "refused", what: WHAT });
  } else lsDel(LS.startBox);
  startWords.set(next);
  if (next) startReceipt.set(null);
}
/** Behind what the box holds now, never over it; and behind the typed words while an earlier prompt stands there. */
export function addStartWords(text: string): void {
  const b = startBrowse.get();
  if (b.idx >= 0) setStartBrowse({ idx: b.idx, stash: appendDictation(b.stash, text) });
  setStartWords(appendDictation(startWords.get(), text));
}

/** Browsing the sent prompts: where it stands (-1: it does not) and the typed words it interrupted. On disk, since a
 *  step writes over the box's own words there and the box is gone under every sheet and session. */
export interface StartBrowse { idx: number; stash: string }
const NOT_BROWSING: StartBrowse = { idx: -1, stash: "" };
export const startBrowse = createStore<StartBrowse>(lsJson<StartBrowse | null>(LS.startStash, null) ?? NOT_BROWSING);
function setStartBrowse(next: StartBrowse): void {
  if (!lsSetChecked(LS.startStash, JSON.stringify(next))) reportLoss({ kind: "refused", what: WHAT });
  startBrowse.set(next);
}
export function endStartBrowse(): void { lsDel(LS.startStash); startBrowse.set(NOT_BROWSING); }
/** One step to an older (-1) or newer (1) sent prompt. */
export function stepStartHistory(history: readonly string[], dir: -1 | 1): void {
  const b = startBrowse.get();
  const s = historyStep({ history, idx: Math.min(b.idx, history.length - 1), compose: startWords.get(), stash: b.stash }, dir);
  if (!s) return;
  // The typed words are on disk in one place or the other at every moment between these two writes.
  if (s.idx < 0) { setStartWords(s.text); endStartBrowse(); return; }
  setStartBrowse({ idx: s.idx, stash: s.stash ?? b.stash });
  setStartWords(s.text);
}

/** What is on disk beside the words: what the person picked. What the words fill in is worked out from them (`fillIn`). */
interface Saved { choices: StartChoices }
function loadSaved(): StartChoices {
  const c = lsJson<Partial<Saved> | null>(LS.startChoices, null)?.choices;
  const whole = !!c && [c.repos, c.session, c.when, c.launch, c.act].every((x) => !!x && typeof x.by === "string") && Array.isArray(c.repos.v);
  return whole && startWords.get() ? onlyMine(c) : NO_CHOICES;
}
export const startChoices = createStore<StartChoices>(loadSaved());
export function setStartChoices(next: StartChoices): void { startChoices.set(next); lsSetJson(LS.startChoices, { choices: next } satisfies Saved); }

/** A start is on its way from the box into the queue (its files are being put there), or waits for a question's answer. */
export const starting = createStore(false);
export function setStarting(on: boolean): void { starting.set(on); }

/** What the picture sheet offers beside "Add": kept here, since the box is off the screen while that sheet is up. */
export const startOfferNow = createStore<StartOffer | null>(null);
export function setStartOffer(o: StartOffer | null): void { startOfferNow.set(o); }
export interface AfterAdd { meaning: string; /** What the tapped button named; the box's own only once it starts. */ choices: StartChoices; at: number }
/** "Add & start" was tapped and its picture is in the box: the box does the rest once it is on screen (`useStartBox.ts`),
 *  soon or not at all. */
export const startAfterAdd = createStore<AfterAdd | null>(null);
export function setStartAfterAdd(a: AfterAdd | null): void { startAfterAdd.set(a); }
export const AFTER_ADD_MS = 5000;
export const ADDED_ONLY = "The picture is in the box. Nothing was started.";

/** One line under the empty box after a start. `undo` puts the words, files and choices back. */
export interface StartReceipt { text: string; /** Said instead once none of its rows waits in the queue any more. */ sentText?: string; open?: () => void; sent?: SentRecord }
export interface SentRecord {
  /** The queue rows this start made, without the files' own. */
  rows: SentRow[];
  uploads: string[];
  words: string; choices: StartChoices; files: readonly HeldFile[];
}
export const startReceipt = createStore<StartReceipt | null>(null);
export function setStartReceipt(r: StartReceipt | null): void { startReceipt.set(r); }

/** An Undo the desktop was asked for and has not answered. Apart from the line: the next words put that away, and the
 *  question still has to end. */
export interface StartUndoing {
  sent: SentRecord;
  /** The rows asked about, and what clears those that are called off. */
  rows: Extract<UndoStep, { from: "desktop" }>[];
  /** Rows this phone's queue could not take out. */
  left: number;
  at: number;
  /** Nothing was heard for `UNDO_WAIT_MS`. */
  silent?: boolean;
}
export const startUndoing = createStore<readonly StartUndoing[]>([]);
export function setStartUndoing(list: readonly StartUndoing[]): void { startUndoing.set(list); }

const STORE = "uploads";
export const held = createHeldFiles({
  get: (k) => idbGet(STORE, k), set: (k, v) => idbSet(STORE, k, v), del: (k) => idbDel(STORE, k), keys: () => idbKeys(STORE),
});

/** The box is empty again: only after the send path took what was in it, or the person cleared it. */
export function emptyStartBox(): void {
  setStartWords("");
  endStartBrowse();
  resetChoices();
}
export function resetChoices(): void {
  startChoices.set(NO_CHOICES);
  lsDel(LS.startChoices);
}
