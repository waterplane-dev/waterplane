/**
 * Pulling a tab's row to the side on the start page (`repoCut.ts`).
 *
 *     node --test packages/web/src/core/sessions/repoCut.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { pullDoes, pullKind } = await import("./repoCut.ts");

test("R-tabs-029 right keeps the row's repo and right again brings every tab back; left goes to Cockpit either way", () => {
  assert.equal(pullDoes(90, "a", null), "only");
  assert.equal(pullDoes(90, "a", "a"), "all");
  assert.equal(pullDoes(-90, "a", null), "cockpit");
  assert.equal(pullDoes(-90, "a", "a"), "cockpit");
  assert.equal(pullDoes(90, "", null), null, "a pinned file whose repo is not known");
  assert.equal(pullDoes(-90, "", null), null);
});

test("R-tabs-029 a slanted movement scrolls the list", () => {
  assert.equal(pullKind(4, 5), null);
  assert.equal(pullKind(30, 5), "side");
  assert.equal(pullKind(-30, 5), "side");
  assert.equal(pullKind(30, 25), "scroll");
  assert.equal(pullKind(2, 40), "scroll");
});
