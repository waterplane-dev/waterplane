/**
 * Every rule that puts an item in a group, each with a row as the desktop writes it.
 *
 *     node --test packages/web/src/waiting/group.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { INTENT_BLOCK_ORDER } from "@waterplane/shared";
import { REASON_GROUP } from "./group.ts";
import { DAY, HOUR, MIN, NOW, at, blocked, build, entry, failed, launch, list, one, rule, said, session, sweep, work } from "./waitingHarness.mjs";

const groupOf = (i, over) => one(i, over).group;
const finished = (i, over) => { const it = one(i, over); return [it.group, it.outcome]; };

test("settled: a fresh failure asks, everything else is finished", () => {
  assert.equal(groupOf(failed("build failed (exit 1)")), "notrun");
  assert.equal(groupOf(failed("x", { settledAt: NOW - 7 * DAY + MIN })), "notrun");
  assert.deepEqual(finished(failed("x", { settledAt: NOW - 7 * DAY })), ["finished", "notrun"]);
  assert.deepEqual(finished(failed("x", { archived: true })), ["finished", "notrun"]);
  assert.deepEqual(finished(work({ state: "done", settledAt: NOW - HOUR })), ["finished", "done"]);
  assert.deepEqual(finished(work({ state: "canceled", settledAt: NOW - HOUR, result: { at: NOW, ok: false, detail: "called off from the phone" } })), ["finished", "calledoff"]);
  const withdrawn = work({ origin: "agent", state: "canceled", settledAt: NOW - HOUR, result: { at: NOW, ok: false, detail: "called off by the agent that posted it" } });
  assert.deepEqual(finished(withdrawn), ["finished", "calledoff"]);
});

test("a failure filed away on this phone is finished; something that will still start is not", () => {
  const f = failed("x");
  assert.deepEqual(finished(f, { dismissed: new Map([[`intent:${f.id}`, NOW]]) }), ["finished", "notrun"]);
  const w = work();
  const it = one(w, { dismissed: new Map([[`intent:${w.id}`, NOW]]) });
  assert.equal(it.group, "self");
  assert.equal(it.putAway, false);
});

test("put away: finished before it ran, but never while it runs", () => {
  assert.deepEqual(finished(work({ archived: true })), ["finished", "calledoff"]);
  assert.deepEqual(finished(rule({ archived: true })), ["finished", "calledoff"]);
  assert.equal(groupOf(work({ archived: true, state: "running", startedAt: NOW - HOUR })), "running");
});

test("starting and running", () => {
  for (const state of ["starting", "running"]) assert.equal(groupOf(work({ state, startedAt: NOW - HOUR })), "running");
  assert.equal(groupOf(rule({ state: "running", blockReason: undefined, startedAt: NOW })), "running");
});

test("a rule that comes back repeats, on or off; one that runs once does not", () => {
  assert.equal(groupOf(rule()), "repeats");
  assert.equal(groupOf(rule({ nextAt: null, blockReason: "gate" }, { paused: true })), "repeats");
  const once = { kind: "once", at: at(12, 9) };
  assert.equal(groupOf(build({ trigger: { kind: "at", rule: once }, nextAt: at(12, 9), state: "blocked", blockReason: "notYet" })), "self");
  assert.equal(groupOf(build({ trigger: { kind: "at", rule: once, paused: true }, nextAt: null, state: "blocked", blockReason: "gate" })), "tap");
});

test("every reason the desktop can give has a group, and lands there", () => {
  assert.deepEqual(Object.keys(REASON_GROUP).sort(), [...INTENT_BLOCK_ORDER].sort());
  const tap = Object.entries(REASON_GROUP).filter(([, g]) => g === "tap").map(([r]) => r).sort();
  assert.deepEqual(tap, ["auth", "awaitingAnswer", "gate", "sessionBudget", "sessionGone"]);
  for (const [r, g] of Object.entries(REASON_GROUP)) assert.equal(groupOf(blocked(r)), g, r);
  assert.equal(groupOf(blocked("aReasonFromNextYear")), "self");
});

test("a time still ahead wins over every reason but the two it cannot lift", () => {
  const timed = (r, over = {}) => groupOf(blocked(r, { trigger: { kind: "at", rule: { kind: "once", at: at(10, 17) } }, nextAt: at(10, 17), ...over }));
  for (const r of Object.keys(REASON_GROUP)) assert.equal(timed(r), r === "gate" || r === "sessionGone" ? "tap" : "self", r);
  assert.equal(timed("notYet", { manual: true }), "tap");
  assert.equal(timed("awaitingAnswer", { nextAt: NOW - MIN }), "tap", "a time that has passed lifts nothing");
});

test("held for a tap before the desktop has said so", () => {
  assert.equal(groupOf(work({ manual: true })), "tap");
  assert.equal(groupOf(work({ manual: true, origin: "proposed:find-flaky" })), "tap");
});

test("starting by itself switched off: machine work waits, a person's own does not", () => {
  const off = { auto: false };
  assert.equal(groupOf(work(), off), "tap");
  assert.equal(groupOf(work({ pinned: true }), off), "self");
  assert.equal(groupOf(work({ auto: false }), off), "self");
  assert.equal(groupOf(blocked("notYet", { trigger: { kind: "at", rule: { kind: "once", at: at(10, 17) } }, nextAt: at(10, 17) }), off), "tap",
    "the desktop asks the switch before the clock, so at 17:00 nothing would start");
  assert.equal(groupOf(rule(), off), "repeats");
  for (const auto of [true, null, undefined]) assert.equal(groupOf(work(), { auto }), "self");
});

test("words on this phone", () => {
  const place = (e, over) => said(entry(e), over)?.group ?? null;
  assert.equal(place({}), "unsent");
  assert.equal(place({}, { online: false }), "unsent");
  assert.equal(place({ holdUntilIdle: true }), "unsent");
  assert.equal(place({ status: "pending", sentAt: NOW - 2000 }), null, "an ordinary send must not flash");
  assert.equal(place({ status: "pending", sentAt: NOW - 11_000 }), "unsent");
  assert.equal(place({ status: "failed", failState: "other", failedAt: NOW - HOUR }), "unsent");
  assert.equal(place({ status: "failed", failState: "refused", reason: "that repo is gone", failedAt: NOW - HOUR }), "unsent");
  assert.equal(place({ status: "failed", failState: "unconfirmed", failedAt: NOW - HOUR }), "tap");
  assert.equal(place({ status: "failed", failState: "unconfirmed", failedAt: NOW - 20_000 }), "running", "the desktop is still finding out");
  assert.equal(place({ status: "failed", failState: "unsubmitted", failedAt: NOW - HOUR }), "notrun");
  assert.equal(place({ status: "failed", failState: "unsubmitted", failedAt: NOW - 8 * DAY }), "finished");
});

test("words the person settled: filed away, or said to have run", () => {
  const e = entry({ status: "failed", failState: "unconfirmed", failedAt: NOW - HOUR });
  const key = `queue:${e.ackId}`;
  assert.deepEqual([said(e, { dismissed: new Map([[key, NOW]]) })].map((i) => [i.group, i.outcome]), [["finished", "notrun"]]);
  assert.deepEqual([said(e, { confirmedDone: new Map([[key, NOW]]) })].map((i) => [i.group, i.outcome]), [["finished", "done"]]);
});

test("a sweep is one item: running only while a repo runs, between two where the rest waits, then did not run if one failed", () => {
  assert.equal(groupOf(sweep(["done", "running", "queued"])), "running");
  assert.equal(groupOf(sweep(["done", "starting"])), "running");
  assert.equal(groupOf(sweep(["done", "queued"])), "self", "nothing runs: the next one starts by itself");
  assert.equal(groupOf(sweep(["done", "blocked"], {}, { blockReason: "gate" })), "tap", "what holds the rest holds it");
  assert.equal(groupOf(sweep(["failed", "done", "done"])), "notrun");
  assert.deepEqual(finished(sweep(["failed", "done"], { archived: true })), ["finished", "notrun"]);
  assert.deepEqual(finished(sweep(["done", "done"])), ["finished", "done"]);
  const old = { settledAt: NOW - 8 * DAY };
  assert.deepEqual(finished(sweep(["failed", "done"], old, old)), ["finished", "notrun"]);
});

test("a sweep none of whose repos has started waits for what the first one waits for", () => {
  assert.equal(groupOf(sweep(["blocked", "blocked"], {}, { blockReason: "noSlot" })), "self");
  assert.equal(groupOf(sweep(["blocked"], {}, { blockReason: "gate" })), "tap");
  assert.equal(groupOf(sweep([], { state: "queued", settledAt: undefined })), "self");
});

test("a repeating sweep's run has no head of its own, and its failure still shows", () => {
  const [, ...children] = sweep(["failed", "done"]);
  const it = one(children);
  assert.deepEqual([it.group, it.key, it.row], ["notrun", `sweep:${children[0].groupId}`, null]);
});

test("an opening waiting for its picture goes by itself", () => assert.equal(groupOf(launch()), "self"));

test("jobs on another desktop", () => {
  const job = (state, over = {}) => list({ peerJobs: [{ peer: "pc", jobId: "j1", state, since: NOW - 2 * HOUR, cwd: "/dev/x", ...over }] }).items[0];
  const where = Object.fromEntries(["queued", "waiting", "limit", "running", "done", "failed", "refused", "unreachable"].map((s) => [s, job(s).group]));
  assert.deepEqual(where, { queued: "self", waiting: "self", limit: "self", running: "running", done: "finished", failed: "notrun", refused: "notrun", unreachable: "running" }, "out of reach is not the end: only the desktop itself says how it ended");
  assert.equal(job("failed", { endedAt: NOW - 8 * DAY }).group, "finished");
  assert.deepEqual([job("running", { closed: true })].map((i) => [i.group, i.outcome]), [["finished", "calledoff"]]);
});

test("use up the week: one item, only when it is set up", () => {
  const pace = (over = {}, prefs = {}) => list({ pace: { available: true, pickedThisWeek: false, running: [], plan: null, weeklyPct: 40, weeklyResetAt: null,
    prefs: { repos: [], recurring: false, weekOf: null, lastRepos: [], stopPct: 90, notes: {}, ...prefs }, ...over } }).items;
  assert.equal(pace().length, 0);
  assert.equal(pace({ available: false }, { recurring: true }).length, 0);
  for (const p of [pace({}, { recurring: true }), pace({ pickedThisWeek: true }), pace({ running: [{ repoDir: "/dev/x", posted: 1, live: null }] })]) {
    assert.deepEqual(p.map((i) => [i.key, i.group]), [["pace", "repeats"]]);
  }
  assert.equal(list({ pace: null }).items.length, 0);
});

test("a session's own question or sign-in never moves a running item out of Running", () => {
  const w = work({ state: "running", startedAt: NOW - HOUR, sessionId: "deploy-1" });
  for (const s of [{ awaitingInput: true }, { signedOut: true }]) assert.equal(groupOf(w, { sessions: [session(s)] }), "running");
});

test("one chained behind an item put away waits for a tap; brought back, or finished, it does not", () => {
  const first = (over) => work({ id: "first", ...over }), then = work({ id: "then", trigger: { kind: "after", id: "first", title: "Sort the beds" } });
  const at = (over) => list({ intents: [first(over), then] }).items.find((it) => it.id === "then").group;
  assert.equal(at({ archived: true }), "tap");
  assert.equal(at({}), "self");
  assert.equal(at({ archived: true, state: "done", settledAt: NOW }), "self", "it ran: nothing stands in the way");
});
