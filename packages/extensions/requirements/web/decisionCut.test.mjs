/** The decisions sheet's cut: a chip's number is exactly the rows its tap leaves. */
import test from "node:test";
import assert from "node:assert/strict";
import { DECIDERS, DECISION_KINDS, parseDecision } from "../shared/decisions.mts";
import { NO_DECISION_CUT, bucket, cutWords, headWords, matches } from "./decisionCut.ts";

const rec = (id, by, kind, why, extra = "") =>
  parseDecision(id, `# Title of ${id}\n- status: ${extra ? "superseded" : "accepted"}\n- decided-by: ${by}\n- kind: ${kind}\n${extra}\nWhy: ${why}\n  on a second line\nRejected: the other way\n`);
const ITEMS = [
  rec("2026-12-16-a", "agent", "technical", "the queue is faster"),
  rec("2026-12-15-b", "owner", "business", "keep it private"),
  rec("2026-12-14-c", "owner", "technical", "the queue was simple", "- superseded-by: 2026-12-16-a\n"),
];

test("every chip counts the rows its tap leaves, with the other axis and the search applied (R-requirements-013)", () => {
  for (const q of ["", "queue"]) for (const [axis, keys, other] of [["by", DECIDERS, { kind: "technical" }], ["kind", DECISION_KINDS, { by: "owner" }]])
    for (const cut of [NO_DECISION_CUT, { ...NO_DECISION_CUT, ...other }]) for (const k of keys)
      assert.equal(bucket(ITEMS, cut, q, axis)(k).count, ITEMS.filter((d) => matches(d, { ...cut, [axis]: k }, q)).length);
  assert.equal(bucket(ITEMS, NO_DECISION_CUT, "", "by")("owner").count, 2);
  assert.equal(bucket(ITEMS, { by: null, kind: "technical" }, "queue", "by")("owner").count, 1);
});

test("the search needs every word, in the title, the reason or the rejected way", () => {
  const ids = (q) => ITEMS.filter((d) => matches(d, NO_DECISION_CUT, q)).map((d) => d.id.slice(-1)).join("");
  assert.equal(ids("QUEUE second"), "ac");
  assert.equal(ids("private other"), "b");
  assert.equal(ids("  "), "abc");
});

test("the words: who decided, and the state only when it no longer stands", () => {
  assert.equal(headWords(ITEMS[0]), "2026-12-16 · by the agent · technical");
  assert.equal(headWords(ITEMS[2]), "2026-12-14 · by you · technical · replaced");
  assert.equal(headWords(parseDecision("2026-01-01-x", "# T\n")), "2026-01-01");
  assert.equal(cutWords(NO_DECISION_CUT, " ", 3, 3), null);
  assert.equal(cutWords({ by: "owner", kind: null }, "queue", 1, 3), "1 of 3 · by you · “queue”");
});
