/**
 * Finished sessions close themselves (R-sessions-076), without a daemon: what counts as "something
 * is left" (`staysOpen`), when a pass may act (`FinishedSweep`), and that a restart keeps what a
 * closed session was reopened as (`ReopenedSlice`).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeFinishedSetting } from "@waterplane/shared";

delete process.env.WATERPLANE_FINISHED_CLOSE_MS;
const { FINISHED_BOOT_MS, FINISHED_CLOSE_MS, FinishedSweep, closedNote, cronJobsLeft, staysOpen } = await import("../dist/backlog/backlogfinished.js");
const { ReopenedSlice } = await import("../dist/sessions/reopened.js");

const NOW = 1_800_000_000_000;
const OLD = NOW - FINISHED_CLOSE_MS - 1;
const S = (over) => ({ id: "s", cwd: "/r", title: "r", running: true, claudeSessionId: "c", firstPrompt: "do it", lastTurnAt: OLD, ...over });
const F = (over) => ({ now: NOW, attached: false, rows: [], blocker: null, idleMs: FINISHED_CLOSE_MS + 1, openDelivery: false, companion: false, leading: false, ...over });
const row = (over) => ({ id: "i", sessionId: "s", state: "done", createdAt: 1, settledAt: OLD, target: { kind: "repo", fresh: true }, ...over });

test("a finished session with nothing left may close, whoever opened it", () => {
  assert.equal(staysOpen(S(), F()), null);
  assert.equal(staysOpen(S({ origin: { kind: "fanout" } }), F({ rows: [row({ origin: "fanout" })] })), null);
  assert.equal(staysOpen(S({ claudeSessionId: undefined, backendSessionId: "b" }), F()), null);
});

test("anything still left keeps it open, each with its own reason", () => {
  const left = {
    "a question in prose": [S({ asking: { text: "Shall I?", at: 1 } })],
    "a box": [S({ prompt: { question: "?", options: [] } })],
    "an unread answer": [S({ newActivity: true })],
    "a star": [S({ starred: true })],
    "a follow-up flag": [S({ followUp: { by: "you", at: 1 } })],
    "an agent": [S({ agents: [{ what: "x" }] })],
    "a background shell": [S({ shellList: [{ pid: 1, command: "tail -f x" }] })],
    "a shell nobody could list": [S({ shells: true })],
    "a stalled retry": [S({ netRetry: { state: "gaveup" } })],
    "no id to reopen it by (a plain shell)": [S({ claudeSessionId: undefined })],
    "nothing asked in it": [S({ firstPrompt: undefined, lastTurnAt: undefined })],
    "somebody looking": [S(), { attached: true }],
    "seen a moment ago": [S(), { seenAt: NOW - 1000 }],
    "a recent turn": [S({ lastTurnAt: NOW - 1000 })],
    "no clock at all": [S({ lastTurnAt: undefined }), { idleMs: null }],
    "a wall": [S(), { blocker: "the session is blocked on a usage limit" }],
    "an unconfirmed prompt": [S(), { openDelivery: true }],
    "a companion shell": [S(), { companion: true }],
    "a run it leads": [S(), { leading: true }],
    "work running in it": [S(), { rows: [row({ state: "running" })] }],
    "work aimed at it": [S(), { rows: [row({ sessionId: undefined, state: "queued", target: { kind: "session", sessionId: "s" } })] }],
    "an item kept open": [S(), { rows: [row({ closeWhenDone: false })] }],
    "failed work": [S(), { rows: [row({ state: "failed" })] }],
  };
  const said = Object.entries(left).map(([what, [s, f]]) => { const why = staysOpen(s, F(f)); assert.ok(why, what); return why; });
  assert.ok(new Set(said).size > 15, "the reasons tell the cases apart");
});

test("a failure somebody has since worked on, a note that failed and a foreground command hold nothing", () => {
  assert.equal(staysOpen(S(), F({ rows: [row({ state: "failed", settledAt: OLD - 3_600_000 })] })), null);
  assert.equal(staysOpen(S(), F({ rows: [row({ state: "failed", origin: "fanout:note" })] })), null);
  assert.equal(staysOpen(S({ shellList: [{ pid: 1, foreground: true }] }), F()), null);
});

test("a repeating job counts only when it was really set up and not taken back", () => {
  const call = (n) => `{"type":"tool_use","id":"toolu_1","name":"${n}","input":{}}`;
  assert.equal(cronJobsLeft(`the tool "name":"CronCreate" is available`), 0);
  assert.equal(cronJobsLeft(call("CronCreate")), 1);
  assert.equal(cronJobsLeft(call("CronCreate") + call("CronDelete")), 0);
});

function world(list, { slow = async () => null } = {}) {
  const w = { list, now: NOW, attached: new Set(), removed: [] };
  const sessions = {
    list: () => w.list, get: (id) => w.list.find((s) => s.id === id) ?? null, successorOf: () => null, listClosed: () => [],
    autoFireBlocker: () => null, idleMs: () => null,
    remove: (id, _cb, by) => { w.removed.push([id, by]); w.list = w.list.filter((s) => s.id !== id); return true; },
  };
  w.sweep = new FinishedSweep({ sessions, intents: { list: () => w.rows ?? [] }, isAttachedToSomeone: (id) => w.attached.has(id) }, () => w.now, NOW - FINISHED_BOOT_MS, slow);
  return w;
}

test("a pass closes what is finished as auto-done, and nothing when the switch is off", async () => {
  const w = world([S({ id: "a" }), S({ id: "b", starred: true })]);
  assert.deepEqual(await w.sweep.pass(false), []);
  assert.deepEqual((await w.sweep.pass(true)).map((s) => s.id), ["a"]);
  assert.deepEqual(w.removed, [["a", "auto-done"]]);
});

test("nothing closes just after the desktop started", async () => {
  const w = world([S()]);
  w.now -= 1;
  assert.deepEqual(await w.sweep.pass(true), []);
  w.now += 1;
  assert.equal((await w.sweep.pass(true)).length, 1);
});

test("a tap during the slow reads wins, and looking at it starts the two hours again", async () => {
  const w = world([S()], { slow: async () => { w.attached.add("s"); return null; } });
  assert.deepEqual(await w.sweep.pass(true), []);
  await w.sweep.pass(true);
  w.attached.clear();
  w.now += FINISHED_CLOSE_MS - 1;
  assert.match(w.sweep.reason(w.list[0]), /short while/);
  w.now += 1;
  assert.equal(w.sweep.reason(w.list[0]), null);
});

test("words typed and not sent keep it open; one session that throws does not stop the others", async () => {
  const w = world([S({ id: "typed" }), S({ id: "broken" }), S({ id: "free" })], {
    slow: async (s) => { if (s.id === "broken") throw new Error("no screen"); return s.id === "typed" ? "words are typed in it and not sent" : null; },
  });
  assert.deepEqual((await w.sweep.pass(true)).map((s) => s.id), ["free"]);
});

test("a lead stays open while one of its repos is at work, and may close after", async () => {
  const w = world([S({ id: "L" }), S({ id: "r1", turnActive: true, starred: true })]);
  const run = (over) => row({ groupId: "g", cwd: "/r", title: "r", ...over });
  w.rows = [run({ id: "g#lead", origin: "fanout:lead", sessionId: "L" }), run({ id: "g#0", origin: "fanout", sessionId: "r1" })];
  assert.match(w.sweep.reason(w.list[0]), /leads a fan-out/);
  w.list[1].turnActive = false;
  assert.equal(w.sweep.reason(w.list[0]), null);
});

test("a repo's unread answer does not hold it when its run has a lead; without one it does", () => {
  const w = world([S({ id: "r1", newActivity: true })]);
  const target = row({ id: "g#0", groupId: "g", origin: "fanout", cwd: "/r", sessionId: "r1" });
  w.rows = [target];
  assert.match(w.sweep.reason(w.list[0]), /not been opened/);
  w.rows = [target, row({ id: "g#lead", groupId: "g", origin: "fanout:lead", sessionId: "gone" })];
  assert.equal(w.sweep.reason(w.list[0]), null);
  w.rows[1].state = "running";
  assert.equal(w.sweep.reason(w.list[0]), null, "a lead still at work, or waiting on a question, reads them too");
  w.rows[1].state = "failed";
  assert.match(w.sweep.reason(w.list[0]), /not been opened/, "a lead that never got its brief reads nothing");
});

test("on unless switched off; the note names the way back", () => {
  assert.deepEqual([undefined, null, "1", "0", "false"].map(closeFinishedSetting), [true, true, true, false, false]);
  const n = closedNote(Array.from({ length: 6 }, (_, i) => ({ title: `t${i}` })));
  assert.match(n.title, /^6 finished/);
  assert.match(n.body, /t3 and 2 more.*Recently closed.*Settings/);
});

test("what a session was reopened as survives a restart", () => {
  const root = mkdtempSync(join(tmpdir(), "waterplane-reopened-"));
  const a = new ReopenedSlice(root);
  a.note("old", "new"); a.note("same", "same");
  const b = new ReopenedSlice(root);
  assert.deepEqual([b.next("old"), b.next("same"), b.next("other")], ["new", null, null]);
  rmSync(root, { recursive: true, force: true });
});

test("a fan-out repo's row knows its session before anything is typed, so a fast turn's end is not missed", async () => {
  const { FanoutManager } = await import("../dist/fanout.js");
  const seen = [];
  const m = Object.create(FanoutManager.prototype);
  m.intents = { noteSession: (id, sid) => seen.push(`note ${id} ${sid}`) };
  // Everything the delivery asks of the sessions is recorded; it finds nothing to type into.
  m.sessions = new Proxy({ create: async () => { seen.push("create"); return { id: "S" }; } }, { get: (t, k) => t[k] ?? (() => { seen.push("deliver"); throw new Error("no session"); }) });
  await m.runTarget({ id: "g#0", groupId: "g", cwd: "/r", title: "r", origin: "fanout", payload: { kind: "prompt", steps: ["go"] } }).catch(() => {});
  assert.deepEqual(seen.slice(0, 3), ["create", "note g#0 S", "deliver"]);
});
