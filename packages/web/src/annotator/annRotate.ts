/**
 * Turning the picture a quarter turn clockwise, and every mark on it with it (R-images-029).
 *
 * The pure half is `rotateMarkCW` (node-tested, `annRotate.test.mjs`): a point (x, y) on a W×H
 * picture lands at (H − y, x) on the H×W one. Both corners of a box, an ellipse or a blur are
 * mapped, so an upright mark stays upright over the same pixels; a mark turned by knob mode keeps
 * its `angle`, because a w×h box turned by `a` is the same region as an h×w box turned by
 * `a + 90°`. A label's anchor moves with its point and its words stay upright, as typed.
 *
 * Turning is not an undo step: three more taps undo it, and undo keeps meaning "the last mark".
 */

import type { Mark } from "../annNote";
import type { AnnCtx } from "./annTypes";

export function rotateMarkCW<M extends Mark>(m: M, h: number): M {
  return { ...m, x0: h - m.y0, y0: m.x0, x1: h - m.y1, y1: m.x1 };
}

export function rotateActions(c: AnnCtx) {
  const { canvasRef, wrapRef, imgRef, setShapes, setMoveMode, setSelected, setTarget, setMoveNote, moveRef, setCropMode, setPendingCrop, cropDrag, setPendingText, setView, viewRef, fitRef, redraw } = c;

  async function rotateImage() {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !canvas.width || !canvas.height) return;
    const w = canvas.width, h = canvas.height;
    const off = document.createElement("canvas");
    off.width = h;
    off.height = w;
    const g = off.getContext("2d")!;
    g.translate(h, 0);
    g.rotate(Math.PI / 2);
    g.drawImage(img, 0, 0, w, h);
    try { imgRef.current = await createImageBitmap(off); } catch { imgRef.current = off; }
    // A half-made crop box or a held mark was placed on the old orientation and is let go; a label
    // being typed keeps its words (the last copy of them) and turns with the picture.
    cropDrag.current = null; setPendingCrop(null); setCropMode(false);
    moveRef.current = null; setMoveMode(false); setSelected(null); setTarget(null); setMoveNote(null);
    setPendingText((p) => p && { x: h - p.y, y: p.x });
    canvas.width = h;
    canvas.height = w;
    setShapes((prev) => prev.map((s) => rotateMarkCW(s, h)));
    const wrap = wrapRef.current?.getBoundingClientRect();
    if (wrap) {
      const k = Math.min(wrap.width / h, wrap.height / w);
      const fit = { k, tx: (wrap.width - h * k) / 2, ty: (wrap.height - w * k) / 2 };
      fitRef.current = fit;
      viewRef.current = fit; // `redraw` reads it before React re-renders
      setView(fit);
    }
    redraw();
  }

  return { rotateImage };
}
