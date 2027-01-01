/** The words of what could not leave the pad (R-queue-030).   node --test packages/web/src/features/padleft/logic.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import { leftWords, noteText, sameLeft } from "./logic.ts";

const left = (whys, unread = null) => ({ notes: whys.map((why, i) => ({ key: `n${i} h`, note: { id: `n${i}`, text: `t${i}`, ts: 1 }, why })), unread });

test("the line counts every note once, and gives the reason under it when they share one", () => {
  assert.deepEqual(leftWords(left(["the disk is full."])), { title: "1 note from the pad could not be moved", sub: "The disk is full." });
  assert.deepEqual(leftWords(left(["the disk is full", "The disk is full."])), { title: "2 notes from the pad could not be moved", sub: "The disk is full." });
  assert.deepEqual(leftWords(left(["a", "b", "b"])), { title: "3 notes from the pad could not be moved", sub: "Each says why." });
});

test("text that was no note is said beside them, or alone", () => {
  assert.deepEqual(leftWords(left([], "{broken")), { title: "Text on the pad could not be read as notes", sub: "" });
  assert.equal(leftWords(left(["a"], "{broken")).sub, "A. Text on the pad could not be read as notes.");
});

test("the copy has every step; the same reading twice is no change", () => {
  assert.equal(noteText({ id: "a", text: "one\nline", steps: ["two", "three"], ts: 1 }), "one\nline\n\ntwo\n\nthree");
  assert.ok(sameLeft(left(["a"]), left(["a"])));
  assert.ok(!sameLeft(left(["a"]), left(["b"])) && !sameLeft(left([]), left([], "x")));
});
