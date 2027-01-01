/**
 * Putting things in order: a row moved, and the single steps that bring one session's messages into a new order.
 *
 *     node --test packages/web/src/features/waiting/orderLogic.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { NOW, entry, list } from "../../waiting/waitingHarness.mjs";
import { canMove, lanesOf, laneSteps, moved } from "./orderLogic.ts";

/** What `moveQueued(id, -1)` does to one session's entries. */
const run = (lane, steps) => { const out = [...lane]; for (const id of steps) { const i = out.indexOf(id); [out[i - 1], out[i]] = [out[i], out[i - 1]]; } return out; };
const want = (...ids) => ids.map((x) => (typeof x === "string" ? { id: x, files: [] } : x));

test("a row moved up, down, and nowhere", () => {
  assert.deepEqual(moved(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
  assert.deepEqual(moved(["a", "b", "c"], 0, 1), ["b", "a", "c"]);
  assert.deepEqual(moved(["a", "b"], 0, -1), ["a", "b"]);
  assert.deepEqual(moved(["a", "b"], 1, 2), ["a", "b"]);
});

test("messages trade places, each with the pictures it names in front of it", () => {
  assert.deepEqual(run(["a", "b", "c"], laneSteps(["a", "b", "c"], want("c", "a", "b"))), ["c", "a", "b"]);
  const lane = ["pa", "a", "pb1", "pb2", "b"];
  assert.deepEqual(run(lane, laneSteps(lane, want({ id: "b", files: ["pb1", "pb2"] }, { id: "a", files: ["pa"] }))), ["pb1", "pb2", "b", "pa", "a"]);
  assert.deepEqual(laneSteps(["a", "b"], want("a", "b")), []);
});

test("one that is not in the new order keeps its place, and one that has gone since is left out", () => {
  assert.deepEqual(run(["sending", "a", "b"], laneSteps(["sending", "a", "b"], want("b", "a"))), ["sending", "b", "a"]);
  assert.deepEqual(run(["a", "b"], laneSteps(["a", "b"], want("b", "gone", "a"))), ["b", "a"]);
});

test("per session, in the order they go out; only what waits can move", () => {
  const a = entry({ ackId: "a" }), other = entry({ ackId: "o", sessionId: "x" }), b = entry({ ackId: "b", status: "pending", sentAt: NOW - 11_000 }), c = entry({ ackId: "c", status: "failed", failState: "other", failedAt: NOW });
  const outbox = [a, other, b, c], lanes = lanesOf(list({ outbox }).unsent, outbox);
  assert.deepEqual(lanes.map((l) => l.items.map((i) => i.id)), [["a", "b", "c"], ["o"]]);
  assert.deepEqual(lanes[0].items.filter(canMove).map((i) => i.id), ["a"]);
});
