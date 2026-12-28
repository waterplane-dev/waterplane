/** R-ui-149: a button that sent a slash command says so itself. */
import "../../../../scripts/lib-tsload.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";

const { cmdStateOf } = await import("./useCmdState.ts");
const { compactSaid } = await import("../features/context/logic.ts");
const { queuedRuns } = await import("../features/schedule/logic.ts");
const row = (status, text = "/compact", sessionId = "s1") => ({ sessionId, text, status });

test("a command on this phone with the link down is queued, one that went is sent for its moment", () => {
  assert.equal(cmdStateOf([], "s1", "/compact", true, null), null, "never tapped: the button");
  assert.deepEqual(cmdStateOf([row("queued")], "s1", "/compact", false, 5), { word: "queued", at: 5 });
  assert.deepEqual(cmdStateOf([row("pending")], "s1", "/compact", true, 5), { word: "sent", at: 5 });
  assert.deepEqual(cmdStateOf([], "s1", "/compact", true, 5), { word: "sent", at: 5 });
  assert.equal(cmdStateOf([row("queued", "/compact", "s2"), row("queued", "/login")], "s1", "/compact", false, null), null, "another session's, or another command");
});

test("a send the queue gave up on brings the button back", () => {
  assert.equal(cmdStateOf([row("failed")], "s1", "/compact", true, 5), null);
});

test("/compact is offered again once the chart shows a compaction newer than the tap", () => {
  const sent = { word: "sent", at: 100 };
  assert.equal(compactSaid(sent, [{ t: 50, kind: "compact" }]), "sent", "an older one is not this one");
  assert.equal(compactSaid(sent, [{ t: 150, kind: "limit" }]), "sent");
  assert.equal(compactSaid(sent, [{ t: 150, kind: "compact" }]), null);
  assert.equal(compactSaid(null, []), null);
});

test("a schedule whose run waits in the queue is found by its id, one that gave up is not", () => {
  const run = (id, status) => ({ mode: "op", op: { t: "schedule.run", id }, status });
  assert.deepEqual([...queuedRuns([run("a", "queued"), run("b", "failed"), { mode: "op", op: { t: "schedule.save", entry: { id: "c" } }, status: "queued" }])], ["a"]);
});
