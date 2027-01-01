import { test } from "node:test";
import assert from "node:assert/strict";
import { dayTotals, fewText, minutesShort, modelSlots, OTHER, runnerDays, SPEED_MIN_REQUESTS, speedNote, speedRows, speedTitle, TOKEN_SERIES, tokensTitle, workSeries, workTitle } from "./runnerCharts.ts";

const NOW = new Date(2026, 11, 31, 12).getTime();
const m = (model, min, o = {}) => ({ model, compute: { requests: 1, promptTok: 100, promptMs: 0, cachedTok: 50, genTok: 600, genMs: min * 60_000, ...o } });
const DAYS = [
  { day: "2026-12-25", models: [m("a", 9), m("old", 1)] },
  { day: "2026-12-29", models: [m("a:latest", 30), m("b", 60), m("c", 5), m("d", 4), m("e", 3), m(null, 2)] },
];

test("R-local-models-008: every day of the span has a column, a day without work a zero, and none before the record", () => {
  const rows = runnerDays(DAYS, "2026-12-01", NOW);
  assert.deepEqual(rows.map((r) => r.day.slice(8)), ["25", "26", "27", "28", "29", "30", "31"]);
  assert.equal(rows[1].models.length, 0);
  assert.equal(runnerDays(DAYS, "2026-12-29", NOW).length, 3);
  assert.deepEqual(runnerDays([], undefined, NOW), []);
});

test("R-local-models-008: a model keeps its colour whatever the span; the small ones and the unnamed share one grey that says so", () => {
  const s = workSeries(DAYS);
  assert.deepEqual(s.map((k) => [k.slot, k.name]), [[0, "b"], [1, "a"], [2, "a"], [3, "c"], [OTHER, "3 other models and model not identified"]]);
  const rows = runnerDays(DAYS, "2026-12-29", NOW);
  assert.equal(s[0].at(rows[0]), 60);
  assert.equal(dayTotals(rows, s)[0].v, 104);
});

test("R-local-models-008: the headlines are per day", () => {
  const rows = runnerDays(DAYS, undefined, NOW);
  assert.equal(workTitle(dayTotals(rows, workSeries(DAYS)), NOW).replace(/\u00a0/g, " "), "Tue, Dec 29 was the busiest day: local models worked 1 h 44 min");
  assert.equal(tokensTitle(dayTotals(rows, TOKEN_SERIES), NOW), "The most tokens in a day were 4.5k, on Tue, Dec 29");
  assert.equal(workTitle([{ t: NOW, v: 0 }], NOW), null);
});

test("R-local-models-008: a speed is tokens over their own time, and a model with no timing has none", () => {
  const rows = speedRows([{ day: "2026-12-29", models: [m("slow", 1, { genTok: 60, requests: 10 }), m("fast", 1, { promptMs: 1000, requests: 12 }), m("untimed", 0), m(null, 1)] }]);
  assert.deepEqual(rows.map((r) => [r.name, r.write, r.read, r.frac]), [["fast", 10, 100, 1], ["slow", 1, null, 0.1]]);
  assert.equal(speedTitle(rows), "fast writes fastest: 10 tokens a second");
  assert.equal(speedTitle([]), null);
});

test("axis labels of a working time", () => {
  assert.deepEqual([0, 0.5, 40, 120].map(minutesShort), ["0 min", "30 s", "40 min", "2 h"]);
});

test("R-local-models-008: the only day with work is not the busiest of several", () => {
  const one = [{ t: NOW, v: 67 }, { t: NOW - 864e5, v: 0 }];
  assert.equal(workTitle(one, NOW).replace(/\u00a0/g, " "), "Local models worked 1 h 7 min today, the only day with work in it");
  assert.equal(tokensTitle(one, NOW), "67 tokens today, the only day with any");
});

test("R-local-models-008: no headline about speed rests on a handful of requests, and the page says how many it takes", () => {
  const rows = speedRows([{ day: "2026-12-29", models: [m("lucky", 1, { genTok: 9000 }), m("a", 1, { requests: SPEED_MIN_REQUESTS }), m("b", 1, { requests: 40, genTok: 300 })] }]);
  assert.equal(rows[0].name, "lucky");
  assert.equal(speedTitle(rows), "a writes fastest: 10 tokens a second");
  assert.match(speedNote(rows), new RegExp(`only models with ${SPEED_MIN_REQUESTS} requests or more`));
  assert.deepEqual(rows.map(fewText), ["1 request", null, null]);
  assert.equal(speedTitle(rows.slice(0, 1)), null);
  assert.equal(speedNote(rows.slice(1)), null);
});

test("R-local-models-008: a model's bar has the colour it has in the chart by day", () => {
  const s = workSeries(DAYS), slots = modelSlots(DAYS);
  assert.deepEqual([...slots.keys()].slice(0, 2).map((k) => s.find((x) => x.name === k.replace(":latest", "")).slot), [...slots.values()].slice(0, 2));
  assert.equal(slots.has("e"), false);
});
