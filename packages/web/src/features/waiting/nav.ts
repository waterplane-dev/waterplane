/**
 * Where the Backlog screen is, and every way to move in it. One writer of `place`.
 *
 * List → group → item are one Back step each, armed at the tap (`armStep`, as the Setup check): a page opened over
 * the screen and closed again must come back to the group, not one level too far down. The page the screen was opened
 * ON has no step: Back from it goes where the tap came from. The address keeps the group and the repo, so a reload
 * lands on them; a bundle swap resumes from `rememberRoute`, so that is told too.
 */
import { armStep, core } from "../../sdk";
import { rememberRoute } from "../../resumeRoute";
import type { WaitingPlace } from "../../waiting";
import { placeInAddress } from "../../waitingWork";
import { LIST_PLACE, aimedPage, hashOf, openedPlace, pageOf, patched, placeOfHash, pushed, topOf, withoutPage, type Page, type SortKey } from "./placeLogic";
import { place } from "./store";

/** Page id → what takes its Back step away when it is left by a tap. */
const steps = new Map<number, () => void>();
const run = { nextId: 1, restored: false };

/** Page id → how far it was scrolled, and how many rows that took. Gone when the screen is left. */
export const scrolls = new Map<number, { top: number; shown: number }>();

const onTop = (): boolean => core().nav.overlay === "waiting";

/** Write the group and the repo into the address of the entry on top. */
export function keepAddress(): void {
  try {
    const p = new URLSearchParams(location.hash.replace(/^#/, ""));
    if (p.get("o") !== "waiting") return;
    const at = hashOf(place.get());
    for (const [k, v] of [["wt", at.page], ["wr", at.repo]] as const) { if (v) p.set(k, v); else p.delete(k); }
    const url = `${location.pathname}${location.search}#${p.toString()}`;
    history.replaceState(history.state, "", url);
    rememberRoute(url, Date.now());
  } catch { /* no history */ }
}

/** What the address says, once: at load, or when the route first lands (a bundle swap puts the address back after load). */
export function restorePlace(): void {
  if (run.restored) return;
  try {
    const h = placeInAddress();
    if (!h) return;
    run.restored = true;
    if (h.page || h.repo) place.set(placeOfHash(h, run.nextId++));
  } catch { /* no address */ }
}
export function addressOf() { restorePlace(); return hashOf(place.get()); }

function arm(id: number): void {
  steps.set(id, armStep(() => { steps.delete(id); scrolls.delete(id); place.set((p) => withoutPage(p, id)); }));
}

/** Give the pages a reload brought back their Back steps, and keep the address true after every Back. */
export function bootPlace(): () => void {
  restorePlace();
  run.restored = true;
  for (const p of place.get().pages.slice(1)) if (!steps.has(p.id)) arm(p.id);
  const later = (): void => { window.setTimeout(keepAddress, 0); };
  window.addEventListener("popstate", later);
  return () => window.removeEventListener("popstate", later);
}

function push(page: Page): void {
  place.set((p) => pushed(p, page));
  arm(page.id);
  keepAddress();
}

/** A group, or what is not sent yet, over the page on top. */
export const showGroup = (at: WaitingPlace): void => push(pageOf(run.nextId++, at));

/** The next seven days as a picture, over "Starts by itself". */
export function showWeek(): void { core().say.track("action:waiting.week"); push(pageOf(run.nextId++, "week")); }

/** Show an item's own page (`ItemPage`) over whatever is shown now; one Back step. */
export function showItemPage(key: string): void { open({ item: key }); }

/** The page a door asks for (nothing = the whole list): a step over this screen when it is on top, else the screen on it. */
export function open(aim: Parameters<typeof aimedPage>[0]): void {
  const id = run.nextId++;
  if (onTop()) {
    const page = aimedPage(aim, id);
    if (aim.repo !== undefined) place.set((p) => ({ ...p, repo: aim.repo ?? null }));
    if (page) push(page); else showList(aim.repo ?? null);
    return;
  }
  place.set(openedPlace(aim, id));
  core().nav.open("waiting");
}

/** The whole list, every page over it taken away. */
export function showList(repo: string | null = place.get().repo): void {
  for (const p of [...place.get().pages].reverse()) drop(p.id);
  place.set(openedPlace(repo ? { repo } : {}, run.nextId++));
  keepAddress();
}

function drop(id: number): void {
  const retire = steps.get(id);
  steps.delete(id);
  scrolls.delete(id);
  retire?.();
}

/** One step back, as the arrow does. */
export function backFromPage(): void {
  const p = place.get();
  if (p.pages.length === 1) { core().nav.close("waiting"); return; }
  const { id } = topOf(p);
  drop(id);
  place.set(withoutPage(p, id));
}

/** The screen was closed: it opens on the whole list next time. Covered, it keeps everything for the Back. */
export function leavePlace(): void {
  for (const p of place.get().pages) { steps.delete(p.id); scrolls.delete(p.id); }
  place.set(LIST_PLACE);
}

// ── What a page shows ────────────────────────────────────────────────

const patch = (p: Partial<Page>): void => place.set((at) => patched(at, p));
export function setRepo(repo: string | null): void { place.set((p) => ({ ...p, repo })); keepAddress(); }
export const setSearch = (q: string): void => patch({ q });
/** Opens the search field, or closes it and drops what was typed. */
export const toggleFind = (): void => patch(topOf(place.get()).find ? { find: false, q: "" } : { find: true });
export const setChip = (chip: string | null): void => patch({ chip });
export const setSort = (sort: SortKey): void => patch({ sort });
