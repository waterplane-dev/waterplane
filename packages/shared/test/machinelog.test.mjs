// The desktop's record of itself (`machinelog.ts`): a window cut into steps, for the machine and for each local model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanMachineLine, machineSteps } from "../dist/index.js";

const M = 60_000, T = 1_800_000_000_000;
const m = (min, o) => ({ k: "m", at: T + min * M, t: 64, ...o });
const l = (min, ...names) => ({ k: "l", at: T + min * M, ms: names.map((n) => ({ n, b: 10, v: 8 })) });

test("R-desktop-034 a step is the mean and the highest of its minutes; a stretch without a line is a break", () => {
  const h = machineSteps([m(1, { c: 10, d: 90 }), m(2, { c: 30, d: 70 }), m(9, { c: 50 }), m(10, { c: 50 })], T, T + 10 * M, 5, T + 10 * M);
  assert.deepEqual(h.cpu, [20, null, null, null, 50]);
  assert.deepEqual(h.cpuMax, [30, null, null, null, 50]);
  assert.equal(h.diskFree[0], 70, "the lowest free space");
});

test("R-local-models-008 several models at once: each its own stretch, and 0 where the runner answered without it", () => {
  const lines = [l(0, "a"), l(1, "a", "b"), l(2, "b"), l(3, "b"), { k: "l", at: T + 4 * M, ms: null }];
  const h = machineSteps(lines, T, T + 6 * M, 6, T + 6 * M);
  const by = Object.fromEntries(h.models.map((x) => [x.name, x]));
  assert.deepEqual(by.a.spans, [[T, T + 2 * M]]);
  assert.deepEqual(by.b.spans, [[T + M, T + 4 * M]]);
  assert.deepEqual(by.a.held, [10, 10, 0, 0, null, null], "not answering is a break, not an unload");
});

test("R-local-models-008 a model loaded before the window is carried in, for at most the gap", () => {
  const h = machineSteps([l(-1, "a")], T, T + 10 * M, 10, T + 10 * M);
  assert.deepEqual(h.models[0].spans, [[T, T + 2 * M]]);
});

test("R-local-models-008 answers add up per step, and an answer with no known model keeps its own row", () => {
  const a = (min, name, o, om) => ({ k: "a", at: T + min * M, m: name, q: 1, o, om, i: 5, im: 1 });
  const h = machineSteps([a(0, "x", 100, 1000), a(1, "x", 50, 1000), a(1, null, 7, 10), a(99, "x", 1, 1)], T, T + 4 * M, 2, T + 4 * M);
  assert.deepEqual([h.models[0].name, h.models[0].out, h.models[0].outMs, h.models[0].requests], ["x", [150, 0], [2000, 0], [2, 0]]);
  assert.equal(h.models[1].name, null);
});

test("R-desktop-034 each graphics card is its own line", () => {
  const h = machineSteps([m(1, { gs: [{ n: "4090", p: 80, u: 20, t: 24 }, { n: "3090", p: 0, u: 1, t: 24 }] })], T, T + M, 1, T + M);
  assert.deepEqual(h.cards.map((c) => [c.name, c.busy[0], c.used[0], c.total]), [["4090", 80, 20, 24], ["3090", 0, 1, 24]]);
});

test("a line that cannot be read is dropped, never repaired", () => {
  for (const bad of [null, {}, { k: "m", at: 1 }, { k: "l", at: 1, ms: 3 }, { k: "a", at: 1, m: "x", q: -1 }, { k: "z", at: 1 }]) assert.equal(cleanMachineLine(bad), null);
});

test("R-desktop-034 the highest memory of a step is kept beside its mean", () => {
  const h = machineSteps([m(1, { u: 20 }), m(2, { u: 60 })], T, T + 4 * M, 2, T + 4 * M);
  assert.deepEqual([h.used, h.usedMax], [[40, null], [60, null]]);
});

test("R-desktop-034 minutes at the CPU's limit are the same however wide the window: 7 days never say less than the 24 hours inside them", () => {
  const D = 1440, now = T + 7 * D * M, sum = (v) => v.reduce((a, b) => a + b, 0);
  // Two minutes in every nine at the limit, over the last 30 hours; the desktop was on for no more than that.
  const lines = Array.from({ length: 30 * 60 }, (_, i) => m(7 * D - i, { c: i % 9 < 2 ? 97 : 20 })).reverse();
  const at = (hours) => machineSteps(lines, now - hours * 60 * M + 12_345, now, 240, now);
  const [h6, h24, d7] = [6, 24, 168].map((h) => sum(at(h).cpuFullMs));
  assert.ok(Math.abs(h24 / M - 320) <= 2, `${h24 / M} minutes`);
  assert.ok(h6 < h24 && h24 < d7, `${h6} ${h24} ${d7}`);
  assert.ok(Math.abs(d7 / M - 400) < 1);
  assert.ok(Math.abs(sum(at(168).measuredMs) / M - 30 * 60) < 1, "a step is only as long as it was recorded");
});

test("R-local-models-008 a step says whether the runner answered, also with no model at all", () => {
  const h = machineSteps([l(0), { k: "l", at: T + 3 * M, ms: null }], T, T + 6 * M, 6, T + 6 * M);
  assert.deepEqual(h.runner, [true, true, true, false, false, false]);
});
