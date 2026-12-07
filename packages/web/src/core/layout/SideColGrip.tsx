/**
 * The side column's left edge, as a handle (`sideColumn.ts`, R-layout-041):
 * drag it, or focus it and press ←/→ (Shift for bigger steps); a double-click
 * puts back the default. `SideGrip.tsx`'s shape, mirrored: dragging LEFT
 * widens the column.
 *
 * The width is ONE CSS variable on `<html>`, `--sess-col-w`, which the wide
 * stylesheet clamps against the pane (`--sess-col`: never less than
 * `SIDE_COL_TERM_FLOOR_PX` of terminal). A drag writes the variable every move
 * (the terminal refits on its own debounce, so a drag is one SIGWINCH at its
 * end) and stores the width once, on release, in the synced `sideColWidth`
 * pref — which `useSideColumn` mirrors back to the variable, and which
 * `auto`'s room test reads. Drawn only while the column is (an absolute child
 * of the session `.screen`: no flex item, no whole-bars entry).
 */
import { useRef } from "react";
import { prefRef, setPref } from "../prefs.ts";
import { track } from "../../usage.ts";
import { SIDE_COL_PX, SIDE_COL_STEP_PX, clampSideCol } from "./sideColumn.ts";

export const SIDE_COL_VAR = "--sess-col-w";

function apply(w: number): number {
  const v = clampSideCol(w);
  document.documentElement.style.setProperty(SIDE_COL_VAR, `${v}px`);
  return v;
}

export function SideColGrip({ width }: { width: number }) {
  const live = useRef(width);
  live.current = width;
  const save = (v: number) => { setPref("sideColWidth", v); };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startW = prefRef("sideColWidth").current;
    let w = startW;
    document.documentElement.classList.add("ws-resizing");
    const move = (ev: PointerEvent) => { w = apply(startW - (ev.clientX - startX)); };
    const up = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
      document.documentElement.classList.remove("ws-resizing");
      if (w !== startW) { track("action:sidecolumn.drag"); save(w); }
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Left widens: the edge moves the way the arrow points.
    const dir = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    save(apply(live.current + dir * SIDE_COL_STEP_PX * (e.shiftKey ? 5 : 1)));
  };

  const reset = () => { track("action:sidecolumn.reset"); save(apply(SIDE_COL_PX)); };

  return (
    <div
      className="sess-col-grip"
      role="separator"
      aria-orientation="vertical"
      aria-label="Header column width: drag, or arrow keys; double-click resets"
      title="Drag to resize the column · double-click for the default width"
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={reset}
    />
  );
}
