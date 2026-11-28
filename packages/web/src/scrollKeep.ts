/**
 * Back lands where the list was: the scroll position of a sheet, kept per Back-stack entry.
 *
 * A sheet unmounts under whatever opens over it (App returns one overlay at a time), so a
 * swipe back from a session started out of the backlog remounted the backlog at its TOP —
 * the row you had scrolled to was gone (owner report 2026-11-26). The launcher had its own fix
 * (`launcherScroll`, `data-scroll-own` there); this is the same promise for every sheet.
 *
 * - **Recorded as you scroll**, by the entry on screen: every scroll inside a `.sheet` files its
 *   offset under `routeStack`'s depth and key, with the element named by its PATH below the sheet.
 * - **Restored only on a RETURN** (`scrollLanded(…, "return")`, from the pop): a fresh open, a push
 *   or a door that re-opens a sheet starts at the top, and forgets whatever that depth held.
 * - **Waits for the content**: a list read from the host may be short for a moment. An offset is put
 *   back once the element is tall enough to hold it, for up to `RESTORE_MS`; a touch, wheel or key
 *   in the meantime ends the restore — the person has taken over.
 * - The terminal and the reader are not sheets and keep their own scroll rules (`web-term`).
 */
import { routeStack } from "./backStep.ts";

/** How long a return keeps trying to put an offset back while its list fills. */
export const RESTORE_MS = 3000;
/** A sheet node that was already in the document when Back was pressed is the screen LEAVING —
 *  skipped this long, unless React kept the very node (then it is the one coming back). */
export const STALE_MS = 300;

type Spots = Map<string, number>;
const memory = new Map<number, { key: string; spots: Spots }>();

/** Element shape the path needs — the DOM's, narrowed so node tests can build one. */
export interface PathNode {
  tagName: string;
  className?: unknown;
  parentElement: PathNode | null;
  children?: ArrayLike<PathNode>;
}

function sig(el: PathNode): string {
  const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/)[0] ?? "" : "";
  return cls ? `${el.tagName.toLowerCase()}.${cls}` : el.tagName.toLowerCase();
}

/** The element's path below `root`: each step's tag and FIRST class, with its index among siblings of that
 *  signature. State classes after the first may come and go; a path that moves only fails to restore. */
export function pathBelow(el: PathNode, root: PathNode): string | null {
  const parts: string[] = [];
  let n: PathNode | null = el;
  while (n && n !== root) {
    const p: PathNode | null = n.parentElement;
    if (!p) return null;
    const s = sig(n);
    let i = 0;
    const kids = p.children ?? [];
    for (let j = 0; j < kids.length; j++) { const k = kids[j]!; if (k === n) break; if (sig(k) === s) i++; }
    parts.unshift(`${s}:${i}`);
    n = p;
  }
  return n === root ? parts.join(">") : null;
}

/** Where to put a kept offset, or null while the element cannot hold it yet. */
export function restoreTop(kept: number, scrollHeight: number, clientHeight: number): number | null {
  return scrollHeight - clientHeight >= kept ? kept : null;
}

/** File one offset under the entry on screen. */
export function noteScroll(depth: number, key: string, path: string, top: number): void {
  let m = memory.get(depth);
  if (!m || m.key !== key) { m = { key, spots: new Map() }; memory.set(depth, m); }
  if (top > 0) m.spots.set(path, top); else m.spots.delete(path);
}

/** What a return to `depth` showing `key` gets back; entries above it are closed and forgotten. */
export function takeKept(depth: number, key: string): Spots | null {
  for (const d of [...memory.keys()]) if (d > depth) memory.delete(d);
  const m = memory.get(depth);
  return m && m.key === key && m.spots.size ? new Map(m.spots) : null;
}

/** A push or a fresh open at `depth`: that entry and everything above it start at the top. */
export function forgetFrom(depth: number): void {
  for (const d of [...memory.keys()]) if (d >= depth) memory.delete(d);
}

// ── the DOM half ────────────────────────────────────────────────────────

let restoring: (() => void) | null = null;

function onScroll(e: Event): void {
  if (restoring) return; // our own writes, and a list's clamp while it fills, are not the person's position
  const el = e.target;
  if (!(el instanceof HTMLElement)) return;
  const sheet = el.closest<HTMLElement>(".sheet");
  if (!sheet || el.closest("[data-scroll-own]")) return;
  const path = el === sheet ? "" : pathBelow(el, sheet);
  if (path === null) return;
  const d = routeStack.depth;
  noteScroll(d, routeStack.keys[d] ?? "", path, el.scrollTop);
}

function find(path: string, stale: Set<Element>, early: boolean): HTMLElement | null {
  for (const sheet of document.querySelectorAll<HTMLElement>(".sheet")) {
    if (early && stale.has(sheet)) continue;
    const el = resolvePath(sheet, path);
    if (el) return el as unknown as HTMLElement;
  }
  return null;
}

/** `pathBelow`'s inverse: walk down from `root` — one child scan per step, never the whole tree. */
export function resolvePath(root: PathNode, path: string): PathNode | null {
  if (path === "") return root;
  let n: PathNode = root;
  for (const part of path.split(">")) {
    const c = part.lastIndexOf(":");
    const s = part.slice(0, c), want = Number(part.slice(c + 1));
    const kids = n.children ?? [];
    let i = 0, hit: PathNode | null = null;
    for (let j = 0; j < kids.length; j++) {
      const k = kids[j]!;
      if (sig(k) !== s) continue;
      if (i++ === want) { hit = k; break; }
    }
    if (!hit) return null;
    n = hit;
  }
  return n;
}

function restore(spots: Spots): void {
  restoring?.();
  const stale = new Set<Element>(document.querySelectorAll(".sheet"));
  const t0 = performance.now();
  let raf = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    for (const ev of INPUTS) window.removeEventListener(ev, stop, true);
    if (restoring === stop) restoring = null;
  };
  restoring = stop;
  for (const ev of INPUTS) window.addEventListener(ev, stop, { capture: true, passive: true });
  const tick = () => {
    const age = performance.now() - t0;
    for (const [path, top] of [...spots]) {
      const el = find(path, stale, age < STALE_MS);
      if (!el) continue;
      const at = restoreTop(top, el.scrollHeight, el.clientHeight);
      if (at === null) continue;
      el.scrollTop = at;
      spots.delete(path);
    }
    if (spots.size && age < RESTORE_MS) raf = requestAnimationFrame(tick);
    else stop();
  };
  raf = requestAnimationFrame(tick);
}

const INPUTS = ["pointerdown", "touchstart", "wheel", "keydown"] as const;

/** Called by the routing code each time it lands on an entry (`landRoute.ts`). */
export function scrollLanded(depth: number, key: string, how: "push" | "open" | "stay" | "return"): void {
  if (how === "push" || how === "open") { forgetFrom(depth); return; }
  if (how !== "return" || typeof document === "undefined") return;
  const spots = takeKept(depth, key);
  if (spots) restore(spots);
}

let started = false;
/** Start recording (once, from `main.tsx`). */
export function startScrollKeep(): void {
  if (started || typeof document === "undefined") return;
  started = true;
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
}
