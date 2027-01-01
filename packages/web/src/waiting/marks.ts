/**
 * This phone's own marks on waiting work, as stores: what was put away here, and what a person said did run. The two
 * files beside this one own the storage; every writer stores the map they return, so no second read can disagree.
 */
import { createStore } from "../sdk/store.ts";
import { dismissRows, dismissedRows, undismissRows, type Dismissals } from "./activityDismiss.ts";
import { confirmedDoneRows, markRowsDone, type ConfirmedDone } from "./activityDone.ts";

/** Put away on this phone: item key → when. Only messages of its send queue are added (`wordsVerbs.ts`); the desktop
 *  keeps the rest. */
export const filed = createStore<Dismissals>(dismissedRows());
/** "It did run": item key → when a person said so. */
export const confirmedDone = createStore<ConfirmedDone>(confirmedDoneRows());

export const fileHere = (keys: readonly string[]): void => filed.set(dismissRows(keys, Date.now()));
export const bringBack = (keys: readonly string[]): void => filed.set(undismissRows(keys));
export const confirmDone = (keys: readonly string[]): void => confirmedDone.set(markRowsDone(keys));
