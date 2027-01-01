/** A picked column is let go by a second tap on it, however far apart the two taps are on it. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "../../../../../scripts/lib-tsload.mjs";

const alias = { "@waterplane/kit": "web/src/kit/index.ts", "@waterplane/sdk": "web/src/sdk/index.ts" };
registerHooks({
  resolve: (spec, ctx, next) => next(alias[spec] ? new URL(`../../../../${alias[spec]}`, import.meta.url).href : spec, ctx),
});
const { DayFrame } = await import("./DayFrame.tsx");
const { ClockChart } = await import("./Bars.tsx");
const { zeroCost, zeroTotals } = await import("@waterplane/shared");

const find = (n, is) => {
  if (Array.isArray(n)) { for (const c of n) { const f = find(c, is); if (f) return f; } return null; }
  return !isValidElement(n) ? null : is(n) ? n : find(n.props.children, is);
};
/** What the foot says after each tap: each tap is made in a render, and the next one shows its answer. */
function taps(Chart, props, xs) {
  const said = [];
  let i = 0;
  const C = () => {
    const el = Chart(props), foot = find(el, (e) => "hint" in e.props && "zoomed" in e.props);
    if (i > 0) said[i - 1] = foot.props.at ? "picked" : null;
    if (i < xs.length) {
      const svg = { getBoundingClientRect: () => ({ left: 0, top: 0, width: props.width }), setPointerCapture() {} };
      const ev = { pointerId: 1, clientX: xs[i++], clientY: 5, isPrimary: true, pointerType: "touch", currentTarget: svg };
      const { onPointerDown, onPointerUp } = find(el, (e) => e.type === "svg").props;
      onPointerDown(ev); onPointerUp(ev);
    }
    return null;
  };
  renderToStaticMarkup(createElement(C)); // a pick set while it renders renders it again, with its state kept
  assert.equal(said.length, xs.length, "every tap changed something");
  return said;
}

test("days: a second tap anywhere on the picked column lets it go", () => {
  const points = [1, 2, 3].map((d) => ({ day: `2026-12-0${d}`, t: new Date(2026, 11, d).getTime(), v: d }));
  const props = { points, width: 390, fmt: String, label: "x", at: (p) => p.day, children: () => null };
  assert.deepEqual(taps(DayFrame, props, [150, 240]), ["picked", null]);
});

test("the clock: a second tap anywhere on the picked hour lets it go", () => {
  const slots = Array.from({ length: 24 }, () => ({ ...zeroTotals(), input: 5, cost: zeroCost() }));
  assert.deepEqual(taps(ClockChart, { slots, width: 960, money: false, tag: "today" }, [82, 118]), ["picked", null]);
});
