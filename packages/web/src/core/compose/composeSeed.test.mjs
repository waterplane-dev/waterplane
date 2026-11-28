/**
 * Seeding words into a session's draft (`composeSeed.ts`): always an append,
 * the same words twice are one copy, a shell line gets its own line.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { seedPlan } from "./composeSeed.ts";

test("seedPlan: the same words twice write nothing", () => {
  assert.deepEqual(seedPlan("look at a.png please", "a.png", { onScreen: true }), { already: true, joined: true, write: null });
  assert.deepEqual(seedPlan("x  a.png ", " a.png ", { onScreen: false, ownLine: true }), { already: true, joined: true, write: null });
});

test("seedPlan: whitespace-only text is never 'already' there", () => {
  assert.equal(seedPlan("words", "  ", { onScreen: false }).already, false);
});

test("seedPlan: on screen, a plain seed goes through the box's own append", () => {
  assert.deepEqual(seedPlan("words", "more", { onScreen: true }), { already: false, joined: true, write: { kind: "insert" } });
  assert.deepEqual(seedPlan("", "more", { onScreen: true }), { already: false, joined: false, write: { kind: "insert" } });
});

test("seedPlan: off screen, the stored draft is appended to with one space", () => {
  assert.deepEqual(seedPlan("", "more", { onScreen: false }).write, { kind: "set", text: "more" });
  assert.deepEqual(seedPlan("words", "more", { onScreen: false }).write, { kind: "set", text: "words more" });
  assert.deepEqual(seedPlan("words ", "more", { onScreen: false }).write, { kind: "set", text: "words more" });
});

test("seedPlan: ownLine joins by a newline after the trailing whitespace, on or off screen", () => {
  for (const onScreen of [true, false]) {
    assert.deepEqual(seedPlan("ls -la  \n", "pwd", { onScreen, ownLine: true }).write, { kind: "set", text: "ls -la\npwd" });
    assert.deepEqual(seedPlan("   ", "pwd", { onScreen, ownLine: true }), { already: false, joined: false, write: { kind: "set", text: "pwd" } });
  }
});

test("seedPlan: every set starts with the words already there (an append, never a clobber)", () => {
  for (const cur of ["a", "a ", "multi\nline", "x\t"]) {
    for (const ownLine of [true, false]) {
      const w = seedPlan(cur, "NEW", { onScreen: false, ownLine }).write;
      assert.ok(w && w.kind === "set" && w.text.startsWith(cur.replace(/\s+$/, "")) && w.text.endsWith("NEW"));
    }
  }
});
