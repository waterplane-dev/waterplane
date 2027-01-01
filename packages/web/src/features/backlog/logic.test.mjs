/** The backlog feature's pure half: the receipt of a run of "go through these", and where that stands for a repo. */
import test from "node:test";
import assert from "node:assert/strict";

import { assessRunToast, goThroughStates } from "./logic.ts";

test("the receipt says what is judged and that it takes a while", () => {
  assert.equal(assessRunToast(undefined), "reading the repo — this takes a while; the proposal lands here");
  assert.equal(assessRunToast(["a"]), "reading the repo to judge this one — this takes a while; the proposal lands here");
  assert.equal(assessRunToast(["a", "b"]), "reading the repo to judge these 2 — this takes a while; the proposal lands here");
});

test("what the Backlog says of a repo's run: going, undecided, failed, or nothing to see any more", () => {
  const states = goThroughStates(new Map([["/a", { status: "running" }], ["/b", { status: "done" }], ["/c", { status: "applied" }], ["/d", { status: "failed" }]]));
  assert.deepEqual([...states], [["/a", "running"], ["/b", "undecided"], ["/c", "none"], ["/d", "failed"]]);
});
