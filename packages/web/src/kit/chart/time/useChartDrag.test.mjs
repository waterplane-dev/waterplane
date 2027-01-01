import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "../../../../../../scripts/lib-tsload.mjs";

const { useChartDrag } = await import("./useChartDrag.ts");

/** The hook's own handlers over a chart 300 wide; `log` is what the chart was told. */
function chart(zooms = true, picked) {
  const log = [];
  let on;
  const C = () => { on = useChartDrag({ width: 300, picked, onPick: (x) => log.push(["pick", x]), ...(zooms ? { onZoom: (a, b) => log.push(["zoom", a, b]) } : {}) }).on; return null; };
  renderToStaticMarkup(createElement(C));
  const svg = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 300 }), setPointerCapture() {} };
  const ev = (pointerId, clientX) => ({ pointerId, clientX, clientY: 5, isPrimary: pointerId === 1, pointerType: "touch", currentTarget: svg });
  return { log, down: (id, x) => on.onPointerDown(ev(id, x)), move: (id, x) => on.onPointerMove(ev(id, x)), up: (id, x) => on.onPointerUp(ev(id, x)), cancel: (id) => on.onPointerCancel(ev(id, 0)) };
}

test("one finger: a tap picks, a drag zooms", () => {
  const c = chart();
  c.down(1, 100); c.up(1, 102);
  c.down(1, 100); c.move(1, 150); c.up(1, 200);
  assert.deepEqual(c.log, [["pick", 102], ["zoom", 100, 200]]);
});

test("a second finger ends the drag: nothing zooms and nothing is picked, whichever is lifted first", () => {
  for (const order of [[1, 2], [2, 1]]) {
    const c = chart();
    c.down(1, 100); c.down(2, 250); c.move(1, 90); c.move(2, 280);
    for (const id of order) c.up(id, id === 1 ? 90 : 280);
    assert.deepEqual(c.log, []);
    c.down(1, 50); c.up(1, 50);
    assert.deepEqual(c.log, [["pick", 50]], "the next touch is a new one");
  }
});

test("a page scroll that starts on a chart without a zoom leaves nothing picked", () => {
  const c = chart(false);
  c.down(1, 100); c.move(1, 101); c.cancel(1);
  assert.deepEqual(c.log.at(-1), ["pick", null]);
});

test("a second tap on what is picked lets it go, a tap elsewhere moves it, and a third picks again", () => {
  for (const zooms of [true, false]) {
    const c = chart(zooms), tap = (x) => { c.down(1, x); c.move(1, x + 1); c.up(1, x); return c.log.at(-1); };
    assert.deepEqual([tap(100), tap(104), tap(104), tap(200), tap(205)], [["pick", 100], ["pick", null], ["pick", 104], ["pick", 200], ["pick", null]]);
  }
});

test("a chart that says itself what is picked: its own column, however wide", () => {
  let col = 2;
  const c = chart(false, (x) => Math.floor(x / 60) === col), tap = (x) => { c.down(1, x); c.up(1, x); return c.log.at(-1); };
  assert.deepEqual(tap(175), ["pick", null]);
  col = null; // let go by something else: the next tap there picks
  assert.deepEqual(tap(175), ["pick", 175]);
});
