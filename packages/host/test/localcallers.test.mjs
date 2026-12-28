/**
 * Who used the local runner (`localcallers.ts`, R-local-models-007): what is read off `lsof` and `ps`,
 * the rule that a connection alone is never "used", and the document the phone draws.
 */
import "../../../scripts/lib-tmuxiso.mjs"; // any tmux this test starts runs in a socket dir of its own
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { parseRunnerClients, programLabel, envSessionId, settleReadings, LocalCallerLog, OWN } = await import("../dist/localcallers.js");
const { ownRunnerCall, ownRunnerCallOpen } = await import("../dist/localrt.js");

const SEC = 1000;
const MODEL = "qwen3-vl:30b-a3b-instruct";

test("lsof: the runner's clients, never the runner's own side of the same connection", () => {
  const text = "p13957\ncollama\nf7\nn127.0.0.1:11434->127.0.0.1:56447\np35210\ncnode\nf38\nn127.0.0.1:56447->127.0.0.1:11434\nf40\nn127.0.0.1:56448->127.0.0.1:11434\n";
  assert.deepEqual(parseRunnerClients(text, "11434"), [35210]);
  assert.deepEqual(parseRunnerClients("", "11434"), []);
});

test("a program is named by its script or module, and no other argument is ever kept", () => {
  assert.equal(programLabel("/x/.venv/bin/python -m hablaya"), "python -m hablaya");
  assert.equal(programLabel("/opt/homebrew/bin/python3.12 scripts/bench.py --token s3cret"), "python bench.py");
  assert.equal(programLabel("node /a/b/run.mjs KEY=abc"), "node run.mjs");
  assert.equal(programLabel("node --require ./secret.js run.mjs"), "node", "an option may take a value: say less");
  assert.equal(programLabel("python -c import os; key='abc'"), "python");
  assert.equal(programLabel("/usr/bin/curl -H Authorization:abc http://127.0.0.1:11434"), "curl");
});

test("the session id a process inherited is read whole or not at all", () => {
  assert.equal(envSessionId(" PATH=/bin WATERPLANE_SESSION_ID=15a26cc8 HOME=/Users/x"), "15a26cc8");
  assert.equal(envSessionId(" MY_WATERPLANE_SESSION_ID=15a26cc8"), null);
  assert.equal(envSessionId(" PATH=/bin"), null);
});

test("a reading counts only inside a logged request, and never for more callers than requests", () => {
  // Ended in second 100, took 20 s: certainly running from 81 to 100.
  const span = { at: 100 * SEC, wallMs: 20 * SEC, model: MODEL };
  const at = (s, ...keys) => ({ from: s * SEC, to: s * SEC + 100, keys });
  assert.deepEqual(settleReadings([at(90, "a")], [span]).uses, [{ key: "a", model: MODEL, at: 90 * SEC + 100 }]);
  for (const s of [79, 80.5, 100.5]) assert.equal(settleReadings([at(s, "a")], [span]).uses.length, 0, `second ${s} is not certain`);
  const two = settleReadings([at(90, "a", "b")], [span]);
  assert.deepEqual(two.uses, [], "one request, two connected: nobody can say which asked");
  assert.equal(two.rest.length, 1, "it waits: the other's request may end later");
  assert.equal(settleReadings([at(90, "a", "b")], [span, { ...span, at: 110 * SEC, wallMs: 30 * SEC }]).uses.length, 2);
  const mixed = settleReadings([at(90, "a", "b")], [span, { ...span, model: "gemma4:e4b" }]).uses;
  assert.deepEqual(mixed.map((u) => u.model), [null, null], "two models at once: used, and the model stays unknown");
});

test("the host's own calls are told apart from its polls, by the runner's address", async () => {
  let during = null;
  await ownRunnerCall("http://127.0.0.1:11434/api/chat", async () => { during = ownRunnerCallOpen(); });
  assert.equal(during, true);
  assert.equal(ownRunnerCallOpen(), false);
  await ownRunnerCall("https://api.example.com/v1/chat/completions", async () => { during = ownRunnerCallOpen(); });
  assert.equal(during, false, "another engine is not the runner");
  await assert.rejects(ownRunnerCall("http://127.0.0.1:11434/api/chat", async () => { throw new Error("x"); }));
  assert.equal(ownRunnerCallOpen(), false, "a failed call is closed too");
});

/** A log over a desktop described in data: which pids are connected, and what each one is. */
function desk(over = {}) {
  const d = {
    live: [{ id: "live1", title: "app", tabTitle: "bench the models", cwd: "/r/app", running: true, claudeSessionId: "conv1", model: "claude-opus-5-6" }],
    closed: [], next: {}, connected: [], procs: {}, panes: {}, log: { readable: true, file: "/log", readAt: 1 }, loaded: [MODEL], size: 0, own: false, reads: 0, ...over,
  };
  const deps = {
    sessions: { list: () => d.live, listClosed: () => d.closed, successorOf: (id) => d.next[id] ?? null, ourPanes: async () => [] },
    runner: () => ({ reachable: true, loaded: d.loaded, known: [MODEL], log: d.log }),
    clients: async () => { d.reads++; if (d.fail) throw new Error(d.fail); return d.connected; },
    proc: async (pid) => d.procs[pid] ?? null,
    paneOf: async (pid) => d.panes[pid] ?? null,
    logSize: async () => d.size,
    ownCallOpen: () => d.own,
  };
  const root = over.root ?? mkdtempSync(join(tmpdir(), "localcallers-"));
  const log = new LocalCallerLog(root, deps);
  /** The log line of a request that was running just now, read later. */
  const answered = (model = MODEL) => { const now = Date.now(); log.requests([{ at: now + 5 * SEC, wallMs: 30 * SEC, model }], now); };
  const rows = () => log.doc(new Set([MODEL])).rows;
  return { d, log, root, answered, rows };
}

test("a script a claude session ran is that session's, by its pane; its own CLI is not named as a program", async () => {
  const { log, answered, rows, d } = desk({ connected: [11], procs: { 11: { command: "python bench.py --key abc", envSession: null, cwd: "/r/app" } }, panes: { 11: { sessionId: "live1", own: false } } });
  await log.tick();
  assert.deepEqual(rows()[0].models, {}, "connected is not yet used");
  assert.deepEqual(rows()[0].now, { model: MODEL });
  answered();
  const [row] = rows();
  assert.equal(row.key, "s:live1");
  assert.equal(row.title, "bench the models");
  assert.equal(row.program, "python bench.py");
  assert.equal(row.conversationId, "conv1");
  assert.equal(row.live, true);
  assert.ok(row.models[MODEL] > 0);
  d.panes[12] = { sessionId: "live1", own: true };
  d.procs[12] = { command: "claude", envSession: null };
  const own = desk({ ...d, connected: [12] });
  await own.log.tick();
  own.answered();
  assert.equal(own.rows()[0].program, undefined);
});

test("a server a session left behind is still that session's, by the id it inherited", async () => {
  const { log, answered, rows, d } = desk({ connected: [11], procs: { 11: { command: "node server.mjs", envSession: "live1", cwd: "/r/app/srv" } } });
  await log.tick();
  d.connected = []; d.procs = {}; // gone before the runner logs the request
  await log.tick();
  answered();
  assert.equal(rows()[0].sessionId, "live1");
});

test("a program no session started is named as one, and another host's session id names nobody of ours", async () => {
  const { log, answered, rows } = desk({ connected: [11], procs: { 11: { command: "/v/bin/python -m hablaya", envSession: "elsewhere", cwd: "/r/spanish/server" } } });
  await log.tick();
  assert.deepEqual(rows(), [], "a program that is only connected may be polling: not listed yet");
  answered();
  const [row] = rows();
  assert.deepEqual([row.kind, row.program, row.cwd, row.sessionId], ["program", "python -m hablaya", "/r/spanish/server", undefined]);
});

test("a closed session keeps its conversation; a reopened one is listed once, as the session it is now", async () => {
  const t = desk({ connected: [11], procs: { 11: { command: "node a.mjs", envSession: null } }, panes: { 11: { sessionId: "live1", own: false } } });
  await t.log.tick();
  t.answered();
  t.d.live = [];
  assert.equal(t.rows()[0].live, undefined);
  assert.equal(t.rows()[0].conversationId, "conv1");
  t.d.live = [{ id: "live2", title: "app", cwd: "/r/app", running: true, claudeSessionId: "conv1", model: `ollama/${MODEL}` }];
  t.d.next = { live1: "live2" };
  const rows = t.rows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].sessionId, "live2");
  assert.equal(rows[0].runsOn, MODEL, "its own model is local too");
  assert.ok(rows[0].models[MODEL] > 0, "and what it did before is kept");
});

test("sessions that ran on a local model are listed without any reading; an untouched one is not", () => {
  const c = { cwd: "/r/app", title: "app", closedAt: 50, lastActiveAt: 40, model: MODEL };
  const { rows } = desk({ closed: [{ ...c, id: "c1", turns: 3 }, { ...c, id: "c2", turns: 0 }, { ...c, id: "c3", turns: 2, model: "claude-opus-5-6" }] });
  assert.deepEqual(rows().map((r) => [r.sessionId, r.models[MODEL]]), [["c1", 40]]);
});

test("waterplane's own question counts as a caller, so it never lands on a bystander", async () => {
  const { log, answered, rows } = desk({ own: true, connected: [11], procs: { 11: { command: "node idle.mjs", envSession: null, cwd: "/r/x" } } });
  await log.tick();
  answered();
  assert.ok(rows().every((r) => Object.keys(r.models).length === 0), "two callers, one request");
  const alone = desk({ own: true });
  await alone.log.tick();
  alone.answered();
  assert.deepEqual(alone.rows().map((r) => [r.key, r.kind]), [[OWN, "host"]]);
});

test("nothing loaded and a quiet log: the connections are not read at all", async () => {
  const { log, d } = desk({ loaded: [], size: 10 });
  await log.tick(); // the first look has nothing to compare the size with
  const after = d.reads;
  await log.tick();
  await log.tick();
  assert.equal(d.reads, after);
  d.size = 11; // a load writes to the log before the model answers
  await log.tick();
  assert.equal(d.reads, after + 1);
});

test("what cannot be read is said, and the record outlives a restart", async () => {
  const t = desk({ connected: [11], procs: { 11: { command: "node a.mjs", envSession: null } }, panes: { 11: { sessionId: "live1", own: false } } });
  await t.log.tick();
  t.answered();
  const again = desk({ root: t.root });
  assert.ok(again.rows()[0].models[MODEL] > 0);
  again.d.fail = "this desktop has no `lsof`.";
  await again.log.tick();
  assert.match(again.log.doc(new Set()).why, /no `lsof`/);
  const blind = desk({ log: { readable: false, file: null, reason: "on Linux ollama logs to the journal." } });
  await blind.log.tick();
  assert.match(blind.log.doc(new Set()).why, /journal/);
  assert.equal(blind.d.reads, 0, "without the log nothing could prove a reading");
});
