import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { decisionProblems, overview, parseDecision, readDecisions, requirementIds } from "./decisions.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const rec = (id, over = {}, prose = "Why: a\nRejected: b\n  and c\n") => {
  const f = { status: "accepted", "decided-by": "agent", kind: "technical", ...over };
  return parseDecision(id, `# Title ${id}\n${Object.entries(f).map(([k, v]) => `- ${k}: ${v}`).join("\n")}\n\n${prose}`);
};

test("a clean pair has no problems, and a wrapped line belongs to its section", () => {
  const old = rec("2026-01-01-old", { status: "superseded", "superseded-by": "2026-01-02-new" });
  const now = rec("2026-01-02-new", { "decided-by": "owner", affects: "R-a-001, 2026-01-01-old, packages/host" });
  assert.deepEqual(decisionProblems([old, now], new Set(["R-a-001"])), []);
  assert.equal(now.prose.Rejected, "b and c");
});

test("each broken shape is named", () => {
  const p = decisionProblems([
    rec("no-date"),
    rec("2026-01-01-words", { status: "done", "decided-by": "claude", kind: "ui", owner: "x" }),
    rec("2026-01-01-empty", {}, ""),
    rec("2026-01-01-half", { status: "superseded" }),
    rec("2026-01-01-live", { "superseded-by": "2026-01-01-half" }),
    rec("2026-01-01-gone", { status: "superseded", "superseded-by": "2026-01-01-nope" }),
    rec("2026-01-01-refs", { affects: "R-a-999, 2026-01-01-nope" }),
    parseDecision("2026-01-01-untitled", "- status: accepted\n"),
  ], new Set(["R-a-001"])).join("\n");
  for (const want of [/no-date: the file name/, /words: status is "done"/, /words: decided-by is "claude"/, /words: kind is "ui"/,
    /words: unknown field "owner"/, /empty: no `Why:`/, /empty: no `Rejected:`/, /half: superseded but no/, /live: superseded-by on a record/,
    /gone: superseded-by 2026-01-01-nope/, /refs: affects R-a-999/, /refs: affects 2026-01-01-nope/, /untitled: no `# title`/])
    assert.match(p, want);
});

test("without a requirements list the IDs are not checked, never reported missing", () => {
  assert.deepEqual(decisionProblems([rec("2026-01-01-a", { affects: "R-a-999" })], null), []);
});

test("the overview holds live records that contain every word; --all adds the rest", () => {
  const list = [rec("2026-01-02-queue"), rec("2026-01-01-queue-old", { status: "dropped" })];
  assert.equal(overview(list, ["QUEUE", "title"]).length, 1);
  assert.equal(overview(list, ["queue"], true).length, 2);
  assert.deepEqual(overview(list, ["vault"]), []);
});

test("this repo's decision records have no shape problems", () => {
  assert.deepEqual(decisionProblems(readDecisions(ROOT), requirementIds(ROOT)), []);
});
