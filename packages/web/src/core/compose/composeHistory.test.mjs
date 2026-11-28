/**
 * The compose box's up/down history (`composeHistory.ts`): a repeat is one
 * entry, the cap holds, and the draft that browsing interrupted comes back.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { historyStep, historyWith } from "./composeHistory.ts";

test("historyWith: trimmed, a repeat moves to newest, capped, an empty send records nothing", () => {
  assert.equal(historyWith(["a"], "   ", 5), null);
  assert.deepEqual(historyWith([], "  hi  ", 5), ["hi"]);
  assert.deepEqual(historyWith(["a", "b", "c"], "a", 5), ["b", "c", "a"]);
  assert.deepEqual(historyWith(["a", "b", "c"], "d", 3), ["b", "c", "d"]);
  const prev = ["a"];
  historyWith(prev, "b", 5);
  assert.deepEqual(prev, ["a"], "never mutates the list it was given");
});

const H = ["one", "two", "three"];

test("historyStep: no history, or Down on the live draft, does nothing", () => {
  assert.equal(historyStep({ history: [], idx: -1, compose: "draft", stash: "" }, -1), null);
  assert.equal(historyStep({ history: H, idx: -1, compose: "draft", stash: "" }, 1), null);
});

test("historyStep: Up from the live draft stashes it and shows the newest", () => {
  assert.deepEqual(historyStep({ history: H, idx: -1, compose: "half typed", stash: "old" }, -1),
    { idx: 2, text: "three", stash: "half typed" });
});

test("historyStep: browsing steps, clamps at the oldest, and never re-stashes", () => {
  assert.deepEqual(historyStep({ history: H, idx: 2, compose: "three", stash: "d" }, -1), { idx: 1, text: "two" });
  assert.deepEqual(historyStep({ history: H, idx: 0, compose: "one", stash: "d" }, -1), { idx: 0, text: "one" });
  assert.deepEqual(historyStep({ history: H, idx: 0, compose: "one", stash: "d" }, 1), { idx: 1, text: "two" });
});

test("historyStep: Down past the newest restores the stashed draft — the words are not lost", () => {
  assert.deepEqual(historyStep({ history: H, idx: 2, compose: "three", stash: "half typed" }, 1),
    { idx: -1, text: "half typed" });
});
