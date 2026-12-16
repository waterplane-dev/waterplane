import test from "node:test";
import assert from "node:assert/strict";
import {
  EVENT_JOIN_MS, EVENT_MIN, changeLegendWords, eventJoinMs, changeMarks, eventAt, eventWords, hasChanges, markAlpha, nextEventPos, prevEventPos, tileEvents,
} from "./tileEventsLogic.ts";

const S = 1000;
// Oldest first for readability; the desktop lists newest first, so reverse.
const build = (rows) => rows.map(([at, change], i) => ({ id: `e${i}`, mime: "image/png", bytes: 1, capturedAt: at, lastSeenAt: at, ...(change === undefined ? {} : { novel: change }) })).reverse();

test("R-plugins-070 a run of changed pictures close in time is ONE event; a clock tick neither starts nor splits one", () => {
  const list = build([
    [0, undefined],      // 0 oldest: never measured
    [10 * S, 0.001],     // 1 clock tick
    [100 * S, 0.3],      // 2 event 1 starts
    [105 * S, 0.001],    // 3 small, inside the run
    [110 * S, 0.6],      // 4
    [120 * S, 0.05],     // 5 event 1 ends
    [500 * S, 0.5],      // 6 event 2 (a long pause before)
    [600 * S, 0.001],    // 7
  ]);
  const ev = tileEvents(list);
  assert.equal(ev.length, 2);
  assert.deepEqual([ev[0].from, ev[0].to, ev[0].pictures, ev[0].peak, ev[0].peakAt], [2, 5, 3, 0.6, 110 * S]);
  assert.deepEqual([ev[1].from, ev[1].to], [6, 6]);
  assert.ok(EVENT_JOIN_MS >= 20 * S && EVENT_MIN > 0.001);
  // A desktop recording once a minute: changed pictures a minute apart are one run, not one event each.
  const slow = build([[0, undefined], [60 * S, 0.1], [120 * S, 0.1], [180 * S, 0.1]]);
  assert.equal(tileEvents(slow, eventJoinMs({ everyMs: 60_000 })).length, 1);
  assert.equal(tileEvents(slow).length, 3);
  assert.equal(eventJoinMs(null), EVENT_JOIN_MS);
  assert.equal(eventJoinMs({ everyMs: 2000 }), EVENT_JOIN_MS);
});

test("R-plugins-070 the hops land on an event's first picture; from 'now' back goes to the newest event", () => {
  const ev = tileEvents(build([[0, undefined], [100 * S, 0.3], [110 * S, 0.3], [500 * S, 0.5], [600 * S, 0.001]]));
  const n = 5;
  assert.equal(prevEventPos(ev, n), 3);
  assert.equal(prevEventPos(ev, 3), 1);
  assert.equal(prevEventPos(ev, 2), 1, "from inside an event: its own start");
  assert.equal(prevEventPos(ev, 1), null);
  assert.equal(nextEventPos(ev, 0), 1);
  assert.equal(nextEventPos(ev, 1), 3);
  assert.equal(nextEventPos(ev, 3), null);
  assert.deepEqual(eventAt(ev, 2)?.nth, 1);
  assert.equal(eventAt(ev, 4), null);
});

test("R-plugins-070 marks: unmeasured is no mark, more change is redder, many entries bin to their biggest", () => {
  assert.equal(markAlpha(undefined), 0);
  assert.equal(markAlpha(0), 0);
  assert.ok(markAlpha(0.02) > 0.1 && markAlpha(0.02) < markAlpha(0.3));
  assert.equal(markAlpha(1), 1);
  const rows = Array.from({ length: 1000 }, (_, i) => [i * S, i === 500 ? 0.9 : undefined]);
  const marks = changeMarks(build(rows), 100);
  assert.equal(marks.length, 1);
  assert.ok(marks[0].from <= 500 && marks[0].to >= 500 && marks[0].alpha === 1);
});

test("R-plugins-070 the legend says what the marks mean and one reading; nothing measured, no legend", () => {
  const clock = (t) => `t${t / S}`;
  assert.equal(changeLegendWords(build([[0, undefined]]), [], clock), null);
  assert.equal(hasChanges(build([[0, undefined]])), false);
  const list = build([[0, undefined], [100 * S, 0.3], [110 * S, 0.63]]);
  const ev = tileEvents(list);
  const w = changeLegendWords(list, ev, clock);
  assert.match(w, /^Red under the slider: how much of the screen is new/);
  assert.match(w, /\(a clock does not count\)\. 1 event; the biggest: 63% new at t110\./);
  assert.match(changeLegendWords(build([[0, undefined], [1 * S, 0.001]]), [], clock), /No picture brought 2% or more new\./);
  assert.equal(eventWords({ ev: ev[0], nth: 1 }, 3), "Event 1 of 3: 2 pictures over 10 s, up to 63% of the screen new.");
});
