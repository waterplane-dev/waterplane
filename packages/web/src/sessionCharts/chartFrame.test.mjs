/** A chart of things (subagents, skills) hands every tap to its things, so a second one on the picked thing lets it go. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "../../../../scripts/lib-tsload.mjs";

const { ThingSvg } = await import("./chartFrame.tsx");

test("a second tap on a picked subagent reaches it, and a mouse passing over picks nothing", () => {
  const taps = [], ctl = { setPick() {}, setZoom() {} };
  let on;
  const C = () => {
    on = ThingSvg({ ctl, ax: { breaks: [] }, w: 300, h: 100, label: "x", onTap: (x, y) => taps.push([x, y]), onStep() {}, children: null }).props;
    return null;
  };
  renderToStaticMarkup(createElement(C));
  const svg = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 300 }), setPointerCapture() {} };
  const ev = (clientX, pointerType = "touch") => ({ pointerId: 1, clientX, clientY: 40, isPrimary: true, pointerType, currentTarget: svg });
  for (const x of [100, 104]) { on.onPointerDown(ev(x)); on.onPointerUp(ev(x)); }
  assert.deepEqual(taps, [[100, 40], [104, 40]]);
  on.onPointerMove(ev(150, "mouse"));
  assert.equal(taps.length, 2);
});

test("Escape lets the picked subagent go, then leaves the zoom, then is Back's again", () => {
  const did = [];
  const press = (picked, zoom) => {
    let on, stopped = false;
    const C = () => {
      on = ThingSvg({ ctl: { zoom, setPick() {}, setZoom: (z) => did.push(["zoom", z]) }, ax: { breaks: [] }, w: 300, h: 100, label: "x", onTap() {}, onStep: () => did.push(["step"]), picked, letGo: () => did.push(["pick"]), children: null }).props;
      return null;
    };
    renderToStaticMarkup(createElement(C));
    on.onKeyDown({ key: "Escape", preventDefault: () => { stopped = true; } });
    return stopped;
  };
  const z = { from: 0, to: 1 };
  assert.deepEqual([press(true, z), press(false, z), press(false, null)], [true, true, false]);
  assert.deepEqual(did, [["pick"], ["zoom", null]]);
});
