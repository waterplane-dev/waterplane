/**
 * Cockpit opened at one session (R-tabs-029): its row right under the repo's docked header, ringed for a moment. A pinned
 * file or a row that is not drawn has only its repo: the header at the top then.
 *
 * The header is docked over its rows, and with its counts and simulators it can be as tall as the list. Where it and the
 * row do not fit together it is undocked for this visit, or it would cover the very row that was asked for.
 *
 * What stands over the row (tiles, leftover worktrees) arrives after the list does, so the place is held until the
 * person touches the screen or `HOLD_MS` are over.
 */
const HOLD_MS = 3000;
const RING_MS = 3000;
const INPUTS = ["pointerdown", "touchstart", "wheel", "keydown"] as const;

/** How far the list must move so the row stands under the header, and whether the header may stay docked. Pure. */
export function landing(o: { list: number; head: number; row: number }): { docked: boolean; under: number } {
  const docked = o.head + o.row <= o.list;
  return { docked, under: docked ? o.head : 0 };
}

/** False: the repo is not in this list. */
export function landInCockpit(list: HTMLElement, repo: string, sid: string | null): boolean {
  const group = list.querySelector<HTMLElement>(`[data-group="${CSS.escape(repo)}"]`);
  if (!group) return false;
  const row = sid ? list.querySelector<HTMLElement>(`[data-sid="${CSS.escape(sid)}"]`) : null;
  const head = group.parentElement?.querySelector<HTMLElement>(".repo-group") ?? null;
  const place = (): void => {
    let under = 0;
    if (row && head) {
      const at = landing({ list: list.clientHeight, head: head.offsetHeight, row: row.offsetHeight });
      if (at.docked) delete head.dataset.undocked; else head.dataset.undocked = "";
      under = at.under;
    }
    const off = (row ?? group).getBoundingClientRect().top - list.getBoundingClientRect().top - under;
    if (Math.abs(off) > 1) list.scrollTop += off;
  };
  place();
  if (row) { row.dataset.asked = ""; setTimeout(() => { delete row.dataset.asked; }, RING_MS); }
  const t0 = performance.now();
  let raf = 0;
  const stop = (): void => { cancelAnimationFrame(raf); for (const ev of INPUTS) window.removeEventListener(ev, stop, true); };
  for (const ev of INPUTS) window.addEventListener(ev, stop, { capture: true, passive: true });
  const hold = (): void => {
    if (!list.isConnected || performance.now() - t0 > HOLD_MS) { stop(); return; }
    place();
    raf = requestAnimationFrame(hold);
  };
  raf = requestAnimationFrame(hold);
  return true;
}
