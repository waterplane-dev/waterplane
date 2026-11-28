/** The Score card's short words, pure (`node --test`). */
import test from "node:test";
import assert from "node:assert/strict";
import {
  BAR_DOWN_WORDS, BAR_UP_WORDS, FIRST_SCORED_WEEK_WORDS, HOW_SCORED_SUMMARY, OUT_OF_100,
  COMMIT_GAP_NOTE, carriedNoMovesWords, commitGapWords, commitSpendClause, heldDownWords, scoreChartAria, spendStepNote,
} from "./healthIndexChartWords.ts";

test("the cap is one line, only when the score is capped", () => {
  assert.equal(heldDownWords({ value: 46, mean: 66, cappedBy: "size" }), "held down by file length, at 16 of 100");
  assert.equal(heldDownWords({ value: 70, mean: 70, cappedBy: "size" }), null, "not under the mean: not capped");
  assert.equal(heldDownWords({ value: 55, mean: 80, cappedBy: "own:slow", capKind: "worst",
    coverage: { measured: 6, applicable: 6, items: [{ key: "own:slow", kind: "own", label: `the repo's own "Slow screens"`, state: "measured" }] } }),
  `held down by the repo's own "Slow screens", at 25 of 100`, "the repo's own reading is named by its own name");
  assert.equal(heldDownWords({ value: 40, mean: 66, cappedBy: null }), null);
});

test("readout and aria words", () => {
  assert.equal(commitSpendClause("84k tokens per Claude request", true), "84k tokens per Claude request that week");
  assert.equal(commitSpendClause("no Claude request on record", false), "no Claude request on record");
  assert.equal(commitSpendClause("84k tokens per Claude request", true, "day"), "84k tokens per Claude request that day");
  assert.equal(scoreChartAria("weeks", 35, 46.2, 100), "Health score over 35 weeks, from 46 to 100, on a 0 to 100 axis");
  assert.equal(scoreChartAria("commits", 1, 50, 50), "Health score over 1 commit, from 50 to 50, on a 0 to 100 axis");
  assert.equal(carriedNoMovesWords("move not compared with the week before"), "Move not compared with the week before; there are no moves to show.");
});

test("no verdict words (the index's ban)", () => {
  const all = [
    OUT_OF_100, HOW_SCORED_SUMMARY, BAR_UP_WORDS, BAR_DOWN_WORDS, FIRST_SCORED_WEEK_WORDS,
    heldDownWords({ value: 46, mean: 66, cappedBy: "context" }), carriedNoMovesWords("x"),
    scoreChartAria("commits", 3, 1, 2), spendStepNote("x"), commitGapWords(1), commitGapWords(4), COMMIT_GAP_NOTE,
  ].join("\n");
  assert.equal(commitGapWords(0), null);
  for (const word of ["grade", "healthy", "unhealthy", "bad", "should", "worse", "better"]) {
    assert.doesNotMatch(all, new RegExp(`\\b${word}\\b`, "i"), word);
  }
});

import { heldDownWords as heldDownOf } from "./healthIndexChartWords.ts";

test("heldDownWords names an entry this build does not know", () => {
  // `cappedBy` is the host's; 3846dc90 fixed shared's healthCapWords for this,
  // and this line beside the hero read the same table straight.
  const text = heldDownOf({ value: 40, mean: 70, cappedBy: "someFutureEntry" });
  assert.doesNotMatch(String(text), /undefined/);
});

import { COVERAGE_METHOD_WORDS } from "./healthIndexChartWords.ts";

test("the hero line names a coverage or gate cap, without verdict words", () => {
  assert.equal(heldDownOf({ value: 60, mean: 100, cappedBy: null, capKind: "coverage", coverage: { measured: 3, applicable: 5 } }), "held at 60 by what could not be measured", "the ratio is the coverage line's, not said twice");
  assert.equal(heldDownOf({ value: 49, mean: 100, cappedBy: null, capKind: "gate" }), "held under 50 by a failing gate");
  assert.equal(heldDownOf({ value: 90, mean: 90, cappedBy: null, capKind: null }), null);
  for (const word of ["grade", "healthy", "unhealthy", "bad", "should", "worse", "better"]) {
    assert.doesNotMatch(COVERAGE_METHOD_WORDS, new RegExp(`\\b${word}\\b`, "i"), word);
  }
});
