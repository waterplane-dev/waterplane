/**
 * A Stop ends a TURN, not the work, when the session still has background work
 * running (a background Agent, a Workflow's agents, a background shell still
 * working). 2026-11-27: six agent-posted rows chained with `after`; four settled
 * `done` 2-4 minutes in while their sessions kept committing through background
 * agents for up to 100 minutes, so the next row fired beside them and three
 * sessions edited one tree. R-automation-079.
 *
 * Pinned here: the row stays `running` (and its chain waits) while
 * `sessionBackgroundWork` names something; the first turn end with nothing left
 * completes it; a finish no Stop follows completes on the sweep; a finish never
 * seen settles at the bound, saying so.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { IntentManager } = await import("../dist/intents/manager.js");
const { backgroundWorkText } = await import("../dist/agents.js");

const REPO = "/tmp/waterplane-chainbg-repo";
const settle = () => new Promise((r) => setTimeout(r, 30));

function makeStore(over = {}) {
  const root = mkdtempSync(join(tmpdir(), "waterplane-chainbg-"));
  const state = {
    sessions: [{ id: "S-A", cwd: REPO, running: true }, { id: "S-B", cwd: REPO, running: true }],
    stops: { "S-A": 0, "S-B": 0 },
    bg: {},
    idle: 99_000,
    ran: [],
  };
  const fresh = async (i) => {
    state.ran.push(i.id);
    return { ok: true, detail: "delivered", sessionId: i.id === "A" ? "S-A" : "S-B", watch: "turn" };
  };
  const store = new IntentManager({
    root,
    sessions: () => state.sessions,
    sessionAlive: (id) => state.sessions.some((s) => s.id === id && s.running !== false),
    repoSession: () => null,
    repoAnySession: () => false,
    autoSlotsFree: () => 3,
    autoSlotsDetail: () => undefined,
    revivedSessionFor: () => null,
    diedAtLimit: () => false,
    stopCount: (id) => state.stops[id] ?? 0,
    isHooked: () => true,
    sessionIdleMs: () => state.idle,
    sessionHasPrompt: () => false,
    idleWindowMs: () => 1000,
    reapCeilingMs: () => 60 * 60_000,
    sessionBackgroundWork: (id) => state.bg[id] ?? null,
    groupConcurrency: () => 6,
    knownDirs: async () => new Set([REPO]),
    budgetBlocked: () => false,
    autoFire: () => true,
    logVerdict: () => "unknown",
    executors: { freshSession: fresh, sweep: fresh, deliver: fresh, workItem: fresh, build: fresh, assess: fresh },
    onChange: () => {},
    ...over,
  });
  return { store, state, root };
}

const rowA = () => ({
  id: "A", cwd: REPO,
  payload: { kind: "prompt", steps: ["arch package one"] },
  target: { kind: "repo", fresh: true },
  trigger: { kind: "at", rule: { kind: "once", at: Date.now() - 1000, offsetMin: 0 }, graceMin: 120 },
  title: "package one",
});
const rowB = () => ({
  id: "B", cwd: REPO,
  payload: { kind: "prompt", steps: ["arch package two"] },
  target: { kind: "repo", fresh: true },
  trigger: { kind: "after", id: "A", title: "package one" },
  auto: true,
});

/** Post both, let A fire and reach `running`. */
async function startChain(store) {
  await store.reconcile();
  store.post(rowA());
  store.post(rowB());
  await settle();
  store.kick();
  await settle();
  assert.equal(store.get("A").state, "running", "A was delivered and waits for its turn");
}

/** A Stop on A's session. */
function stopA(store, state) {
  state.stops["S-A"] += 1;
  store.onTurnEnded("S-A", state.stops["S-A"]);
}

test("a Stop with a background agent still running keeps the row running and its chain waiting (R-automation-079)", async (t) => {
  const { store, state, root } = makeStore();
  t.after(() => { store.stop(); rmSync(root, { recursive: true, force: true }); });
  await startChain(store);
  state.bg["S-A"] = "a background agent is still running: P1: move single sheets";
  stopA(store, state);
  assert.equal(store.get("A").state, "running", "the turn ended, the work did not");
  assert.match(store.get("A").blockDetail, /its turn ended, but a background agent is still running: P1/);
  store.kick();
  await settle();
  assert.deepEqual(state.ran, ["A"], "B did not fire while A's agent ran");
  // The agent finishes: the CLI starts a turn with the notification, then Stops.
  state.bg["S-A"] = null;
  stopA(store, state);
  assert.equal(store.get("A").state, "done");
  assert.match(store.get("A").result.detail, /background work it left running had finished/);
  assert.equal(store.get("A").blockDetail, undefined, "the waiting sentence goes with the wait");
  store.kick();
  await settle();
  assert.deepEqual(state.ran, ["A", "B"], "B fires once A's work is finished");
});

test("several turns of background work: each Stop with work left re-holds, the first without completes", async (t) => {
  const { store, state, root } = makeStore();
  t.after(() => { store.stop(); rmSync(root, { recursive: true, force: true }); });
  await startChain(store);
  state.bg["S-A"] = "2 background agents are still running: P1";
  stopA(store, state);
  state.bg["S-A"] = "a background shell is still working: verify P1";
  stopA(store, state);
  assert.equal(store.get("A").state, "running");
  assert.match(store.get("A").blockDetail, /background shell/);
  state.bg["S-A"] = null;
  stopA(store, state);
  assert.equal(store.get("A").state, "done");
});

test("no background work: the Stop completes exactly as before", async (t) => {
  const { store, state, root } = makeStore();
  t.after(() => { store.stop(); rmSync(root, { recursive: true, force: true }); });
  await startChain(store);
  stopA(store, state);
  assert.equal(store.get("A").state, "done");
  assert.equal(store.get("A").result.detail, "its turn finished");
});

test("background work that ends with no Stop after it completes on the sweep once the session is quiet", async (t) => {
  const { store, state, root } = makeStore();
  t.after(() => { store.stop(); rmSync(root, { recursive: true, force: true }); });
  await startChain(store);
  state.bg["S-A"] = "a background shell is still working: npm test";
  stopA(store, state);
  state.idle = 10;
  state.bg["S-A"] = null;
  store.kick();
  await settle();
  assert.equal(store.get("A").state, "running", "the session is not quiet yet — a turn may be starting");
  state.idle = 5_000;
  store.kick();
  await settle();
  assert.equal(store.get("A").state, "done");
  assert.match(store.get("A").result.detail, /background work it left running has finished since/);
});

test("a background finish never seen settles at the bound, saying so — never a wait for ever", async (t) => {
  const { store, state, root } = makeStore({ reapCeilingMs: () => 40 });
  t.after(() => { store.stop(); rmSync(root, { recursive: true, force: true }); });
  // Not silent: the ordinary lost-Stop backstop (`giveUp`) is not this test's subject.
  state.idle = 0;
  await startChain(store);
  state.bg["S-A"] = "a background agent is still running: P9";
  stopA(store, state);
  store.kick();
  await settle();
  // Wait past the 40 ms bound, counted from the Stop.
  await new Promise((r) => setTimeout(r, 50));
  store.kick();
  await settle();
  assert.equal(store.get("A").state, "done", "past the bound");
  assert.equal(store.get("A").result.ok, true, "its turn DID end — a Stop was seen");
  assert.match(store.get("A").result.detail, /still reported background work \(a background agent is still running: P9\) — settled without seeing that work finish/);
});

test("backgroundWorkText: agents (fresh ∪ polled), a working shell; not a server, not the turn's own command", () => {
  const now = Date.now();
  assert.equal(backgroundWorkText(undefined, now), null);
  assert.equal(backgroundWorkText({}, now), null, "no reading is nothing known to be running");
  const a = (id, what) => ({ id, what, startedAt: now, lastWriteAt: now });
  assert.equal(backgroundWorkText({ agents: [a("x", "P1")] }, now), "a background agent is still running: P1");
  assert.equal(backgroundWorkText({ agents: [a("x", "P1")] }, now, [a("y", "P2")]), "2 background agents are still running: P2",
    "a fresh read joins the polled list: an agent launched after the last poll still counts");
  assert.equal(backgroundWorkText({ agents: [a("x", "P1")] }, now, [a("x", "P1")]), "a background agent is still running: P1", "one agent, counted once");
  const sh = (over) => ({ pid: 1, command: "npm test", description: "", startedAt: now - 60_000, cpuMovedAt: now, ...over });
  assert.equal(backgroundWorkText({ shellList: [sh({})] }, now), "a background shell is still working: npm test");
  assert.equal(backgroundWorkText({ shellList: [sh({ cpuMovedAt: now - 3_600_000 })] }, now), null, "a quiet shell is not working");
  assert.equal(backgroundWorkText({ shellList: [sh({ serverLike: true })] }, now), null, "a dev server never finishes — not work to wait on");
  assert.equal(backgroundWorkText({ shellList: [sh({ foreground: true })] }, now), null);
});
