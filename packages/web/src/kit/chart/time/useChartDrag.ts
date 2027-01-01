/**
 * One gesture for every chart over time: a tap (or a mouse passing over) picks a value, a sideways drag marks a stretch
 * and lifting zooms to it. An upward or downward drag is the page's scroll (`touch-action: pan-y`), and the browser
 * then cancels the pointer: nothing was picked and nothing zooms. Nor with two fingers down: `pan-y` turns the browser's
 * own pinch off, so a pinch lands here, and a stretch between two fingers is one nobody dragged.
 *
 * A second tap on what is picked lets it go: a finger never leaves a chart the way a mouse does.
 */
import { useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { DRAG_PX } from "./timeGeom.ts";

export interface ChartDrag {
  /** The marked stretch in the drawing's own x, while a finger drags. */
  sel: [number, number] | null;
  on: {
    onPointerDown: (e: RPointerEvent<SVGSVGElement>) => void;
    onPointerMove: (e: RPointerEvent<SVGSVGElement>) => void;
    onPointerUp: (e: RPointerEvent<SVGSVGElement>) => void;
    onPointerCancel: (e: RPointerEvent<SVGSVGElement>) => void;
    onPointerLeave: (e: RPointerEvent<SVGSVGElement>) => void;
  };
}

/** This close to it a tap is on it. */
export const FINGER_PX = 16;

/**
 * `width` is the drawing's own; `onPick(null)` is the mouse leaving, or a second tap. No `onZoom`: a drag reads along the chart instead.
 *
 * `picked`: whether a tap at this place is on what the chart has picked now. Pass it wherever the pick can also change
 * without a tap (a key, a zoom, new data); without it the place of the last tap is remembered here.
 */
export function useChartDrag({ width, onPick, onZoom, picked }: {
  width: number;
  onPick: (x: number | null, y: number) => void;
  onZoom?: (x0: number, x1: number) => void;
  picked?: (x: number, y: number) => boolean;
}): ChartDrag {
  /** The one pointer that drags, where it began, whether that was on the pick, and whether it has picked on its way. */
  const start = useRef<{ id: number; x: number; again: boolean; picked: boolean } | null>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const near = (x: number, y: number) => !!last.current && Math.abs(last.current.x - x) <= FINGER_PX && Math.abs(last.current.y - y) <= FINGER_PX;
  const down = useRef(new Set<number>());
  const [sel, setSel] = useState<[number, number] | null>(null);
  const at = (e: RPointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), k = width / (b.width || 1);
    return { x: Math.max(0, Math.min(width, (e.clientX - b.left) * k)), y: (e.clientY - b.top) * k };
  };
  const end = () => { start.current = null; setSel(null); };
  /** Not a tap after all: what the finger picked on its way goes too. */
  const drop = () => { if (start.current?.picked) { last.current = null; onPick(null, 0); } end(); };
  return {
    sel,
    on: {
      onPointerDown(e) {
        // The first finger of a touch: whatever an earlier one left behind is over.
        if (e.isPrimary) down.current.clear();
        down.current.add(e.pointerId);
        if (down.current.size > 1) { drop(); return; }
        const { x, y } = at(e);
        // Asked now: on a chart without a zoom the finger's first tremble picks, and that is not a second tap. A mouse
        // has picked by passing over, so its click is never one.
        start.current = { id: e.pointerId, x, again: e.pointerType !== "mouse" && (picked ?? near)(x, y), picked: false };
        // Keeps the drag when it runs past the edge; a synthetic pointer has nothing to capture.
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
      },
      onPointerMove(e) {
        const { x, y } = at(e), s = start.current;
        if (s == null) { if (e.pointerType === "mouse") onPick(x, y); return; }
        if (e.pointerId !== s.id) return;
        if (!onZoom) { s.picked = true; onPick(x, y); } else if (sel || Math.abs(x - s.x) >= DRAG_PX) setSel([s.x, x]);
      },
      onPointerUp(e) {
        const { x, y } = at(e), s = start.current;
        down.current.delete(e.pointerId);
        if (s == null || e.pointerId !== s.id) return;
        const tap = Math.abs(x - s.x) < DRAG_PX, off = tap && s.again;
        last.current = off || (!tap && onZoom) ? null : { x, y };
        if (!tap && onZoom) onZoom(Math.min(s.x, x), Math.max(s.x, x)); else if (off) onPick(null, 0); else onPick(x, y);
        end();
      },
      onPointerCancel(e) { down.current.delete(e.pointerId); if (start.current?.id === e.pointerId) drop(); },
      onPointerLeave(e) { if (e.pointerType === "mouse" && start.current == null) onPick(null, 0); },
    },
  };
}
