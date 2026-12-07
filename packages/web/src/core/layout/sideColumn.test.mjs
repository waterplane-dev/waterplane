// The side column's decision (R-layout-041): pure, no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { paneFitsColumn, sideColumnFlip, sideColumnLine, sideColumnMode, sideColumnOn, SIDE_COL_MIN_PANE_PX, SIDE_COL_PX, TERM_MIN_PX } from "./sideColumn.ts";

test("auto: the column leaves the terminal at least TERM_MIN_PX", () => {
  assert.equal(SIDE_COL_MIN_PANE_PX, SIDE_COL_PX + TERM_MIN_PX);
  assert.equal(paneFitsColumn(SIDE_COL_MIN_PANE_PX), true);
  assert.equal(paneFitsColumn(SIDE_COL_MIN_PANE_PX - 0.5), false);
  assert.equal(paneFitsColumn(Number.NaN), false);
  assert.equal(paneFitsColumn(Infinity), false);
});

test("auto with a default 320 px sidebar: a 1440 window stays stacked, 1512 and up gets the column", () => {
  assert.equal(sideColumnOn("auto", paneFitsColumn(1440 - 320), true), false);
  assert.equal(sideColumnOn("auto", paneFitsColumn(1512 - 320), true), true);
});

test("off (the default) and stacked never draw it; on does at any wide width; the phone layout never", () => {
  assert.equal(sideColumnOn("off", true, true), false);
  assert.equal(sideColumnOn("stacked", true, true), false);
  assert.equal(sideColumnOn("on", false, true), true);
  assert.equal(sideColumnOn("on", true, false), false);
  assert.equal(sideColumnOn("auto", true, false), false);
});

test("an experiment: unknown or absent is off, and off has no ☰ line", () => {
  assert.equal(sideColumnMode(null), "off");
  assert.equal(sideColumnMode("sideways"), "off");
  for (const m of ["auto", "on", "stacked"]) assert.equal(sideColumnMode(m), m);
  assert.equal(sideColumnLine("off", true), false);
  assert.equal(sideColumnLine("stacked", true), true);
  assert.equal(sideColumnLine("auto", false), false);
});

test("the ☰ line flips what is on screen, and hiding keeps the line (stacked, never off)", () => {
  assert.equal(sideColumnFlip(true), "stacked");
  assert.equal(sideColumnFlip(false), "on");
});

test("a dragged width: clamped to its range, and auto measures against it", async () => {
  const { clampSideCol, SIDE_COL_MIN_PX, SIDE_COL_MAX_PX } = await import("./sideColumn.ts");
  assert.equal(clampSideCol(Number.NaN), SIDE_COL_PX);
  assert.equal(clampSideCol(100), SIDE_COL_MIN_PX);
  assert.equal(clampSideCol(5000), SIDE_COL_MAX_PX);
  assert.equal(clampSideCol(500.4), 500);
  // A wider column needs a wider pane before auto turns it on.
  assert.equal(paneFitsColumn(1200, 420), true);
  assert.equal(paneFitsColumn(1200, 600), false);
  assert.equal(paneFitsColumn(600 + TERM_MIN_PX, 600), true);
});
