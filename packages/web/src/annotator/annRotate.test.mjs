// Rotating the picture a quarter turn (`annRotate.ts`): every mark must still
// cover the same pixels of the picture after the turn, or the agent is pointed
// at the wrong thing.
import test from "node:test";
import assert from "node:assert/strict";

import { rotateMarkCW } from "./annRotate.ts";

const W = 400, H = 300;
const m = (tool, x0, y0, x1, y1, extra = {}) => ({ tool, x0, y0, x1, y1, color: "#ff2d2d", ...extra });

test("a point on a W×H picture lands at (H − y, x) on the H×W one", () => {
  const r = rotateMarkCW(m("arrow", 10, 20, 390, 290), H);
  assert.deepEqual({ x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 }, { x0: 280, y0: 10, x1: 10, y1: 390 });
});

test("the top-left corner goes to the top-right, the picture's corners stay on the picture", () => {
  const r = rotateMarkCW(m("rect", 0, 0, W, H), H);
  // New picture is H wide, W tall.
  for (const v of [r.x0, r.x1]) assert.ok(v >= 0 && v <= H);
  for (const v of [r.y0, r.y1]) assert.ok(v >= 0 && v <= W);
  assert.deepEqual([r.x0, r.y0], [H, 0]);
});

test("four quarter turns put every mark back where it was, angle and words kept", () => {
  const start = m("text", 37, 81, 37, 81, { text: "look here", angle: 0.4, id: 7 });
  let r = start, w = W, h = H;
  for (let i = 0; i < 4; i++) { r = rotateMarkCW(r, h); [w, h] = [h, w]; }
  assert.deepEqual(r, start);
});
