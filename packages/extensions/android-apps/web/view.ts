/**
 * Where the Android apps screen stands: the list (all of it, the apps that need the person, or one repo's) or one
 * app's page. Module state, not the sheet's: the Build sheet opens over the page and unmounts it, and the way back
 * must land on that page. The page is ONE Back step, armed at the tap (`armStep`).
 */
import { armStep, core, createStore, type AppsDoorCut } from "@waterplane/sdk";
import type { AppRow, Group } from "./appList.ts";
import { APPS_SHEET } from "./state.ts";

export interface AppsView {
  cut: AppsDoorCut;
  /** The app whose page is open, by the row's key. */
  page: string | null;
  /** Its repo: where the screen falls back to when no app answers to that key any more. */
  repo?: string;
  /** Where each row stood at the first tap: a tapped row stays under the finger until the list is left (R-ui-149). */
  held: ReadonlyMap<string, Group> | null;
}
const START: AppsView = { cut: { kind: "all" }, page: null, held: null };
export const view = createStore<AppsView>(START);

let step: ((afterMs?: number) => void) | null = null;
function dropStep(): void { const s = step; step = null; s?.(); }

/** The door: open the screen on a cut, or straight on one app's page. That page is then the screen itself, not a step over the
 *  list: Back from it goes to where the door was. */
export function openApps(cut: AppsDoorCut, on?: Pick<AppRow, "key" | "repo">): void {
  step = null; // a step of an earlier visit went with the screen it stood over
  view.set({ ...START, cut, page: on?.key ?? null, repo: on?.repo });
  core().nav.open(APPS_SHEET);
}
/** Another screen opens over this one, and may lead here a second time (a page, the Build sheet, that build's app): what puts this
 *  visit back when Back returns to it, its armed step included, or the page's own arrow would leave the screen past the list. */
export function keepPlace(): () => void {
  const was = view.get(), armed = step;
  return () => { view.set(was); step = armed; };
}
export function closeApps(): void {
  dropStep();
  view.set(START);
  core().nav.close(APPS_SHEET);
}
/** One app's page over the list. */
export function openPage(row: Pick<AppRow, "key" | "repo">): void {
  if (view.get().page === row.key) return;
  view.set({ ...view.get(), page: row.key, repo: row.repo, held: null });
  step ??= armStep(() => { step = null; view.set({ ...view.get(), page: null }); });
}
/** The page's own arrow. */
export function closePage(): void {
  view.set({ ...view.get(), page: null });
  dropStep();
}
/** The sheet's one way out: the page first, then the screen (the Back gesture's order too). */
export function stepBack(): void { if (view.get().page && step) closePage(); else closeApps(); }
export const setCut = (cut: AppsDoorCut): void => view.set({ ...view.get(), cut, held: null });
export function hold(groups: ReadonlyMap<string, Group>): void {
  if (!view.get().held) view.set({ ...view.get(), held: groups });
}
