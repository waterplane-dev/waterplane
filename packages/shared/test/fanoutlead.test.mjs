/** A run's lead (R-automation-080) is part of the run and never one of its repos. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fanoutRuns, intentKind, isBacklogRow, sessionOriginOfIntent, sessionOriginWords } from "../dist/index.js";

const row = (over) => ({ id: "r#0", groupId: "r", origin: "fanout", cwd: "/a", createdAt: 1, state: "done", settledAt: 5,
  payload: { kind: "prompt", steps: ["go"] }, target: { kind: "repo", fresh: true }, trigger: { kind: "now" }, sessionId: "sa", ...over });
const lead = row({ id: "r#lead", origin: "fanout:lead", cwd: "/w", state: "running", settledAt: undefined, sessionId: "L" });
const note = row({ id: "r!1", origin: "fanout:note", cwd: "/w", state: "running", settledAt: undefined, target: { kind: "session", sessionId: "L" } });

test("the run names its lead, counts only its repos, and is over while the lead still talks", () => {
  const [run] = fanoutRuns([row(), lead, note]);
  assert.deepEqual(run.targets.map((t) => t.dir), ["/a"]);
  assert.deepEqual([run.lead.sessionId, run.lead.status], ["L", "running"]);
  assert.equal(run.finishedAt, 5);
  assert.equal(run.followUps, undefined);
  assert.equal(fanoutRuns([row()])[0].lead, undefined);
});

test("lead and note rows are the fan-out's, never backlog items", () => {
  for (const r of [lead, note]) { assert.equal(isBacklogRow(r), false); assert.equal(intentKind(r), "fanout"); }
  assert.equal(sessionOriginWords(sessionOriginOfIntent(lead)).text, "fan-out lead");
  assert.equal(sessionOriginWords(sessionOriginOfIntent(row())).text, "fan-out");
});
