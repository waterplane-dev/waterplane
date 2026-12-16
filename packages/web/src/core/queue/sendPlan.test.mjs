/**
 * The flusher's pure decisions (`core/queue/sendPlan.ts`).
 *
 *     node --test packages/web/src/core/queue/sendPlan.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { roundDelay } from "@waterplane/shared";
import { ackTimeoutRows, armAllQueued, armLaneRows, armLaneToast, flushIdleSentence, nextRoundRows, nextRoundToast } from "./sendPlan.ts";

const NOW = 1_800_000_000_000;
const row = (ackId, o = {}) => ({ ackId, sessionId: "s1", cwd: "/r", text: ackId, ts: 1, status: "queued", mode: "input", ...o });

test("armAllQueued: every queued row armed and its park cleared; other rows are the same object", () => {
  const pend = row("p", { status: "pending" });
  const fail = row("f", { status: "failed" });
  const q = row("q", { armed: false, retryAt: NOW + 5000, waitReason: "x" });
  const out = armAllQueued([pend, q, fail], () => null);
  assert.equal(out[0], pend);
  assert.equal(out[2], fail);
  assert.equal(out[1].armed, true);
  assert.equal(out[1].retryAt, undefined);
  assert.equal(out[1].waitReason, undefined);
});

test("armAllQueued: holdUntilIdle survives only behind a wall or on a pendingCreate", () => {
  const walls = new Set(["walled"]);
  const wall = (id) => (walls.has(id) ? "a question box" : null);
  const out = armAllQueued([
    row("a", { holdUntilIdle: true }),
    row("b", { holdUntilIdle: true, sessionId: "walled" }),
    row("c", { holdUntilIdle: true, pendingCreate: "k" }),
    row("d", { sessionId: "walled" }),
  ], wall);
  assert.deepEqual(out.map((x) => x.holdUntilIdle), [undefined, true, true, undefined]);
});

test("nextRoundRows: a fresh ladder (attempts 0), round +1, tries kept, the wait from roundDelay", () => {
  const out = nextRoundRows([row("a", { status: "pending", attempts: 8, tries: 8 }), row("b")], "a", NOW);
  assert.equal(out[0].status, "queued");
  assert.equal(out[0].attempts, 0);
  assert.equal(out[0].round, 1);
  assert.equal(out[0].tries, 8, "tries never resets");
  assert.equal(out[0].retryAt, NOW + roundDelay(1));
  assert.equal(out[0].waitReason, "the desktop hasn't answered yet");
  const again = nextRoundRows(out, "a", NOW);
  assert.equal(again[0].round, 2);
  assert.equal(again[0].retryAt, NOW + roundDelay(2));
});

test("R-queue-029: a spent ladder keeps the desktop's own reason, and says 'hasn't answered' only when it did not", () => {
  const why = "the desk's input box already holds text";
  const [kept] = nextRoundRows([row("a", { status: "pending", waitReason: why })], "a", NOW);
  assert.equal(kept.waitReason, why);
  assert.match(nextRoundToast(kept), /^still sending — the desk's input box already holds text\. Retrying in \d+ min; your text is safe\.$/);

  const sent = [row("a", { status: "pending", attempts: 3, waitReason: why }), row("b")];
  const [silent, other] = ackTimeoutRows(sent, "a", false);
  assert.equal(silent.status, "queued");
  assert.equal(silent.waitReason, undefined, "this attempt went unanswered");
  assert.equal(other, sent[1]);
  assert.equal(nextRoundRows([silent], "a", NOW)[0].waitReason, "the desktop hasn't answered yet");
  const [offline] = ackTimeoutRows(sent, "a", true);
  assert.equal(offline.waitReason, why, "a dead socket proves nothing new");
  assert.equal(offline.attempts, 2);
});

test("nextRoundRows: a failed row is never revived; other rows are the same object", () => {
  const f = row("a", { status: "failed" });
  const b = row("b");
  const out = nextRoundRows([f, b], "a", NOW);
  assert.equal(out[0], f);
  assert.equal(out[1], b);
});

test("nextRoundToast: said on the FIRST round only", () => {
  assert.match(nextRoundToast(row("a", { round: 1 })), /^still sending — the desktop hasn't confirmed yet\. Retrying in \d+ min; your text is safe\.$/);
  assert.equal(nextRoundToast(row("a", { round: 2 })), null);
  assert.equal(nextRoundToast(row("a")), null);
  assert.equal(nextRoundToast(undefined), null);
});

test("armLaneRows: null when nothing in the lane is parked (no write, no toast)", () => {
  assert.equal(armLaneRows([row("a", { armed: true }), row("b", { sessionId: "s2", armed: false })], "s1"), null);
  assert.equal(armLaneRows([row("a", { status: "pending", armed: false })], "s1"), null);
});

test("armLaneRows: arms every queued row in THAT lane only, counts the parked ones", () => {
  const other = row("o", { sessionId: "s2", armed: false });
  const pend = row("p", { status: "pending", armed: false });
  const got = armLaneRows([row("a", { armed: false }), row("b", { armed: true }), other, pend, row("c")], "s1");
  assert.equal(got.parked, 2);
  assert.deepEqual(got.rows.map((x) => x.armed), [true, true, false, false, true]);
  assert.equal(got.rows[2], other);
  assert.equal(got.rows[3], pend);
});

test("armLaneToast: singular and plural", () => {
  assert.equal(armLaneToast(1), "sending 1 earlier queued message first");
  assert.equal(armLaneToast(3), "sending 3 earlier queued messages first");
});

test("flushIdleSentence: silent when something went out, or nothing is queued", () => {
  const blocked = [{ ackId: "a", sessionId: "s1", reason: "gate" }];
  assert.equal(flushIdleSentence(1, blocked, [row("a")], [], undefined), null);
  assert.equal(flushIdleSentence(0, blocked, [row("a", { status: "pending" })], [], undefined), null);
  assert.equal(flushIdleSentence(0, [], [row("a")], [], undefined), null);
});

test("flushIdleSentence: a stuck queue gets a sentence; a serial hold names its group", () => {
  const gate = flushIdleSentence(0, [{ ackId: "a", sessionId: "s1", reason: "gate" }], [row("a")], [], undefined);
  assert.equal(typeof gate, "string");
  assert.ok(gate.length > 0);
  const serial = flushIdleSentence(0, [{ ackId: "a", sessionId: "create:/r", reason: "serial" }], [row("a", { serial: "/r" })], [], undefined);
  assert.equal(typeof serial, "string");
  assert.ok(serial.length > 0);
});
