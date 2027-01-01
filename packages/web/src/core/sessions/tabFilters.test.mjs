/**
 * The chips over the open tabs (`tabFilters.ts`).
 *
 *     node --test packages/web/src/core/sessions/tabFilters.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { filterTabs, filterWords, tabChips, toggleFilter } = await import("./tabFilters.ts");
const tab = (id, status, over = {}) => ({ kind: "session", tab: { id, status, label: id, repo: "a", createdAt: 0, ...over } });
const all = [tab("w1", "coding", { starred: true }), tab("w2", "coding"), tab("q", "wait", { starred: true, flagBy: "you" }), tab("i", "done", { fanout: { tag: "fan-out" } }), { kind: "file", file: { repoId: "a", repo: "a", path: "x.md" } }];
const ids = (l) => l.map((x) => (x.kind === "file" ? x.file.path : x.tab.id));
const count = (chips, k) => chips.find((c) => c.key === k)?.count;

test("R-tabs-030 filters of one group add up, the two groups cut each other", () => {
  assert.deepEqual(ids(filterTabs(all, [])), ids(all));
  assert.deepEqual(ids(filterTabs(all, ["coding"])), ["w1", "w2"]);
  assert.deepEqual(ids(filterTabs(all, ["coding", "wait"])), ["w1", "w2", "q"]);
  assert.deepEqual(ids(filterTabs(all, ["coding", "starred"])), ["w1"]);
  assert.deepEqual(ids(filterTabs(all, ["file"])), ["x.md"]);
});

test("R-tabs-030 a chip's number is the rows a tap on it alone in its group leaves", () => {
  for (const other of [[], ["starred"], ["flagged", "fanout"]]) {
    for (const c of tabChips(all, all, other).filter((x) => ["coding", "wait", "done"].includes(x.key))) {
      assert.equal(c.count, filterTabs(all, [...other, c.key]).length, `${c.key} with ${other}`);
    }
  }
  assert.equal(count(tabChips(all, all.slice(0, 1), []), "coding"), 1, "counted among what the typed words leave");
});

test("R-tabs-030 no chip for what no tab is, but one that is on stays to be taken off", () => {
  assert.deepEqual(tabChips(all, all, []).map((c) => c.key), ["coding", "wait", "done", "starred", "flagged", "fanout", "file"]);
  assert.equal(count(tabChips(all, all, ["blocked"]), "blocked"), 0);
  assert.equal(count(tabChips(all, all, ["file"]), "coding"), 0, "stays in its place under another filter");
});

test("R-tabs-030 a tap turns one on or off, and the bar says all of them", () => {
  assert.deepEqual(toggleFilter(["starred"], "coding"), ["coding", "starred"]);
  assert.deepEqual(toggleFilter(["coding", "starred"], "coding"), ["starred"]);
  assert.equal(filterWords(["coding", "wait", "starred"]), " · working or waiting for your answer · starred");
  assert.equal(filterWords([]), "");
});
