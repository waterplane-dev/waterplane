import { test } from "node:test";
import assert from "node:assert/strict";
import { columnFrame, columnPath, seam } from "./splotFrame.ts";

const day = (d, v) => ({ t: new Date(2026, 11, d).getTime(), v, day: `2026-12-${d}` });

test("R-usage-025: the frame uses the whole width, and its top is a round number whose half is one too", () => {
  const { p, ticks } = columnFrame({ width: 420, height: 170, points: [day(1, 3), day(2, 37)] });
  assert.deepEqual(ticks, [0, 20, 40]);
  assert.equal(p.x, 0);
  assert.equal(p.w, 420);
  assert.equal(p.py(40), 20);
  assert.equal(p.py(0), 148);
});

test("a share's axis is fixed at 0 to 100, never fitted; a count's half is whole", () => {
  assert.deepEqual(columnFrame({ width: 9, height: 99, points: [day(1, 4)], yMax: 100 }).ticks, [0, 50, 100]);
  assert.deepEqual(columnFrame({ width: 9, height: 99, points: [day(1, 1)], whole: true }).ticks, [0, 1, 2]);
});

test("a running week's axis covers the days it still has, so a column does not fill the chart", () => {
  const { p } = columnFrame({ width: 800, height: 170, points: [day(1, 5)], domain: { from: day(1).t, to: day(8).t } });
  assert.equal(Math.round(p.slot), 100);
  assert.equal(Math.round(p.px(day(1).t)), 50);
});

test("a column has a round top and a square foot; nothing is drawn for zero", () => {
  assert.equal(columnPath(10, 20, 10, 50), "M10.0,70.0V23.0Q10.0,20.0 13.0,20.0H17.0Q20.0,20.0 20.0,23.0V70.0Z");
  assert.equal(columnPath(10, 20, 10, 0), "");
  assert.equal(seam(20), 1);
  assert.equal(seam(1), 0);
});

test("a mean that stands over the columns is inside the axis", () => {
  const { p, ticks } = columnFrame({ width: 420, height: 170, points: [day(1, 3), day(2, 9)], peak: 11.2 });
  assert.deepEqual(ticks, [0, 8, 16]);
  assert.ok(p.py(11.2) >= p.y);
});

test("the value labels move to the right only when a column at the left would run through them", () => {
  const f = (a, b) => columnFrame({ width: 420, height: 170, points: [day(1, a), day(2, 1), day(3, 1), day(4, 1), day(5, 1), day(6, 1), day(7, b)] }).right;
  assert.deepEqual([f(9, 1), f(9, 9), f(1, 9), f(1, 1)], [true, false, false, false]);
});
