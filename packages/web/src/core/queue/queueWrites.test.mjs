/**
 * The queue writers' pure half (`core/queue/queueWrites.ts`): the cap that fails rather than
 * deletes, a give-up that keeps the words, the launches a dead upload cancels, the creates a held
 * launch keeps alive, and what a settled delivery does to its row.
 *
 *     node --test packages/web/src/core/queue/queueWrites.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  QUEUE_FULL_REASON, capQueue, failRow, heldLaunchIds, landedToast, launchesAwaiting, liveRow, settleDelivery,
} from "./queueWrites.ts";

const row = (ackId, o = {}) => ({ ackId, sessionId: "s1", cwd: "/r", text: `words ${ackId}`, ts: 1, status: "queued", ...o });
const ids = (list) => list.map((e) => e.ackId);
const frozen = (list) => { const s = JSON.stringify(list); return () => assert.equal(JSON.stringify(list), s, "pure: input untouched"); };

// ── capQueue ──

test("capQueue: under the cap nothing is failed, nothing dropped, order kept", () => {
  const list = [row("a"), row("b")];
  const same = frozen(list);
  const r = capQueue(list, 2, 4, 50);
  same();
  assert.deepEqual(ids(r.list), ["a", "b"]);
  assert.equal(r.stopped, 0);
  assert.equal(r.dropped, 0);
  assert.ok(r.list.every((e) => e.status === "queued"));
});

test("capQueue: past the cap the OLDEST live rows are failed, never removed — words kept", () => {
  const list = [row("a"), row("b"), row("c"), row("d")];
  const same = frozen(list);
  const r = capQueue(list, 2, 10, 77);
  same();
  assert.deepEqual(ids(r.list), ["a", "b", "c", "d"], "nothing leaves the array");
  assert.equal(r.stopped, 2);
  assert.equal(r.dropped, 0);
  for (const k of ["a", "b"]) {
    const e = r.list.find((x) => x.ackId === k);
    assert.equal(e.status, "failed");
    assert.equal(e.reason, QUEUE_FULL_REASON);
    assert.equal(e.failedAt, 77);
    assert.equal(e.text, `words ${k}`);
  }
  assert.ok(r.list.filter((e) => ["c", "d"].includes(e.ackId)).every((e) => e.status === "queued"), "the newest stay live");
});

test("capQueue: an already-failed row is not a victim and is not counted again", () => {
  const list = [row("x", { status: "failed", reason: "old", failedAt: 1 }), row("a"), row("b")];
  const r = capQueue(list, 2, 10, 9);
  assert.equal(r.stopped, 1, "the overflow of one picks the oldest LIVE row");
  assert.equal(r.list.find((e) => e.ackId === "x").reason, "old", "an old failure keeps its own reason");
  assert.equal(r.list.find((e) => e.ackId === "a").status, "failed");
  assert.equal(r.list.find((e) => e.ackId === "b").status, "queued");
});

test("capQueue: over the cap with only failed rows fails nothing", () => {
  const list = [row("x", { status: "failed" }), row("y", { status: "failed" }), row("z", { status: "failed" })];
  const r = capQueue(list, 2, 10, 9);
  assert.equal(r.stopped, 0);
  assert.equal(r.dropped, 0);
  assert.equal(r.list.length, 3);
});

test("capQueue: past the HARD max only failed rows go, oldest first — live words never", () => {
  const list = [row("f1", { status: "failed" }), row("q1"), row("f2", { status: "failed" }), row("q2"), row("q3")];
  const r = capQueue(list, 10, 3, 9);
  assert.equal(r.stopped, 0);
  assert.equal(r.dropped, 2);
  assert.deepEqual(ids(r.list), ["q1", "q2", "q3"]);
});

test("capQueue: the hard max drops the rows the cap just failed when they are the oldest failed ones", () => {
  // cap 2 fails a and b; the hard max of 3 then drops the oldest failed: a.
  const list = [row("a"), row("b"), row("c"), row("d")];
  const r = capQueue(list, 2, 3, 9);
  assert.equal(r.stopped, 2);
  assert.equal(r.dropped, 1);
  assert.deepEqual(ids(r.list), ["b", "c", "d"]);
  assert.equal(r.list[0].status, "failed");
});

test("capQueue: past the hard max with nothing failed deletes nothing", () => {
  const list = [row("a"), row("b"), row("c")];
  const r = capQueue(list, 10, 2, 9);
  assert.equal(r.dropped, 0);
  assert.deepEqual(ids(r.list), ["a", "b", "c"]);
});

// ── liveRow / failRow ──

test("liveRow: a failed row is never failed twice", () => {
  const list = [row("a", { status: "failed" }), row("b", { status: "pending" })];
  assert.equal(liveRow(list, "a"), undefined);
  assert.equal(liveRow(list, "b").ackId, "b");
  assert.equal(liveRow(list, "nope"), undefined);
});

test("failRow: the named row is failed with the host's verdict, the rest untouched", () => {
  const list = [row("a"), row("b", { status: "pending", attempts: 2 })];
  const same = frozen(list);
  const out = failRow(list, "b", "the desktop said no", "unconfirmed", 123);
  same();
  assert.deepEqual(out[0], list[0]);
  assert.equal(out[0], list[0], "untouched rows keep their identity");
  assert.deepEqual(out[1], { ...list[1], status: "failed", reason: "the desktop said no", failState: "unconfirmed", failedAt: 123 });
});

test("failRow: no verdict ⇒ failState `other`; words and ackId kept", () => {
  const out = failRow([row("a")], "a", "gave up", undefined, 5);
  assert.equal(out[0].failState, "other");
  assert.equal(out[0].ackId, "a");
  assert.equal(out[0].text, "words a");
});

// ── launchesAwaiting / heldLaunchIds ──

const launch = (id, state, needs = []) => ({ id, cwd: "/r", prompt: "", needs, createdAt: 1, state });

test("launchesAwaiting: only WAITING launches that need the path are cancelled", () => {
  const ls = [launch("w1", "waiting", ["inbox/a.png"]), launch("w2", "waiting", ["inbox/b.png"]),
    launch("o1", "opened", ["inbox/a.png"]), launch("f1", "failed", ["inbox/a.png"]), launch("w3", "waiting", ["x", "inbox/a.png"])];
  assert.deepEqual(launchesAwaiting(ls, "inbox/a.png"), ["w1", "w3"]);
  assert.deepEqual(launchesAwaiting(ls, "inbox/none.png"), []);
});

test("heldLaunchIds: held launches count, failed/canceled ones do not; a noTtl chain names its create", () => {
  const ls = [launch("L1", "waiting"), launch("L2", "opened"), launch("L3", "failed"), launch("L4", "canceled")];
  const incoming = [
    row("p1", { pendingCreate: true, noTtl: true, createAck: "C1" }),
    row("p2", { pendingCreate: true, createAck: "C2" }),             // not parked by holdForLaunch
    row("p3", { pendingCreate: true, noTtl: true }),                 // no create named
    row("p4", { noTtl: true, createAck: "C4" }),                     // not a chain
  ];
  assert.deepEqual([...heldLaunchIds(ls, incoming)].sort(), ["C1", "L1", "L2"]);
  assert.equal(heldLaunchIds([], []).size, 0);
});

// ── settleDelivery ──

const q = (o) => ({ id: "d1", sessionId: "s1", sessionTitle: "t", cwd: "/r", repoName: "r", ...o });

test("settleDelivery: no ackId, an open verdict or no FAILED row is a no-op", () => {
  const list = [row("a", { status: "failed" }), row("b", { status: "pending" })];
  assert.deepEqual(settleDelivery(list, q({ verdict: "landed" })), { kind: "none" });
  assert.deepEqual(settleDelivery(list, q({ ackId: "a", verdict: "open" })), { kind: "none" });
  assert.deepEqual(settleDelivery(list, q({ ackId: "b", verdict: "landed" })), { kind: "none" }, "a live row is never touched");
  assert.deepEqual(settleDelivery(list, q({ ackId: "zz", verdict: "absent" })), { kind: "none" });
});

test("settleDelivery: `landed` drops exactly that row (it ran) and names it", () => {
  const list = [row("a", { status: "failed" }), row("b")];
  const same = frozen(list);
  const o = settleDelivery(list, q({ ackId: "a", verdict: "landed" }));
  same();
  assert.equal(o.kind, "landed");
  assert.equal(o.entry.ackId, "a");
  assert.deepEqual(ids(o.list), ["b"]);
});

test("settleDelivery: every other verdict restates the row, marks it hostSettled, keeps it and never re-queues", () => {
  const list = [row("a", { status: "failed", reason: "old" })];
  const cases = [
    [{ verdict: "composer", reason: "ignored" }, "still in that session's composer — open it and press Return"],
    [{ verdict: "absent" }, "checked — it never landed"],
    [{ verdict: "absent", reason: "the host's own sentence" }, "the host's own sentence"],
    [{ verdict: "unknown" }, "still unreadable — the desktop could not tell"],
    [{ verdict: "unknown", reason: "host says" }, "host says"],
  ];
  for (const [v, reason] of cases) {
    const o = settleDelivery(list, q({ ackId: "a", ...v }));
    assert.equal(o.kind, "restate", v.verdict);
    assert.equal(o.list.length, 1);
    assert.equal(o.list[0].status, "failed", "never re-sent from here");
    assert.equal(o.list[0].reason, reason);
    assert.equal(o.list[0].hostSettled, true);
  }
});

test("landedToast: 40 characters and an ellipsis only when cut", () => {
  assert.equal(landedToast("short"), "“short” did run after all — taken out of Not sent yet");
  const long = "x".repeat(41);
  assert.equal(landedToast(long), `“${"x".repeat(40)}…” did run after all — taken out of Not sent yet`);
  assert.equal(landedToast("y".repeat(40)), `“${"y".repeat(40)}” did run after all — taken out of Not sent yet`);
});
