/**
 * A tab's row pulled to the side by a finger (R-tabs-029; the rules are `repoCut.ts`'s). The row follows the finger and
 * the gap it leaves says what letting go will do. Written to the row's own element, never through React: the list draws
 * again with every tab that changes, and a pull must not wait for that. `touch-action: pan-y` (`09-strips.css`) leaves
 * scrolling to the browser; when it takes the finger for that, or the phone for its own Back at the screen's edge,
 * `pointercancel` puts the row back and nothing happens.
 */
import { useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { shownRepo } from "../../sessionTabs";
import { track } from "../../usage";
import { SWIPE_AT, SWIPE_MAX, pullDoes, pullKind, pullWords, repoCut, setRepoCut, type PullAct } from "./repoCut";

interface Pull { id: number; x: number; y: number; row: HTMLElement; side: boolean; does: PullAct | null }

function rest(row: HTMLElement): void {
  row.style.transform = ""; row.style.removeProperty("--pull");
  delete row.dataset.pull; delete row.dataset.pullSide; delete row.dataset.pullReady;
}

/** `toCockpit`: show this session, or a file's repo, in Cockpit. Absent: rows are not pulled here. */
export function useRowPull(toCockpit?: (repo: string, session: string | null) => void) {
  const pull = useRef<Pull | null>(null);
  /** The browser may still send the tap a finger's way ends in: it must not open the tab. */
  const pulledAt = useRef(0);
  if (!toCockpit) return {};
  const end = (): Pull | null => { const p = pull.current; pull.current = null; if (p) rest(p.row); return p; };
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      end();
      pulledAt.current = 0; // a new touch: its tap counts, however soon
      const row = (e.target as HTMLElement).closest<HTMLElement>("[data-repo]");
      if (row && e.isPrimary && e.pointerType !== "mouse") pull.current = { id: e.pointerId, x: e.clientX, y: e.clientY, row, side: false, does: null };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const p = pull.current;
      if (!p || p.id !== e.pointerId) return;
      const dx = e.clientX - p.x;
      if (!p.side) {
        const kind = pullKind(dx, e.clientY - p.y);
        if (kind === "scroll") { end(); return; }
        if (!kind) return;
        p.side = true;
      }
      const repo = p.row.dataset.repo ?? "", does = pullDoes(dx, repo, repoCut.get()), far = Math.abs(dx) >= SWIPE_AT;
      p.does = far ? does : null;
      if (!does) { rest(p.row); return; }
      p.row.dataset.pull = pullWords(does, shownRepo(repo));
      p.row.dataset.pullSide = dx > 0 ? "right" : "left";
      if (far) p.row.dataset.pullReady = ""; else delete p.row.dataset.pullReady;
      const at = Math.max(-SWIPE_MAX, Math.min(SWIPE_MAX, dx));
      p.row.style.transform = `translateX(${at}px)`;
      p.row.style.setProperty("--pull", `${Math.abs(at)}px`); // the words wrap inside the gap
    },
    onPointerUp: () => {
      const p = end();
      if (!p?.side) return;
      pulledAt.current = Date.now();
      if (!p.does) return;
      track(`action:start.pull.${p.does}`);
      const repo = p.row.dataset.repo ?? "";
      if (p.does === "cockpit") toCockpit(repo, p.row.dataset.tab ?? null); else setRepoCut(p.does === "only" ? repo : null);
    },
    onPointerCancel: () => { end(); },
    onClickCapture: (e: ReactMouseEvent<HTMLElement>) => { if (Date.now() - pulledAt.current < 400) { e.preventDefault(); e.stopPropagation(); } },
  };
}
