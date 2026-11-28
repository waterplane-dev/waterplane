/**
 * The queue hook's edges, pure (`core/queue/queueEdges.ts`): the reconnect drain's state machine,
 * the rollback when the socket goes, the mount requeue, the lane sweep and the hold wall.
 *
 *     node --test packages/web/src/core/queue/queueEdges.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { drainStep, holdWallOf, isParked, laneSweep, requeueOnMount, rollbackStuck } from "./queueEdges.ts";
import { ORPHAN_REASON } from "./orphans.ts";

const row = (ackId, o = {}) => ({ ackId, sessionId: "s1", cwd: "/r", text: `words ${ackId}`, ts: 1, status: "queued", ...o });
const sess = (id, o = {}) => ({ id, cwd: `/r/${id}`, running: true, ...o });

// ── isParked ──

test("isParked: queued AND offline AND not armed", () => {
  assert.equal(isParked(row("a", { offline: true })), true);
  assert.equal(isParked(row("a", { offline: true, armed: true })), false, "released by a person");
  assert.equal(isParked(row("a")), false, "typed online");
  assert.equal(isParked(row("a", { offline: true, status: "pending" })), false);
  assert.equal(isParked(row("a", { offline: true, status: "failed" })), false);
});

// ── drainStep ──

/** Run the effect's sequence of (status, relayHeld) and collect each step's `run`. */
function drive(steps) {
  let seen = null, deferred = false;
  const runs = [], clears = [];
  for (const [status, held] of steps) {
    const s = drainStep(seen, deferred, status, held);
    seen = s.seen; deferred = s.deferred;
    runs.push(s.run); clears.push(s.clearRelaySent);
  }
  return { runs, clears, seen, deferred };
}

test("drainStep: drains once on the edge INTO open, never on a re-run with nothing new", () => {
  const d = drive([["connecting", false], ["open", false], ["open", false], ["open", false]]);
  assert.deepEqual(d.runs, [false, true, false, false]);
});

test("drainStep: the first run with the socket already open drains (null → open is an edge)", () => {
  assert.equal(drainStep(null, false, "open", false).run, true);
});

test("drainStep: an open edge while the relay holds the queue is DEFERRED and runs exactly once when the gate opens", () => {
  const d = drive([["closed", false], ["open", true], ["open", true], ["open", false], ["open", false]]);
  assert.deepEqual(d.runs, [false, false, false, true, false]);
  assert.equal(d.deferred, false);
});

test("drainStep: a relay gate opening with NO deferred edge does not drain (a visible/resume claim never asks twice)", () => {
  const d = drive([["open", false], ["open", true], ["open", false]]);
  assert.deepEqual(d.runs, [true, false, false]);
});

test("drainStep: the link dropping clears a deferred drain and the relay's sent count", () => {
  const d = drive([["closed", false], ["open", true], ["closed", true], ["closed", false]]);
  assert.deepEqual(d.runs, [false, false, false, false]);
  assert.deepEqual(d.clears, [false, false, true, false], "only the open → not-open edge clears the count");
  assert.equal(d.deferred, false);
  const again = drainStep(d.seen, d.deferred, "open", false);
  assert.equal(again.run, true, "the next reconnect drains on its own edge");
});

test("drainStep: a second open edge while held keeps one deferral, not two runs", () => {
  const d = drive([["closed", false], ["open", true], ["connecting", true], ["open", true], ["open", false], ["open", false]]);
  assert.deepEqual(d.runs, [false, false, false, false, true, false]);
});

// ── rollbackStuck ──

test("rollbackStuck: nothing pending ⇒ null (no write)", () => {
  assert.equal(rollbackStuck([row("a"), row("b", { status: "failed" })]), null);
  assert.equal(rollbackStuck([row("u", { status: "pending", mode: "upload" })]), null, "an upload is not on the socket");
});

test("rollbackStuck: pending socket rows go back to queued with the attempt rolled back and NO backoff", () => {
  const list = [
    row("a", { status: "pending", attempts: 2, retryAt: 999, waitReason: "x" }),
    row("u", { status: "pending", mode: "upload", attempts: 1 }),
    row("b", { status: "pending" }),
    row("c", { status: "queued", attempts: 3, retryAt: 5 }),
  ];
  const before = JSON.stringify(list);
  const r = rollbackStuck(list);
  assert.equal(JSON.stringify(list), before, "pure: input untouched");
  assert.deepEqual(r.ids, ["a", "b"], "the timers to clear, in queue order; the upload's lane is its own");
  const by = Object.fromEntries(r.list.map((e) => [e.ackId, e]));
  assert.equal(by.a.status, "queued");
  assert.equal(by.a.attempts, 1, "the wasted attempt is given back");
  assert.equal(by.a.retryAt, undefined);
  assert.equal(by.a.waitReason, undefined);
  assert.equal(by.a.ackId, "a", "SAME ackId — the host de-dupes the re-send");
  assert.equal(by.b.attempts, 0, "no attempts recorded ⇒ 1 assumed, rolled back to 0");
  assert.equal(by.u.status, "pending", "the upload stays in flight");
  assert.equal(by.c, list[3], "a queued row is untouched (its backoff kept)");
});

test("rollbackStuck: attempts never go below zero", () => {
  assert.equal(rollbackStuck([row("a", { status: "pending", attempts: 0 })]).list[0].attempts, 0);
});

// ── requeueOnMount ──

test("requeueOnMount: every pending row (uploads too) is requeued with its attempts KEPT", () => {
  const list = [row("a", { status: "pending", attempts: 2, retryAt: 9, waitReason: "w" }), row("u", { status: "pending", mode: "upload" }), row("f", { status: "failed" })];
  const before = JSON.stringify(list);
  const r = requeueOnMount(list);
  assert.equal(JSON.stringify(list), before);
  assert.equal(r.orphaned, 0);
  const by = Object.fromEntries(r.list.map((e) => [e.ackId, e]));
  assert.equal(by.a.status, "queued");
  assert.equal(by.a.attempts, 2, "mount does not roll an attempt back — the previous tab's send may have landed");
  assert.equal(by.a.retryAt, undefined);
  assert.equal(by.a.waitReason, undefined);
  assert.equal(by.u.status, "queued");
  assert.equal(by.f.status, "failed");
});

test("requeueOnMount: a chain whose create is gone fails here, words kept, counted once", () => {
  const list = [row("p1", { sessionId: "create:/r", pendingCreate: true, createAck: "gone", mode: "input" })];
  const r = requeueOnMount(list);
  assert.equal(r.orphaned, 1);
  assert.equal(r.list.length, 1, "never deleted");
  assert.equal(r.list[0].status, "failed");
  assert.equal(r.list[0].reason, ORPHAN_REASON);
  assert.equal(r.list[0].text, "words p1");
});

// ── laneSweep ──

const sweep = (sessions, o = {}) => laneSweep(sessions, undefined, o.prevBudget ?? new Set(), o.watches ?? [], o.prevBusy ?? new Map(), o.now ?? 1000);

test("laneSweep: busy lanes are laneBusy's — a turn, a question, a limit; an idle session is free", () => {
  const w = sweep([
    sess("t", { turnActive: true }), sess("q", { awaitingInput: true }), sess("l", { limit: { blocked: true } }), sess("idle"),
  ]);
  assert.deepEqual([...w.busyLanes].sort(), ["l", "q", "t"]);
  assert.equal(w.finished, false, "nothing was busy before");
});

test("laneSweep: the busy → FREE edge says finished; staying busy or staying free does not", () => {
  const first = sweep([sess("a", { turnActive: true })]);
  assert.equal(first.finished, false);
  assert.equal(sweep([sess("a", { turnActive: true })], { prevBusy: first.busy }).finished, false, "still busy: no flush storm");
  const freed = sweep([sess("a")], { prevBusy: first.busy });
  assert.equal(freed.finished, true);
  assert.equal(sweep([sess("a")], { prevBusy: freed.busy }).finished, false, "free → free fires nothing");
});

test("laneSweep: the busy map forgets gone sessions and never mutates the map it was handed", () => {
  const prev = new Map([["gone", true], ["a", false]]);
  const w = sweep([sess("a")], { prevBusy: prev });
  assert.deepEqual([...w.busy.keys()], ["a"]);
  assert.deepEqual([...prev.entries()], [["gone", true], ["a", false]], "pure: the ref's old map is untouched");
  assert.equal(w.finished, false, "a busy session that is GONE is not a lane freeing");
});

test("laneSweep: a budget release (over → not over) is an edge; a new hold is not", () => {
  const over = { budget: { verdict: { state: "over" } } };
  const a = sweep([sess("a", over)]);
  assert.deepEqual([...a.budgetHeld], ["a"]);
  assert.equal(a.released, false);
  const b = sweep([sess("a")], { prevBudget: a.budgetHeld });
  assert.equal(b.released, true);
  assert.equal(b.budgetHeld.size, 0);
});

test("laneSweep: serial repos are busy for a busy session there, and for a startup watch in its grace", () => {
  const w = sweep([sess("a", { cwd: "/repo/x", turnActive: true }), sess("b", { cwd: "/repo/y" })],
    { watches: [{ group: "repo:/repo/z", sessionId: "new", at: 990 }], now: 1000 });
  assert.ok(w.serialBusy.has("repo:/repo/x"));
  assert.ok(!w.serialBusy.has("repo:/repo/y"));
  assert.ok(w.serialBusy.has("repo:/repo/z"), "a just-created session holds its repo before its first turn");
  assert.equal(w.watches.length, 1);
  const ran = sweep([sess("new", { cwd: "/repo/z", turnStartedAt: 995 })], { watches: w.watches, now: 1000 });
  assert.equal(ran.watches.length, 0, "once it has run a turn the live list owns the rule");
});

// ── holdWallOf ──

test("holdWallOf: a busy TURN is not a wall (send now beats the park); a missing session is not either", () => {
  assert.equal(holdWallOf([sess("a", { turnActive: true })], undefined, "a"), null);
  assert.equal(holdWallOf([sess("a")], undefined, "a"), null);
  assert.equal(holdWallOf([], undefined, "a"), null);
});

test("holdWallOf: the walls are named — limit, signed out, a dialog, a question", () => {
  assert.match(holdWallOf([sess("a", { limit: { blocked: true } })], undefined, "a"), /usage limit/);
  assert.match(holdWallOf([sess("a", { signedOut: true })], undefined, "a"), /signed out/);
  assert.match(holdWallOf([sess("a", { awaitingInput: true })], undefined, "a"), /^a dialog is open/);
  assert.match(holdWallOf([sess("a", { prompt: { kind: "choice" } })], undefined, "a"), /^a question is on screen/);
  // A claude trust box is answered by delivery itself (no backend list ⇒ auto-accepted).
  assert.equal(holdWallOf([sess("a", { prompt: { kind: "trust" } })], undefined, "a"), null);
});
