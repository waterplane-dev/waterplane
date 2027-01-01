// R-tabs-031: what the start page's Agents view counts and says.
import test from "node:test";
import assert from "node:assert/strict";
import "../../../../../scripts/lib-tsload.mjs";

const { agentLists, agentsHeadline, busiestSession, cpuAtLimit, machineLine, underName, waitText } = await import("./agentsWords.ts");
const { subjectOf } = await import("../../features/tools/logic.ts");
const S = (id, o = {}) => ({ id, cwd: "/r", title: id, createdAt: 1, running: true, idle: true, ...o });
const agent = (id) => ({ id, what: id, startedAt: 1, lastWriteAt: 1 });

test("R-tabs-031 every session is in one list, and the sentence counts exactly the rows", () => {
  const l = agentLists([
    S("old", { idle: false, createdAt: 1 }), S("new", { idle: false, createdAt: 9 }), S("subs", { agents: [agent("a"), agent("b")], createdAt: 5 }),
    S("ask", { asking: { text: "Go on?", at: 5 } }), S("d1", { lastTurnAt: 10 }), S("d2", { lastTurnAt: 20 }), S("fresh"),
  ], null);
  assert.deepEqual(l.working.map((s) => s.id), ["new", "subs", "old"]);
  assert.deepEqual(l.waits.map((s) => s.id), ["ask"]);
  assert.deepEqual(l.finished.map((s) => s.id), ["d2", "d1"], "newest first; one that never ran a turn finished nothing");
  assert.equal(agentsHeadline(l), "3 sessions and 2 subagents work, 1\u00a0waits for you");
});

test("R-tabs-031 the sentence for one, for none and for several waiting", () => {
  const l = (working, waits) => ({ working: Array(working), waits: Array(waits), subagents: 0, finished: [] });
  assert.equal(agentsHeadline(l(1, 0)), "1 session works");
  assert.equal(agentsHeadline(l(0, 0)), "Nothing is running");
  assert.equal(agentsHeadline(l(0, 2)), "Nothing is running, 2\u00a0wait for you");
});

test("R-tabs-031 subagents of a session that waits still count as work", () => {
  const l = agentLists([S("ask", { prompt: { question: "Allow?" }, agents: [agent("a"), agent("b")] })], null);
  assert.equal(agentsHeadline(l), "2 subagents work, 1\u00a0waits for you");
});

test("R-tabs-031 a waiting session is quoted; a dialog nobody could read is not made up", () => {
  assert.equal(waitText(S("a", { asking: { text: " Push it? ", at: 1 } })), "Push it?");
  assert.equal(waitText(S("a", { prompt: { question: "Which one?" }, asking: { text: "x", at: 1 } })), "Which one?");
  assert.equal(waitText(S("a", { awaitingInput: true })), null);
});

test("R-tabs-031 a session named after its repo says the name once", () => {
  assert.equal(underName("ciqkit", "ciqkit", "asked 4m ago"), "asked 4m ago");
  assert.equal(underName("tidy", "ciqkit", ""), "ciqkit");
});

test("R-tabs-031 the CPU is at its limit only after half a minute of it, never across a gap", () => {
  assert.equal(cpuAtLimit([100, 100, 100]), false);
  assert.equal(cpuAtLimit([10, 95, 95, 95, 95, 95, 95]), true);
  assert.equal(cpuAtLimit([95, 95, 95, null, 95, 95]), false);
  assert.equal(cpuAtLimit([95, 95, 95, 60, 95, 95]), false);
});

test("R-tabs-031 the desktop's line: silent when all is well, else what is wrong", () => {
  const ok = { cpu: false, memory: false, disk: false, busiest: null, next: null };
  assert.equal(machineLine(ok), null);
  assert.equal(machineLine({ ...ok, next: "Thu 08:00" }), "Next: Thu 08:00.");
  assert.equal(machineLine({ ...ok, cpu: true, memory: true, busiest: "tidy", next: "x" }), "The CPU is at its limit (busiest session: tidy), memory is tight.");
});

test("R-tabs-031 a session is named for the CPU only from one whole core", () => {
  const at = (cpuPct) => busiestSession({ sys: { procs: { bySession: [{ sessionId: "s", cpuPct }] } } });
  assert.equal(at(60), null);
  assert.deepEqual(at(296), { id: "s", cores: 3 });
  assert.equal(busiestSession(null), null);
});

test("R-desktop-033 a tapped reading is one subject, the graph is of what it draws", () => {
  assert.equal(subjectOf(undefined, true), null);
  assert.equal(subjectOf("disk", false), "disk");
  assert.equal(subjectOf("history", false), "cpu");
  assert.equal(subjectOf("history", true), "models");
});
