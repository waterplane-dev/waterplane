/** Where the Backlog screen is, as plain data: the pages, what each one shows, and how the address keeps it. */
import type { WaitingAim } from "../../waitingWork.ts";
import type { WaitingHash } from "../../routing.ts";
import type { WaitingCut, WaitingGroup, WaitingPlace } from "../../waiting/index.ts";

export type SortKey = "newest" | "oldest" | "value" | "cheapest";

/** One page. `list` is the six groups, a group's name its page, `unsent` what is still on this phone, `week` the next seven days. */
export interface Page {
  /** Never reused in a run: what its Back step is filed under. */
  id: number;
  at: "list" | WaitingPlace | "cut" | "item" | "week";
  q: string;
  /** The search field is open. */
  find: boolean;
  /** The lit chip: a value on "Waits for your tap", an outcome on "Finished". */
  chip: string | null;
  sort: SortKey;
  cut?: WaitingCut;
  /** The item's key. */
  item?: string;
}

/** `pages[0]` is what the screen was opened on, and has no Back step: Back from it leaves the screen. */
export interface Place { repo: string | null; pages: readonly Page[] }

export const pageOf = (id: number, at: Page["at"], more: Partial<Page> = {}): Page => ({ id, at, q: "", find: false, chip: null, sort: "newest", ...more });
export const LIST_PLACE: Place = { repo: null, pages: [pageOf(0, "list")] };

/** Pages over a group that are not worth a reload, and where a search of the list means nothing. */
const NO_ADDRESS: ReadonlySet<Page["at"]> = new Set(["item", "cut", "week"]);

export const topOf = (p: Place): Page => p.pages[p.pages.length - 1]!;

/** A page over the one on top. A search goes along from the list to a group: its number counted what the search left. */
export function pushed(p: Place, page: Page): Place {
  const top = topOf(p);
  const along = top.at === "list" && !NO_ADDRESS.has(page.at) ? { q: top.q, find: top.find } : {};
  return { ...p, pages: [...p.pages, { ...page, ...along }] };
}

/** That page and everything over it gone; the first one stays. */
export function withoutPage(p: Place, id: number): Place {
  const i = p.pages.findIndex((x) => x.id === id);
  return i > 0 ? { ...p, pages: p.pages.slice(0, i) } : p;
}

export const patched = (p: Place, patch: Partial<Page>): Place => ({ ...p, pages: [...p.pages.slice(0, -1), { ...topOf(p), ...patch }] });

/** The page a door asks for; null = the whole list. */
export function aimedPage(aim: WaitingAim, id: number): Page | null {
  if (aim.item) return pageOf(id, "item", { item: aim.item });
  if (aim.keys) return pageOf(id, "cut", { cut: { keys: aim.keys, label: aim.label ?? "These" } });
  return aim.group ? pageOf(id, aim.group) : null;
}

/** The screen as a door opens it. Each opening has an id of its own, the whole list too: one covered by another keeps its scroll. */
export const openedPlace = (aim: WaitingAim, id: number): Place => ({ repo: aim.repo ?? null, pages: [aimedPage(aim, id) ?? pageOf(id, "list")] });

// ── The address ──────────────────────────────────────────────────────

const GROUPS: readonly WaitingGroup[] = ["notrun", "tap", "running", "self", "repeats", "finished"];
/** What the four tabs of the old screen wrote there; its Activity and Backlog tabs are the list. */
const OLD_TAB: Readonly<Record<string, WaitingPlace>> = { queued: "unsent", scheduled: "self" };

/** What the address keeps: the last group on the way to where it is. A cut or an item is a tap's, and not worth a reload. */
export function hashOf(p: Place): WaitingHash {
  const page = [...p.pages].reverse().find((x) => !NO_ADDRESS.has(x.at))?.at as "list" | WaitingPlace | undefined;
  return { ...(page && page !== "list" ? { page } : {}), ...(p.repo ? { repo: p.repo } : {}) };
}

/** Back to where the address says: the list, with the group as one step over it. */
export function placeOfHash(h: WaitingHash, id: number): Place {
  const at = h.page && (h.page === "unsent" || (GROUPS as readonly string[]).includes(h.page) ? (h.page as WaitingPlace) : OLD_TAB[h.page]);
  return { repo: h.repo ?? null, pages: [pageOf(0, "list"), ...(at ? [pageOf(id, at)] : [])] };
}
