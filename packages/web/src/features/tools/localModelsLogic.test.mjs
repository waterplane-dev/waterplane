/** The local models over time: words and sums (R-local-models-008). Built with the desktop's own rule, `machineSteps`. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { machineSteps } from "../../../../shared/dist/index.js";
import * as L from "./localModelsLogic.ts";

const MIN = 60_000, GB = 2 ** 30, T0 = 1_800_000_000_000;
const label = (n) => n ?? L.UNNAMED, when = (t) => `at +${Math.round((t - T0) / MIN)}`;
/** One line a minute for what is held; `held(m)` lists `[name, GB]` or null for no answer. */
const lines = (mins, held, answers = [], cards) => [
  ...Array.from({ length: mins }, (_, m) => [
    { k: "m", at: T0 + m * MIN, t: 64 * GB, ...(cards ? { gs: cards(m) } : {}) },
    { k: "l", at: T0 + m * MIN, ms: held(m)?.map(([n, b, v = b]) => ({ n, b: b * GB, v: v * GB })) ?? null },
  ]).flat(),
  ...answers.map(([m, name, o, om, i, im]) => ({ k: "a", at: T0 + m * MIN, m: name, q: 1, o, om, i, im })),
].sort((a, b) => a.at - b.at);
const doc = (l, mins, steps = mins) => ({ ok: true, oldest: T0, ...machineSteps(l, T0, T0 + mins * MIN, steps, T0 + mins * MIN) });

test("a colour follows its model: names give the first order, a newcomer takes a free one, a sixth has none (R-local-models-008)", () => {
  const a = L.colourSlots(new Map(), ["qwen", "gemma", null]);
  assert.deepEqual([...a], [["gemma", 1], ["qwen", 2]]);
  const b = L.colourSlots(a, ["alpha", "qwen", "b", "c", "d"]);
  assert.deepEqual([b.get("gemma"), b.get("qwen"), b.get("alpha"), b.get("d")], [1, 2, 3, undefined]);
  assert.equal(L.colourOf(b, "qwen"), "var(--chart-2)");
  assert.equal(L.colourOf(b, "d"), "var(--muted)");
  assert.notEqual(L.colourOf(b, null), L.colourOf(b, "d"));
});

test("names: the registry's path and :latest go, two that would read the same keep theirs", () => {
  const m = L.modelLabels(["mistral-nemo:latest", "hf.co/a/Qwen:Q4", "hf.co/b/Qwen:Q4", null]);
  assert.deepEqual([...m.values()], ["mistral-nemo", "hf.co/a/Qwen:Q4", "hf.co/b/Qwen:Q4", L.UNNAMED]);
});

test("loaded: the longest is named with its time, one alone is not 'the longest', and a zoom counts only what is inside", () => {
  const d = doc(lines(60, (m) => [["a", 4], ...(m < 20 ? [["b", 8]] : [])]), 60);
  assert.match(L.loadedTitle(d.models, label), /^a was loaded longest: (59|60) minutes$/);
  const z = L.cutTo(d, { from: T0 + 30 * MIN, to: T0 + 40 * MIN });
  assert.deepEqual(z.models.map((m) => m.name), ["a"]);
  assert.equal(L.loadedTitle(z.models, label), "a was loaded for 10 minutes");
  assert.equal(z.cpu.length, 10);
});

test("lengths of time as a headline says them", () => {
  assert.deepEqual([1, 59, 89, 6.1 * 60, 22.6 * 60, 77 * 60].map((m) => L.longText(m * MIN)), ["1 minute", "59 minutes", "89 minutes", "6.1 hours", "23 hours", "3.2 days"]);
  assert.equal(L.longText(5000), "less than a minute");
});

test("no answer from the runner is an unrecorded stretch, not an unloaded model", () => {
  const d = doc(lines(30, (m) => (m >= 10 && m < 20 ? null : [["a", 4]])), 30);
  const g = L.unrecorded(d);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].map((t) => (t - T0) / MIN), [10, 20]);
});

test("memory: two models that took turns inside one step were never held together", () => {
  const d = doc(lines(60, (m) => (m % 30 < 15 ? [["a", 40]] : [["b", 30]])), 60, 2);
  assert.equal(d.models.reduce((x, m) => x + m.held[0], 0), 70 * GB);
  const h = L.heldView(d);
  assert.equal(h.peak.bytes, 40 * GB);
  assert.equal(h.together.n, 1);
  assert.equal(L.heldTitle(h, 64 * GB, when), "The models held at most 40 of 64 GB, at +0");
});

test("memory: what is held at once adds up, and the graphics share is said", () => {
  const d = doc(lines(20, (m) => [["a", 40, 30], ...(m >= 5 && m < 10 ? [["b", 10, 10]] : [])]), 20), h = L.heldView(d);
  assert.deepEqual([h.peak.bytes / GB, h.together.n, when(h.peak.at)], [50, 2, "at +5"]);
  assert.match(L.onGpuText(d.models), /^7\d% of it was in graphics memory/);
});

test("speed: a sum over a sum, a gap where too little was written, and work without a name is never the fastest", () => {
  const d = doc(lines(10, () => [["a", 1], ["b", 1]], [[1, "a", 100, 1000, 0, 0], [2, "a", 100, 3000, 0, 0], [3, "b", 5, 20, 900, 1000], [4, null, 9000, 1000, 0, 0]]), 10);
  const a = d.models.find((m) => m.name === "a"), b = d.models.find((m) => m.name === "b");
  assert.equal(L.rateOf(a, "out"), 50);
  assert.equal(L.rateOf(b, "out"), null);
  assert.deepEqual(L.ratePts(d, a, "out").slice(0, 4).map(([, v]) => v && Math.round(v)), [null, 100, 33, null]);
  assert.equal(L.speedTitle(d.models, "out", label), "a writes 50 tokens a second");
  assert.equal(L.speedTitle(d.models, "in", label), "b reads 900 tokens a second");
  assert.equal(L.speedTitle(d.models.filter((m) => m.name === null), "out", label), "Writing ran at 9k tokens a second", "no headline is about a model without a name");
});

test("busy: several at once pass 100%, and the axis goes with them", () => {
  const d = doc(lines(4, () => [["a", 1], ["b", 1]], [[1, "a", 500, 50_000, 10, 1000], [1, "b", 700, 45_000, 10, 1000]]), 4), pts = d.models.map((m) => L.busyPts(d, m));
  assert.equal(L.busyTop(pts), 200);
  assert.equal(L.busyTop([[[0, 12]]]), 20);
  assert.equal(L.busyTitle(d.models, label), "The models worked 2 minutes and wrote 1.2k tokens");
  assert.equal(L.askedText(d.models), "2 requests, 20 tokens read.");
});

test("graphics cards: same names are numbered, the fullest is by share, a stretch with no reading is no cell", () => {
  const d = doc(lines(10, () => [["a", 1]], [], (m) => (m === 5 ? undefined : [{ n: "NVIDIA GeForce RTX 5090", p: 80, u: 10 * GB, t: 32 * GB }, { n: "NVIDIA GeForce RTX 5090", p: 10, u: 16 * GB, t: 32 * GB }, { n: "NVIDIA RTX A6000", p: 20, u: 20 * GB, t: 48 * GB }]))
    .filter((l) => l.k !== "m" || l.gs), 10);
  assert.deepEqual(L.cardLabels(d.cards.map((c) => c.name)), ["RTX 5090, card 1", "RTX 5090, card 2", "RTX A6000"]);
  assert.match(L.cardMemTitle(d, when), /^RTX 5090, card 2 was the fullest card: 16 of 32 GB, at /);
  assert.equal(L.cardBusyTitle(d.cards), "RTX 5090, card 1 was the busiest card: 80% on average");
  assert.ok(L.busyCells(d, d.cards[0].busy).length < 10);
});

test("nothing here: the model loaded last is found, whichever it was", () => {
  const d = doc(lines(30, (m) => (m < 5 ? [["a", 1]] : m < 12 ? [["b", 1]] : [])), 30);
  assert.deepEqual(L.lastLoaded(d), { name: "b", until: T0 + 12 * MIN });
  assert.equal(L.lastLoaded(doc([], 5)), null);
});

test("busy: a stretch nobody recorded has no share, not 0%, and a bar is measured by the time that was recorded", () => {
  // Off from hour 8 to 16 of 24, one bar every 18 minutes.
  const off = (l) => l.at > T0 + 8 * 60 * MIN && l.at < T0 + 16 * 60 * MIN;
  const d = doc(lines(24 * 60, () => [["a", 4]], [[60, "a", 10, 30_000, 0, 0]]).filter((l) => !off(l)), 24 * 60, 240), pts = L.busyPts(d, d.models[0]);
  const at = (h) => pts.reduce((b, p) => (Math.abs(p[0] - T0 - h * 60 * MIN) < Math.abs(b[0] - T0 - h * 60 * MIN) ? p : b))[1];
  assert.equal(at(12), null);
  assert.equal(at(4), 0);
  assert.ok(at(1) > 0);
  // 101 steps two by two: the odd one at the end is measured by itself, where it is.
  const z = L.busyPts({ ...d, from: 0, stepMs: MIN, cpu: Array(101).fill(1) }, { ...d.models[0], held: Array(101).fill(1), outMs: Array(101).fill(30_000), inMs: Array(101).fill(0) });
  assert.deepEqual(z.at(-1), [100.5 * MIN, 50]);
});

test("nothing loaded, nothing recorded and a runner that never answered are three sentences", () => {
  assert.match(L.noneWords(doc(lines(10, () => []), 10)).title, /^No local model was loaded/);
  assert.match(L.noneWords(doc([], 10)).title, /^Nothing was recorded/);
  assert.match(L.noneWords(doc(lines(10, () => null).map((l) => (l.k === "m" ? { ...l, c: 5 } : l)), 10)).title, /could not be asked/);
  const { runner, ...older } = doc(lines(10, () => null).map((l) => (l.k === "m" ? { ...l, c: 5 } : l)), 10);
  assert.match(L.noneWords(older).title, /^No local model was loaded/, "an older desktop does not say");
});

test("a headline's name is family and size; the legend's own where two would read the same", () => {
  const names = ["qwen3-vl:30b-a3b-instruct", "unsloth/Qwen3-30B-A3B-Instruct-GGUF:Q4_K_M", "gemma3:12b", "mistral-nemo:latest", "gpt-oss:20b"];
  assert.deepEqual(names.map(L.headName), ["qwen3-vl:30b", "Qwen3-30B", "gemma3:12b", "mistral-nemo", "gpt-oss:20b"]);
  const two = ["qwen3-vl:30b-a3b-instruct", "qwen3-vl:30b-a3b-thinking", "gemma3:12b", null];
  assert.deepEqual([...L.headNames(two).values()], [two[0], two[1], two[2], L.UNNAMED]);
});

test("work too rare to draw is a sentence with its count, its times and, with several models, who worked how long", () => {
  const d = doc(lines(10, () => [["a", 1], ["b", 1]], [[1, "a", 500, 60_000, 10, 0], [4, "b", 700, 120_000, 10, 0]]), 10), pts = d.models.map((m) => L.busyPts(d, m));
  assert.ok(L.filled(pts) >= 2 && L.filled(pts) <= 3);
  const t = L.fewBusyText(d, d.models, when, label);
  assert.match(t, /^2 requests, 20 tokens read, at \+\d/);
  assert.match(t, /\. b: 2 minutes, a: 1 minute\.$/);
  const one = d.models.filter((m) => m.name === "a");
  assert.doesNotMatch(L.fewBusyText(d, one, when, label), /a:/, "one model is named in the headline already");
  assert.equal(L.filled([[[0, 0], [1, null]]]), 0);
});
