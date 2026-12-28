import { test } from "node:test";
import assert from "node:assert/strict";
import { keptWords, rereadView, REREAD_WAIT_MS } from "./reread.ts";

test("R-ui-149: a tapped re-read says it is reading, or that the reading is kept, until a new one lands", () => {
  const old = { from: 1000, at: 10_000_000, fresh: false };
  assert.equal(rereadView(old, 1000, old.at + 1), "reading");
  assert.equal(rereadView(old, 1000, old.at + REREAD_WAIT_MS), "none");
  assert.equal(rereadView(old, old.at + 5, old.at + 6), null);
  assert.equal(rereadView({ from: 1000, at: 2000, fresh: true }, 1000, 3000), "kept");
  assert.equal(rereadView(null, 1000, 3000), null);
  assert.match(keptWords("3m ago"), /^Read 3m ago\..*8 minutes old/);
});
