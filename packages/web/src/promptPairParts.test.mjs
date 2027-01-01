import test from "node:test";
import assert from "node:assert/strict";
import { promptPairParts } from "./promptPairParts.ts";

test("first only", () => {
  assert.deepEqual(promptPairParts({ firstPrompt: " A " }), { first: "A" });
});
test("first === last shows the start part only", () => {
  assert.deepEqual(promptPairParts({ firstPrompt: "A", lastPrompt: "A" }), { first: "A" });
});
test("first + last", () => {
  assert.deepEqual(promptPairParts({ firstPrompt: "A", lastPrompt: "B" }), { first: "A", now: "B" });
});
test("last only, and none", () => {
  assert.deepEqual(promptPairParts({ lastPrompt: "B" }), { now: "B" });
  assert.deepEqual(promptPairParts({}), {});
  assert.deepEqual(promptPairParts({ firstPrompt: "  ", lastPrompt: "" }), {});
});
