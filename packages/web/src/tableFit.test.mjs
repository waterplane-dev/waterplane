/**
 * Which reader-table columns wrap and which stay on one line, pinned without a browser.
 *
 *     node --test packages/web/src/tableFit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { cellParts, columnFits, visibleText, KEEP_MAX_CH, WRAP_MAX_CH, WRAP_MIN_CH } from "./tableFit.ts";

// The table from the owner's screenshot (11-12): round, change, price.
const body = [
  ["1", "Check the stub CLI's hook events against real captures", "~$10"],
  ["1", "Delivery takes a `Clock` parameter, so its waits can be tested without real time", "~$35"],
  ["2 (vault)", "One atomic-file primitive for the vault's side files, reviewed on Fable for data safety", "~$90"],
  ["End", "Final design review and proposals", "~$50"],
];

test("short columns stay on one line, the prose column wraps", () => {
  const f = columnFits(body, 3);
  assert.equal(f[0].kind, "keep");
  assert.equal(f[1].kind, "wrap");
  assert.equal(f[2].kind, "keep");
});

test("a wrapping column never goes narrower than its longest word, within the clamp", () => {
  const [f] = columnFits([["a ".repeat(20) + "supercalifragilistic"]], 1);
  assert.deepEqual(f, { kind: "wrap", minCh: 20 });
  const [tiny] = columnFits([["ab ".repeat(10)]], 1);
  assert.deepEqual(tiny, { kind: "wrap", minCh: WRAP_MIN_CH });
  const [huge] = columnFits([["x".repeat(60)]], 1);
  assert.deepEqual(huge, { kind: "wrap", minCh: WRAP_MAX_CH });
});

test("the header does not decide: a long header over short cells keeps the cells whole", () => {
  assert.equal(columnFits([["~$10"], ["~$115"]], 1)[0].kind, "keep");
});

test("markdown markers and link targets do not count as width", () => {
  assert.equal(visibleText("**`Clock`**"), "Clock");
  assert.equal(visibleText("[docs](https://example.com/a/very/long/path/indeed)"), "docs");
  const exactly = "x".repeat(KEEP_MAX_CH);
  assert.equal(columnFits([[`**${exactly}**`]], 1)[0].kind, "keep");
});

test("a ragged row (fewer cells) is an empty cell, not a crash", () => {
  assert.deepEqual(columnFits([["a"], ["b", "c"]], 2).map((f) => f.kind), ["keep", "keep"]);
});

test("a list written as HTML in a cell is a list, and <br> a line break", () => {
  assert.deepEqual(cellParts("<ul><li>The new questions</li><li>Answers are **kept**</li></ul>"),
    [{ kind: "list", ordered: false, items: ["The new questions", "Answers are **kept**"] }]);
  assert.deepEqual(cellParts("Two: <ol> <li>one<br>more</li> <li>two</li> </ol> done"), [
    { kind: "text", text: "Two:" }, { kind: "list", ordered: true, items: ["one\nmore", "two"] }, { kind: "text", text: "done" }]);
  assert.deepEqual(cellParts("a<br/>b<BR />c"), [{ kind: "text", text: "a\nb\nc" }]);
  assert.deepEqual(cellParts("<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>"), [{ kind: "list", ordered: false, items: ["a", "b", "c"] }]);
});

test("a row still streaming in draws what is there", () => {
  assert.deepEqual(cellParts("<ul><li>one</li><li>tw"), [{ kind: "list", ordered: false, items: ["one", "tw"] }]);
});

test("a tag in a code span, a lone list tag and any other tag stay as written", () => {
  for (const s of ["use `<br>` or `<ul><li>`", "the <ul> tag", "Map<string, <b>x</b>>", "a < b"])
    assert.deepEqual(cellParts(s), [{ kind: "text", text: s }]);
});

test("a column is judged by the lines its cells are drawn as", () => {
  assert.equal(columnFits([["<ul><li>short one</li><li>short two</li></ul>"]], 1)[0].kind, "keep");
  assert.deepEqual(columnFits([["<ul><li>a much longer line here</li><li>x</li></ul>"]], 1)[0], { kind: "wrap", minCh: WRAP_MIN_CH });
});

test("a cell of openings that never close is read in linear time", () => {
  const t0 = performance.now();
  for (const s of ["<ul ", "<li>", "`<br", "<br "]) cellParts(s.repeat(20_000));
  assert.ok(performance.now() - t0 < 1000);
});
