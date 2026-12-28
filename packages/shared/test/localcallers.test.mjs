/** Which callers belong to which local model (R-local-models-007): one cut for the count and the rows. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { lastLocalUse, localCallersElsewhere, localCallersOf, localSessionsOn } from "../dist/index.js";

const rows = [
  { kind: "program", key: "p", program: "python -m x", models: { a: 90 } },
  { kind: "session", key: "old", models: { a: 50, b: 60 } },
  { kind: "session", key: "runs", models: {}, runsOn: "a", live: true },
  { kind: "session", key: "conn", models: {}, live: true, now: { model: "a" } },
  { kind: "session", key: "idle", models: {}, live: true, now: { model: null } },
  { kind: "session", key: "c-only", models: { c: 10 }, unknownAt: 20, live: true },
];

test("a model's callers: sessions first, connected, then open, then the latest use", () => {
  assert.deepEqual(localCallersOf(rows, "a").map((c) => c.key), ["conn", "runs", "old", "p"]);
  assert.deepEqual(localCallersOf(rows, "b").map((c) => c.key), ["old"]);
});

test("nobody is listed twice: the rest are those of no shown model", () => {
  assert.deepEqual(localCallersElsewhere(rows, ["a"]).map((c) => c.key), ["c-only"]);
  assert.deepEqual(localCallersElsewhere(rows, []).map((c) => c.key), ["c-only", "runs", "old", "p"], "connected alone is not a use");
});

test("ejecting concerns the open sessions on the model, not those that once used it", () => {
  assert.equal(localSessionsOn(rows, "a"), 2);
  assert.equal(localSessionsOn(rows, "b"), 0);
});

test("the last use is the model's own, or the latest of any; never seen is null", () => {
  assert.equal(lastLocalUse(rows[1], "a"), 50);
  assert.equal(lastLocalUse(rows[1]), 60);
  assert.equal(lastLocalUse(rows[5]), 20);
  assert.equal(lastLocalUse(rows[2]), null);
});
