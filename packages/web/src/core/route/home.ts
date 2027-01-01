/**
 * The top-left button's one verb: go to the start page (R-tabs-023). The button is mounted beside `App` and holds none of
 * its setters, so a tap is COUNTED here and `useRoute` answers the count — `homeAsked` is also what the start page
 * reads to know it was asked for by hand, being already on it included.
 */
import { createStore } from "../../sdk/store.ts";
import { leaveTyped } from "./leaveTyped";

/** How many times the start page was asked for since the app started. One writer: `goHome`. */
export const homeAsked = createStore(0);

export const HOME_ASK = {
  title: "Leave what you are writing?",
  lines: ["The start page closes this screen. The text you are editing here is not saved yet."],
  confirmLabel: "Leave it", cancelLabel: "Stay here",
};

/** The tap. Counted once the person really goes: a sheet with unsaved writing asks first, and "stay here" counts nothing. */
export function goHome(): void { leaveTyped(() => homeAsked.set((n) => n + 1), HOME_ASK); }

/** The route's half: `move` closes the sheet and leaves the session, unless the start page is what is on screen
 *  (`there`), where the list scrolls to its top instead (`SessionsView`). */
export function answerHome(there: () => boolean, move: () => void): () => void {
  return homeAsked.subscribe(() => { if (!there()) move(); });
}
