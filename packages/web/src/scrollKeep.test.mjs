// Back lands where the list was: a sheet's scroll offset is kept per Back-stack entry,
// given back only on a return, and a push or fresh open starts that entry at the top.
import { test } from "node:test";
import assert from "node:assert/strict";
import { forgetFrom, noteScroll, pathBelow, resolvePath, restoreTop, scrollLanded, takeKept } from "./scrollKeep.ts";

function el(tagName, className, kids = []) {
  const n = { tagName, className, parentElement: null, children: kids };
  for (const k of kids) k.parentElement = n;
  return n;
}

test("a path names the element below its sheet and walks back to the same node", () => {
  const list = el("DIV", "list open");
  const tree = el("DIV", "sheet", [el("DIV", "sheet-head"), el("DIV", "list"), list, el("svg", { baseVal: "x" })]);
  const p = pathBelow(list, tree);
  assert.equal(p, "div.list:1");
  assert.equal(resolvePath(tree, p), list);
  assert.equal(resolvePath(tree, ""), tree);
  assert.equal(resolvePath(tree, "div.list:5"), null);
});

test("nested scrollers keep their whole path", () => {
  const inner = el("DIV", "rows");
  const tree = el("DIV", "sheet", [el("DIV", "body", [el("P", ""), inner])]);
  assert.equal(resolvePath(tree, pathBelow(inner, tree)), inner);
});

test("an offset is put back only once the list is tall enough to hold it", () => {
  assert.equal(restoreTop(1200, 900, 800), null); // still loading
  assert.equal(restoreTop(1200, 2400, 800), 1200);
});

test("a return gets the entry's offsets back; the entries above it are forgotten", () => {
  forgetFrom(0);
  noteScroll(1, "|backlog|", "", 1500);
  noteScroll(2, "s1||", "", 300);
  assert.deepEqual([...takeKept(1, "|backlog|")], [["", 1500]]);
  assert.equal(takeKept(2, "s1||"), null); // the session above was closed by that Back
});

test("another screen at the same depth gets nothing", () => {
  forgetFrom(0);
  noteScroll(1, "|backlog|", "", 1500);
  assert.equal(takeKept(1, "|schedule|"), null);
});

test("a push or a fresh open at a depth starts it at the top", () => {
  forgetFrom(0);
  noteScroll(1, "|backlog|", "", 1500);
  scrollLanded(1, "|backlog|", "open");
  assert.equal(takeKept(1, "|backlog|"), null);
  noteScroll(1, "|backlog|", "", 900);
  scrollLanded(2, "s1||", "push");
  assert.deepEqual([...takeKept(1, "|backlog|")], [["", 900]]);
});

test("scrolling back to the top forgets the offset", () => {
  forgetFrom(0);
  noteScroll(1, "|backlog|", "div.list:0", 700);
  noteScroll(1, "|backlog|", "div.list:0", 0);
  assert.equal(takeKept(1, "|backlog|"), null);
});
