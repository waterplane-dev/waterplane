/**
 * The agent count both ends share (`agentcount.ts`): the per-session rule, and
 * the recorded history cut into equal steps — highest per step, a break where
 * the desktop was not recording, never bridged.
 *
 *     node --test packages/shared/test/agentcount.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { AGENT_GAP_MS, MCP_TASK_TYPE, agentCountSteps, agentRowOf, cleanAgentReading, countAgents } from "../dist/index.js";

const MIN = 60_000;

test("a working main loop counts, a waiting, idle, exited or shell session does not; MCP calls are not agents", () => {
  const base = { id: "a", running: true, idle: false };
  assert.equal(agentRowOf(base, false).working, true);
  assert.equal(agentRowOf({ ...base, idle: true }, false).working, false);
  assert.equal(agentRowOf({ ...base, prompt: { kind: "choice" } }, false).working, false, "a box on screen waits on the person");
  assert.equal(agentRowOf(base, true).working, false, "a shell has no turns");
  assert.equal(agentRowOf({ ...base, running: false }, false).working, false);
  const agents = [{ what: "lane", type: "general-purpose", startedAt: 0 }, { what: "mcp", type: MCP_TASK_TYPE, startedAt: 0 }];
  const r = agentRowOf({ ...base, idle: true, agents }, false);
  assert.deepEqual(r.agents.map((a) => a.what), ["lane"]);
  assert.equal(r.working, false, "its own turn ended: counted through its agent only");
  assert.deepEqual(agentRowOf({ ...base, running: false, agents }, false).agents, [], "an exited session runs nothing");
  assert.deepEqual(countAgents([{ working: true, agents: 2 }, { working: false, agents: 1 }]), { sessions: 1, subagents: 3, total: 4, waiting: 1 });
});

test("each step holds the highest count in force during it; the count carried in from before the window is kept", () => {
  const from = 0, to = 60 * MIN;
  const rs = [
    { at: -10 * MIN, s: 1, a: 0, w: 0 }, // carried in
    { at: 20 * MIN, s: 2, a: 5, w: 1 },
    { at: 20 * MIN + 5_000, s: 1, a: 0, w: 0 }, // a five-second spike inside one step
  ];
  const r = agentCountSteps(rs, from, to, 6, to, Infinity);
  assert.equal(r.stepMs, 10 * MIN);
  assert.deepEqual(r.total, [1, 1, 7, 1, 1, 1], "the spike is not averaged away");
  assert.deepEqual(r.subagents, [0, 0, 5, 0, 0, 0]);
  assert.deepEqual(r.waiting, [0, 0, 1, 0, 0, 0]);
});

test("a stretch with no reading for longer than the gap is a break, and nothing is drawn past now", () => {
  const from = 0, to = 60 * MIN;
  const rs = [{ at: 0, s: 1, a: 1, w: 0 }, { at: 40 * MIN, s: 0, a: 0, w: 0 }];
  const r = agentCountSteps(rs, from, to, 6, 50 * MIN);
  const covered = Math.ceil(AGENT_GAP_MS / (10 * MIN));
  assert.deepEqual(r.total.slice(0, covered), new Array(covered).fill(2));
  assert.equal(r.total[3], null, "the desktop was off: a break, not the last count bridged");
  assert.equal(r.total[4], 0);
  assert.equal(r.total[5], null, "the future is not drawn");
});

test("a line off disk is read leniently and never repaired", () => {
  assert.deepEqual(cleanAgentReading({ at: 5, s: 1, a: 2, w: 0 }), { at: 5, s: 1, a: 2, w: 0 });
  assert.equal(cleanAgentReading({ at: 5, s: -1, a: 2, w: 0 }), null);
  assert.equal(cleanAgentReading({ at: "5", s: 1, a: 2, w: 0 }), null);
  assert.equal(cleanAgentReading(null), null);
});
