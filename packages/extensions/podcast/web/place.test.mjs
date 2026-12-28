import assert from "node:assert/strict";
import test from "node:test";
import { PLACES_MAX, keepPlace, readPlaces } from "./place.ts";

test("what storage holds is read back, and junk in it is left out", () => {
  const good = { key: "k", ms: 5, at: 1 };
  assert.deepEqual(readPlaces({ a: good, b: { key: 1, ms: 5, at: 1 }, c: null, d: { key: "k", ms: "5", at: 1 } }), { a: good });
  for (const v of [null, undefined, "x", 4, [good]]) assert.deepEqual(readPlaces(v), {});
});

test("a place is kept, moved and taken away, one per episode", () => {
  const a = keepPlace({}, "a", { key: "k", ms: 5, at: 1 }), b = keepPlace(a, "b", { key: "k", ms: 9, at: 2 });
  assert.equal(keepPlace(b, "a", { key: "k", ms: 7, at: 3 }).a.ms, 7);
  assert.deepEqual(Object.keys(keepPlace(b, "a", null)), ["b"]);
});

test("past the limit the one left longest ago goes", () => {
  let all = {};
  for (let i = 0; i <= PLACES_MAX; i++) all = keepPlace(all, `e${i}`, { key: "k", ms: 5, at: i });
  assert.equal(Object.keys(all).length, PLACES_MAX);
  assert.equal(all.e0, undefined);
});
