import test from "node:test";
import assert from "node:assert/strict";
import { ownSpendCut } from "@waterplane/shared";
import { ownRowSub, ownRowValue, ownSpendTitle } from "./ownSpendWords.ts";

const row = (f, usd, more = {}) => ({ t: 0, f, m: "m", calls: 2, inTok: 0, outTok: 10, cacheRead: 0, cacheWrite: 0, usd, ...more });

test("the title says the sum and the dearest feature", () => {
  assert.match(ownSpendTitle(ownSpendCut([row("assess", 3), row("tabname", 1)], null)), /cost \$4\.00, 75% of it for Assessments$/);
  assert.match(ownSpendTitle(ownSpendCut([row("assess", 3)], null)), /all of it for Assessments$/);
  assert.match(ownSpendTitle(ownSpendCut([], null)), /none in this span/);
});

test("no price is said in words, never as $0", () => {
  const [f] = ownSpendCut([row("x", 0, { unpriced: 2 })], null).features;
  assert.equal(ownRowValue(f), "no price");
  assert.doesNotMatch(ownRowSub(f) + ownSpendTitle(ownSpendCut([row("x", 0, { unpriced: 2 })], null)), /\$/);
});

test("a worked-out figure wears the mark", () => {
  assert.equal(ownRowValue(ownSpendCut([row("x", 1, { est: 1 })], null).features[0]), "≈ $1.00");
});
