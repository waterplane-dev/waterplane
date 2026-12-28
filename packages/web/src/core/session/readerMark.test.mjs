/**
 * The reader's mark (`readerMark.ts`): when the reader scrolls along with it, and when it keeps still.
 *
 *     node --test packages/web/src/core/session/readerMark.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { followMark, HANDS_QUIET_MS, overlaps, readerMark, setReaderMark } from "./readerMark.ts";

const view = { top: 100, bottom: 700 };
const below = { top: 720, bottom: 800 };
const go = (o) => followMark({ withIt: true, block: below, view, handsQuietMs: Infinity, ...o });

test("the reader follows somebody who is with the mark, and leaves somebody who is not", () => {
  assert.equal(go({}), "middle");
  assert.equal(go({ withIt: false }), "stay");
  assert.equal(go({ block: { top: 20, bottom: 90 } }), "middle", "upwards as well: a tap on an earlier sentence");
});

test("a block on screen whole moves nothing; one cut off by either edge does", () => {
  assert.equal(go({ block: { top: 100, bottom: 700 } }), "stay");
  assert.equal(go({ block: { top: 650, bottom: 720 } }), "middle");
  assert.equal(go({ block: { top: 80, bottom: 200 } }), "middle");
});

test("a block taller than the screen starts at the top: its middle would hide the words being read", () => {
  assert.equal(go({ block: { top: 720, bottom: 1500 } }), "top");
});

test("never under a finger, nor in the second after: it asks again instead of forgetting", () => {
  assert.equal(go({ handsQuietMs: 0 }), "wait");
  assert.equal(go({ handsQuietMs: HANDS_QUIET_MS - 1 }), "wait");
  assert.equal(go({ handsQuietMs: HANDS_QUIET_MS }), "middle");
  assert.equal(go({ handsQuietMs: 0, withIt: false }), "stay", "nothing to wait for when the person is elsewhere");
  assert.equal(go({ handsQuietMs: 0, block: { top: 200, bottom: 300 } }), "stay", "nor when there is nothing to scroll");
});

test("on screen means one row of pixels in common, not touching edges", () => {
  assert.ok(overlaps({ top: 699, bottom: 900 }, view));
  assert.ok(!overlaps({ top: 700, bottom: 900 }, view));
  assert.ok(!overlaps({ top: 0, bottom: 0 }, { top: 0, bottom: 0 }), "a hidden reader has all-zero boxes and shows nothing");
});

test("the same mark again tells nobody; a new one and the end of it do", () => {
  const told = [];
  const stop = readerMark.subscribe(() => told.push(readerMark.get()?.l0 ?? null));
  const at = (l0) => ({ sessionId: "s", turnId: "t", block: 0, l0, l1: l0 });
  setReaderMark(at(1)); setReaderMark(at(1)); setReaderMark(at(3)); setReaderMark(null); setReaderMark(null);
  stop();
  assert.deepEqual(told, [1, 3, null]);
});
