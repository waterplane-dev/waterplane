/**
 * The two verbs a backend's own server can do instead of a key (`sourceverbs.ts`): run a typed
 * `/command` (`CommandSource.run`) and stop the turn (`TurnSource.stop`).
 *
 * A command asked of the server is still a SEND: the gates `deliverInput` applies come first (a session
 * with remote control off is refused, never reaches the server), an Esc still owed for a budget crossing is
 * settled, and the audit row is written. A server that cannot stop the turn falls back to Esc — but only
 * after the screen blocker has looked at the live grid, and a refused Esc stays owed (`tryBudgetEsc`).
 */
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { sessionRoutes } = await import("../dist/routes/session.js");
const { stopTurn, sourceCommand, stopsThroughSource } = await import("../dist/sourceverbs.js");
const { setLiveSourceLookup } = await import("../dist/livesources.js");
const { setSentLog } = await import("../dist/sentlog.js");
const { wireSessionEvents } = await import("../dist/server/sessionEvents.js");

const flush = () => new Promise((r) => setTimeout(r, 15));
afterEach(() => { setLiveSourceLookup(null); setSentLog(null); });

/** A live session whose server answers `/command` and stop with what the test says. */
function live(sources, state = "up") {
  const session = { id: "s1" };
  setLiveSourceLookup((id) => (id === "s1" ? { session, sources, health: () => ({ state }) } : null));
}

/** `session.input` over a fake ctx: what was acked, delivered, settled and audited. */
function input(info, text = "/compact") {
  const out = { acks: [], delivered: [], settled: [], audit: [] };
  setSentLog({ add: (rec) => { out.audit.push(rec); return rec; } });
  const ledger = new Map();
  const c = {
    acks: { get: (id) => ledger.get(id) ?? null, remember: (id, rec) => ledger.set(id, rec), preLossRefusal: () => null },
    netstats: { noteAckReplay: () => {} },
    inputsInFlight: new Map(),
    sessions: {
      get: () => info,
      watchFast: () => null,
      settleBudgetEsc: (...args) => out.settled.push(args),
    },
    deliverInput: async (...args) => { out.delivered.push(args); return { ok: true }; },
    send: (_ws, m) => { if (m.t === "input.ack") out.acks.push(m); },
  };
  sessionRoutes["session.input"]({ c, ws: {}, att: new Set(), msg: { t: "session.input", id: "s1", data: text, submit: true, ackId: "k1" } });
  return out;
}

test("a command with remote control off is refused in words: the server is never asked, nothing is delivered", async () => {
  let asked = 0;
  live({ commands: { run: async () => { asked++; return { ok: true }; } } });
  const out = input({ id: "s1", running: true, remoteControl: false });
  await flush();
  assert.equal(asked, 0);
  assert.deepEqual(out.delivered, []);
  assert.equal(out.acks.length, 1);
  assert.equal(out.acks[0].ok, false);
  assert.match(out.acks[0].reason, /remote control is off/);
  assert.deepEqual(out.settled, [], "a refused send settles nothing");
  assert.deepEqual(out.audit, [], "and records no row for words that went nowhere");
});

test("a command the server runs settles the owed budget Esc as the person's send, and leaves an audit row", async () => {
  const seen = [];
  live({ commands: { run: async (s, text) => { seen.push([s.id, text]); return { ok: true }; } } });
  const out = input({ id: "s1", running: true, remoteControl: true });
  await flush();
  assert.deepEqual(seen, [["s1", "/compact"]]);
  assert.deepEqual(out.settled, [["s1", true]], "settleBudgetEsc(id, byPerson=true) — an Esc owed must not stop the turn this starts");
  assert.deepEqual(out.delivered, [], "nothing is typed");
  assert.equal(out.acks[0].ok, true);
  assert.equal(out.audit.length, 1);
  assert.equal(out.audit[0].kind, "command");
  assert.equal(out.audit[0].text, "/compact");
  assert.equal(out.audit[0].result, "ok");
  assert.match(out.audit[0].detail, /CLI's own server/);
});

test("a server that refuses the command says why in the ack and the audit row", async () => {
  live({ commands: { run: async () => ({ ok: false, reason: "no model" }) } });
  const out = input({ id: "s1", running: true, remoteControl: true });
  await flush();
  assert.equal(out.acks[0].ok, false);
  assert.equal(out.acks[0].reason, "no model");
  assert.equal(out.audit[0].result, "failed");
  assert.match(out.audit[0].detail, /no model/);
});

test("a command the server does not take (null), plain words and a down channel are delivered as before", async () => {
  live({ commands: { run: async () => null } });
  let out = input({ id: "s1", running: true, remoteControl: true });
  await flush();
  assert.equal(out.delivered.length, 1, "null from the server ⇒ typed");
  assert.deepEqual(out.audit, [], "the delivery path owns its own row");
  live({ commands: { run: async () => ({ ok: true }) } });
  out = input({ id: "s1", running: true, remoteControl: true }, "hello there");
  await flush();
  assert.equal(out.delivered.length, 1, "not a /command");
  live({ commands: { run: async () => ({ ok: true }) } }, "down");
  out = input({ id: "s1", running: true, remoteControl: true });
  await flush();
  assert.equal(out.delivered.length, 1, "a down channel is typed, never waited on");
});

test("sourceCommand: a throwing run is a failed verdict, not an exception", async () => {
  live({ commands: { run: async () => { throw new Error("socket closed"); } } });
  assert.deepEqual(await sourceCommand("s1", "/compact"), { ok: false, reason: "socket closed" });
  assert.equal(sourceCommand("s1", "compact"), null);
  assert.equal(sourceCommand("nope", "/compact"), null);
});

test("stopTurn: the server's stop needs no Esc and never asks the screen", async () => {
  live({ turns: { stop: async () => ({ ok: true }) } });
  const writes = []; let asked = 0;
  const r = await stopTurn({ write: (...a) => { writes.push(a); return true; } }, "s1", () => { asked++; return null; });
  assert.equal(r.ok, true);
  assert.match(r.why, /was stopped/);
  assert.deepEqual(writes, []);
  assert.equal(asked, 0);
});

test("stopTurn: a failed server stop asks the screen blocker BEFORE the Esc; a refusal sends no key", async () => {
  for (const failing of [{ stop: async () => ({ ok: false }) }, { stop: async () => { throw new Error("down"); } }]) {
    live({ turns: failing });
    const writes = [];
    const sess = { write: (...a) => { writes.push(a); return true; } };
    const refused = await stopTurn(sess, "s1", () => "No Esc was sent: a question is on screen right now, and Esc would answer it.");
    assert.equal(refused.ok, false);
    assert.match(refused.why, /question is on screen/);
    assert.deepEqual(writes, [], "the refusal keeps the key unsent");
    const sent = await stopTurn(sess, "s1", () => null);
    assert.equal(sent.ok, true);
    assert.deepEqual(writes, [["s1", "\x1b"]], "one Esc once the screen allows it");
  }
});

test("stopsThroughSource: only a live channel with a stop", () => {
  live({ turns: { stop: async () => ({ ok: true }) } });
  assert.equal(stopsThroughSource("s1"), true);
  live({ turns: { stop: async () => ({ ok: true }) } }, "down");
  assert.equal(stopsThroughSource("s1"), false);
  live({ turns: {} });
  assert.equal(stopsThroughSource("s1"), false);
});

// ── tryBudgetEsc over wireSessionEvents: a failed stop keeps the Esc owed ──
/** wireSessionEvents against a recording fake: only `sessions.on` and the budget helpers it calls are real. */
function wired(grid) {
  const sessions = new EventEmitter();
  const calls = { settled: [], writes: [], notified: [] };
  Object.assign(sessions, {
    setItemLookup() {}, liveGrid: () => grid,
    settleBudgetEsc: (id) => calls.settled.push(id),
    write: (id, d) => { calls.writes.push([id, d]); return true; },
  });
  const deep = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : deep()), apply: () => deep() });
  const ctx = new Proxy({ sessions, ROOT: mkdtempSync(join(tmpdir(), "wp-sv-")), notify: (kind, p) => calls.notified.push([kind, p]), clients: new Set(), attached: new Map(), send() {}, broadcast() {} },
    { get: (t, k) => (k in t ? t[k] : deep()) });
  wireSessionEvents(ctx);
  return { sessions, calls };
}
const budgeted = { id: "s1", cwd: "/tmp/r", title: "t", running: true, turnActive: true, prompt: null, awaitingInput: false,
  budget: { cfg: { interrupt: true, hard: true }, verdict: { state: "over" } } };

test("a server that cannot stop the turn, with a box on screen, keeps the Esc owed: no key, no settle, the notification says so", async () => {
  live({ turns: { stop: async () => ({ ok: false }) } });
  const BOX = "Do you want to proceed?\n ❯ 1. Yes\n   2. No\n";
  const { sessions, calls } = wired(BOX);
  sessions.emit("budgetTripped", "s1", budgeted);
  await flush();
  assert.deepEqual(calls.writes, [], "the screen blocker ran before the Esc fallback");
  assert.deepEqual(calls.settled, [], "still owed");
  assert.equal(calls.notified.length, 1);
  assert.match(calls.notified[0][1].body, /question is on screen/);
  assert.match(calls.notified[0][1].body, /will be interrupted once a running turn shows/);
});

test("the same owed Esc, retried once the server answers, is settled and said once", async () => {
  let ok = false;
  live({ turns: { stop: async () => ({ ok }) } });
  const { sessions, calls } = wired("");
  sessions.emit("budgetEscDue", "s1", budgeted);
  await flush();
  assert.deepEqual(calls.settled, []);
  assert.deepEqual(calls.notified, [], "a late retry that fails is quiet");
  ok = true;
  sessions.emit("budgetEscDue", "s1", budgeted);
  await flush();
  assert.deepEqual(calls.settled, ["s1"]);
  assert.deepEqual(calls.writes, [], "the server stopped it: no key");
  assert.equal(calls.notified.length, 1);
});
