import { test } from "node:test";
import assert from "node:assert/strict";
import { areaPath, barAt, calloutX, crosses, edgesOf, escapeOn, lastIn, linePath, nearestIndex, niceTop, onOneClock, pctTop, refPlace, runsOf, stackRuns, timeTicks, tracksOf, valueAt, zoomSpan } from "./timeGeom.ts";
import { recordStart, statsOf, stepPts } from "./steps.ts";
import { TIME_HINT, atText, axisLabels, barWords, fewWords, lengthText, momentText, stretchWords, tickText } from "./timeWords.ts";

const id = (v) => v;
const H = 3_600_000, D = 24 * H;

test("a stretch nobody measured cuts the line, and is never bridged (R-desktop-034)", () => {
  assert.deepEqual(runsOf([[0, 1], [1, 2], [2, null], [3, 4]]), [[[0, 1], [1, 2]], [[3, 4]]]);
  assert.deepEqual(runsOf([[0, null], [1, null]]), []);
  assert.deepEqual(runsOf([]), []);
});

test("a zoomed line keeps one point beyond each edge, so it runs off the chart", () => {
  const pts = [0, 1, 2, 3, 4, 5].map((t) => [t, t]);
  assert.deepEqual(runsOf(pts, { from: 2.5, to: 3.5 }), [[[2, 2], [3, 3], [4, 4]]]);
});

test("paths: M then L, the area closed to the floor", () => {
  const run = [[0, 1], [10, 3]];
  assert.equal(linePath(run, id, id), "M0.0,1.0L10.0,3.0");
  assert.equal(areaPath(run, id, id), "M0.0,1.0L10.0,3.0L10.0,0.0L0.0,0.0Z");
  assert.equal(areaPath([], id, id), "");
});

test("a stack adds up in values; a hole in one series is 0, a hole in all of them is a gap", () => {
  const [a, b] = stackRuns([[[0, 1], [1, null], [2, null], [3, 5]], [[0, 2], [1, 3], [2, null], [3, 1]]]);
  assert.deepEqual(a.top, [[[0, 1], [1, 0]], [[3, 5]]]);
  assert.deepEqual(b.top, [[[0, 3], [1, 3]], [[3, 6]]]);
  assert.deepEqual(b.base, [[[0, 1], [1, 0]], [[3, 5]]]);
});

test("the axis tops are whole and never under the peak", () => {
  for (const v of [0.3, 1, 3, 7, 14, 95, 118, 420, 9_999]) assert.ok(niceTop(v) >= v * 0.999, String(v));
  assert.equal(niceTop(118), 160);
  assert.equal(niceTop(0, true), 2);
  assert.equal(niceTop(3, true) % 2, 0);
  assert.equal(niceTop(2025), 3000);
  for (let v = 1; v < 1e7; v *= 1.013) assert.ok(v / niceTop(v) > 0.6, `${v} reaches ${(v / niceTop(v)).toFixed(2)} of the height`);
  for (let v = 1; v < 5000; v++) {
    const top = niceTop(v, true);
    assert.ok(top >= v * 0.999 && top % 2 === 0 && (v < 10 || v / top > 0.6), `${v}: ${top}`);
  }
  // Money is labelled in whole cents, so the half of a small axis is one.
  for (let c = 10; c < 100; c++) assert.ok(Math.abs((niceTop(c / 1000) * 50) % 1) < 1e-9, `${c / 10} cents: ${niceTop(c / 1000)}`);
  assert.deepEqual([3, 26, 51].map(pctTop), [25, 50, 100]);
});

test("time labels are whole local instants inside the span, no more than asked", () => {
  const from = new Date(2026, 11, 29, 9, 7).getTime();
  for (const len of [H, 6 * H, D, 7 * D, 30 * D, 90 * D]) {
    const { at, days } = timeTicks({ from, to: from + len }, 4);
    assert.ok(at.length >= 1 && at.length <= 5, `${len}: ${at.length}`);
    for (const t of at) {
      assert.ok(t >= from && t <= from + len);
      const d = new Date(t);
      assert.equal(days ? d.getHours() + d.getMinutes() : d.getMinutes() % 5, 0);
    }
  }
});

test("time labels stay on midnight across a clock change", () => {
  const { at } = timeTicks({ from: new Date(2026, 9, 22).getTime(), to: new Date(2026, 9, 29).getTime() }, 8);
  assert.ok(at.every((t) => new Date(t).getHours() === 0));
});

test("a drag zooms either way, inside the whole; a tiny one does not", () => {
  const whole = { from: 0, to: 100 };
  assert.deepEqual(zoomSpan(60, 20, whole, 10), { from: 20, to: 60 });
  assert.deepEqual(zoomSpan(-5, 50, whole, 10), { from: 0, to: 50 });
  assert.equal(zoomSpan(50, 55, whole, 10), null);
});

test("a pick lands on the nearest step, a gap included; the end dot is the last measured one", () => {
  const pts = [[0, 1], [10, null], [20, 3], [30, null]];
  assert.equal(nearestIndex(pts, 11), 1);
  assert.equal(nearestIndex([], 5), -1);
  assert.deepEqual(lastIn(pts, { from: 0, to: 30 }), [20, 3]);
  assert.equal(lastIn(pts, { from: 5, to: 15 }), null);
});

test("words: a length, a tick, a moment", () => {
  assert.deepEqual([31 * 60_000, 6.1 * H, 30 * H, 77 * H, 0].map(lengthText), ["31 min", "6.1 h", "30 h", "3.2 days", "0 min"]);
  const t = new Date(2026, 11, 24, 14, 5).getTime();
  assert.equal(tickText(t, true, { from: t, to: t + 7 * D }), "Thu 24");
  assert.equal(momentText(t, H), "14:05");
  assert.match(momentText(t, 7 * D), /^Thu .*14:05$/);
});

test("a history's steps are drawn at their middle, and its figures skip what was not measured", () => {
  const pts = stepPts({ from: 100, stepMs: 10 }, [1, null, 5], 2);
  assert.deepEqual(pts, [[105, 2], [115, null], [125, 10]]);
  assert.deepEqual(statsOf(pts), { mean: 6, max: 10, maxAt: 125, min: 2, minAt: 105, last: 10 });
  assert.equal(statsOf([[1, null]]), null);
});

test("a row's track is left out where nothing was recorded (R-local-models-008)", () => {
  const s = { from: 10, to: 100 };
  assert.deepEqual(tracksOf(s, []), [[10, 100]]);
  assert.deepEqual(tracksOf(s, [[0, 20], [40, 50], [90, 120]]), [[20, 40], [50, 90]]);
  assert.deepEqual(tracksOf(s, [[0, 200]]), []);
});

test("a stacked band draws its edge only where it has height (R-local-models-008)", () => {
  const top = [[0, 1], [1, 1], [2, 4], [3, 1], [4, 1], [5, 1], [6, 3]], base = top.map(([t]) => [t, 1]);
  assert.deepEqual(edgesOf(top, base), [[[1, 1], [2, 4], [3, 1]], [[5, 1], [6, 3]]]);
  assert.deepEqual(edgesOf([[0, 0], [1, 0]], [[0, 0], [1, 0]]), []);
});

test("over more than a day a midnight names its day (R-desktop-034)", () => {
  const night = new Date(2026, 11, 30).getTime(), s = (h) => ({ from: night - h * H, to: night + h * H });
  assert.equal(tickText(night, false, s(24)), "Wed 30");
  assert.equal(tickText(night + 12 * H, false, s(24)), "12:00");
  assert.equal(tickText(night, false, s(12)), "00:00");
});

test("a record younger than the span fills the chart from its own start (R-desktop-034)", () => {
  const w = { from: 0, to: 100 * H };
  assert.equal(recordStart({ ...w, oldest: 60 * H }), 60 * H);
  assert.equal(recordStart({ ...w, oldest: 99.9 * H }), 99 * H, "never under an hour");
  for (const oldest of [null, -5, 2 * H, 101 * H]) assert.equal(recordStart({ ...w, oldest }), null);
  assert.equal(recordStart({ from: 0, to: H, oldest: H / 2 }), null);
});

test("a pick goes with its bar: another span, a zoom away from it or a model that left never leaves a name without one", () => {
  const bars = [[0, 10], [20, 40]];
  assert.equal(barAt(bars, 30, { from: 0, to: 100 }), 1);
  assert.equal(barAt(bars, 30, { from: 50, to: 100 }), -1);
  assert.equal(barAt(bars, 15, { from: 0, to: 100 }), -1);
  assert.equal(barAt([], 30, { from: 0, to: 100 }), -1);
});

test("a bar cut by the chart's edge says it went on, and never passes for a whole load", () => {
  const t = (h, d = 24) => new Date(2026, 10, d, h, 0).getTime(), s = { from: t(10), to: t(14) };
  assert.equal(barWords([t(11), t(12)], s, true), "11:00 to 12:00, 60 min");
  assert.equal(barWords([t(10), t(12)], s, true), "from before 10:00 to 12:00, at least 2 h");
  assert.equal(barWords([t(11), t(14)], s, false), "11:00 to after 14:00, at least 3 h");
  assert.equal(barWords([t(11), t(14)], s, true), "11:00 until now, 3 h");
  assert.match(barWords([t(11), t(12, 26)], { from: t(0, 20), to: t(0, 28) }, false), /^Tue .*11:00 to Thu .*12:00, 2 days$/);
});

test("a picked moment's words stay clear of the axis label and inside the chart", () => {
  assert.equal(calloutX(200, 40, 30, 358), 200);
  assert.equal(calloutX(5, 40, 30, 358), 58);
  assert.equal(calloutX(5, 40, 0, 358), 20);
  assert.equal(calloutX(357, 40, 30, 358), 338);
  assert.equal(calloutX(100, 340, 30, 358), null);
});

test("each line says its own value at the picked time, never another moment's", () => {
  const own = [[0, 1], [10, 2], [20, 3], [30, 4]], late = [[20, 7], [30, 8]], off = [[5, 9], [15, 9]];
  assert.deepEqual([own, late, off].map((p) => valueAt(p, 20)), [3, 7, null]);
  assert.deepEqual([own, late, off].map((p) => valueAt(p, 0)), [1, null, null], "by its place in the row the late line would say 7");
  assert.equal(valueAt([[0, null]], 0), null);
});

test("a stack of lines with different times adds up what belongs together", () => {
  const a = [[0, 1], [10, 2], [20, 3]], b = [[10, 5], [20, 6]];
  assert.deepEqual(onOneClock([a, b]), [a, [[0, null], [10, 5], [20, 6]]]);
  assert.deepEqual(stackRuns(onOneClock([a, b]))[1].top, [[[0, 1], [10, 7], [20, 9]]]);
  assert.equal(onOneClock([a, a])[1], a, "nothing is copied when they agree");
});

test("a line is found in a label's place also where it only passes through between two points", () => {
  const box = { x0: 0, x1: 40, y0: 50, y1: 62 };
  assert.equal(crosses([[0, 55], [100, 55]], id, id, box), true);
  assert.equal(crosses([[-10, 0], [50, 100]], id, id, box), true, "steep, with no point inside");
  assert.equal(crosses([[0, 70], [100, 0]], id, id, { ...box, x1: 5 }), false);
  assert.equal(crosses([[60, 55], [100, 55]], id, id, box), false);
  assert.equal(crosses([[0, null], [20, null], [60, 55]], id, id, box), false, "a gap is no line");
});

test("a zoomed axis names both its ends with day and time, and a tick gives way to them (R-desktop-034)", () => {
  const t = (d, h) => new Date(2026, 11, d, h).getTime(), z = { from: t(23, 14), to: t(26, 9) };
  const at = [24, 25, 26].map((d) => t(d, 0));
  const zoomed = axisLabels(z, at, true, 420, true);
  assert.deepEqual([zoomed[0].label, zoomed[0].x, zoomed[0].lean], ["Wed 23 14:00", 0, "start"]);
  assert.deepEqual([zoomed.at(-1).label, zoomed.at(-1).x, zoomed.at(-1).lean], ["Sat 26 09:00", 420, "end"]);
  assert.deepEqual(zoomed.slice(1, -1).map((a) => a.label), ["Fri 25"]);
  assert.deepEqual(axisLabels(z, at, true, 420).map((a) => a.label), ["Thu 24", "Fri 25", "Sat 26"], "as before while nothing is zoomed");
  assert.match(axisLabels({ from: t(1, 6), to: t(26, 9) }, [], true, 420, true)[0].label, /\b1\b.* 06:00$/);
});

test("the stretch a zoomed chart shows, in words", () => {
  const t = (d, h) => new Date(2026, 11, d, h).getTime();
  assert.equal(stretchWords({ from: t(31, 14), to: t(31, 15) }, t(31, 20)), "14:00 to 15:00");
  assert.match(stretchWords({ from: t(30, 14), to: t(31, 15) }, t(31, 20)), /30.* 14:00 to .*31.* 15:00$/);
});

test("a limit's words keep clear of the end dot, and go where no line runs", () => {
  const flat = (v) => [[0, v], [400, v]], at = (all) => refPlace(all, id, id, 60, 100, 400, true);
  assert.deepEqual(at([flat(120)]), { left: false, under: false, x: 390 });
  assert.deepEqual(at([[[0, 120], [200, 120], [220, 50], [400, 50]]]), { left: true, under: false, x: 56 }, "a line at the right only");
  assert.deepEqual(at([flat(50)]), { left: false, under: true, x: 390 }, "one right over the limit, all along");
  assert.deepEqual(at([flat(50), flat(70)]), { left: false, under: false, x: 390 }, "nowhere free");
  assert.equal(refPlace([], id, id, 60, 100, 400, false).x, 400, "no end dot to keep clear of");
  assert.equal(refPlace([], id, id, 10, 100, 400, true).under, true, "no room over the top line");
});

test("Escape lets the picked value go, then leaves the zoom, then belongs to Back", () => {
  assert.deepEqual([escapeOn(true, true), escapeOn(false, true), escapeOn(true, false), escapeOn(false, false)], ["pick", "zoom", "pick", null]);
});

test("a moment is worded by how much time is on screen, and names its day once the clock alone does not (R-desktop-034)", () => {
  const t0 = new Date(2026, 11, 29, 12, 0).getTime(), now = t0 + D, s = (days) => ({ from: t0, to: t0 + days * D });
  assert.equal(atText(t0 + 2 * H, s(1), now), "at 14:00");
  assert.match(atText(t0 + 2 * H, s(1), now + D), /^on .*29.* at 14:00$/, "the same stretch, looked at a day later");
  assert.equal(atText(t0 + 2 * H, s(3), now), "on Tue at 14:00");
  assert.match(atText(t0 + 2 * H, s(3), now + 9 * D), /^on .*29.* at 14:00$/, "a weekday long ago is no day");
  assert.match(atText(t0 + 2 * H, s(7), now), /^on .*29.* at 14:00$/);
  assert.match(atText(t0, s(30), now), /^on .*29[^:]*$/);
});

test("too few readings to draw are one sentence with every figure", () => {
  const when = (t) => `at ${t}`, fmt = (v) => `${v} /s`;
  assert.equal(fewWords([{ label: "a", pts: [[1, 5], [2, null]] }], fmt, when), "Only one reading, at 1 (a): too little to draw.");
  assert.equal(fewWords([{ label: "a", pts: [[1, 5]] }, { label: "b", pts: [[1, null], [2, 7]] }], fmt, when), "Too little to draw. a: 5 /s at 1; b: 7 /s at 2.");
});

test("the hint names no gesture only a finger has: the same charts stand in VS Code", () => assert.match(TIME_HINT, /^pick a /));
