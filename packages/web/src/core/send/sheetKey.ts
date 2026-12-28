/**
 * Which opening of the send sheet a seed belongs to. A seed that comes while the sheet is open (another app hands a prompt over) starts the
 * sheet over: it keeps its words in its own state, and would write them back over the ones just put in the draft.
 */
import type { SendSeed } from "../../sendIntent";
import { noteShown } from "./settle.ts";

const keys = new WeakMap<SendSeed, string>();
export function sheetKeyOf(seed: SendSeed): string {
  let k = keys.get(seed);
  if (k === undefined) { keys.set(seed, (k = Math.random().toString(36).slice(2))); noteShown(seed); } // asked for as the sheet is drawn
  return k;
}
/** What is left of a seed after a part of it was queued is the same opening: the sheet stays as it is. */
export function sameSheet(was: SendSeed, now: SendSeed): SendSeed {
  keys.set(now, sheetKeyOf(was));
  return now;
}
