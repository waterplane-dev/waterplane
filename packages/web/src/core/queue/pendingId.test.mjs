/** The `pending:` id module: made, recognised and parsed in one place. node --test packages/web/src/core/queue/pendingId.test.mjs */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { isLaterId, isPendingId, laterId, leftPending, makePendingId, parseLaterId, parsePendingId } from "./pendingId.ts";
import { pendingLaneId } from "./logic.ts";
const { makeHarness, row } = await import("./flushHarness.mjs");

test("a create's id round-trips", () => {
  const id = makePendingId("ack1");
  assert.equal(id, "pending:ack1");
  assert.equal(pendingLaneId("ack1"), id);
  assert.ok(isPendingId(id));
  assert.equal(parsePendingId(id), "ack1");
  assert.equal(parseLaterId(id), null);
});

test("`+ later` is a pending id but has no create behind it", () => {
  const id = laterId("/r/x");
  assert.equal(id, "pending:later:/r/x");
  assert.ok(isPendingId(id) && isLaterId(id));
  assert.equal(parsePendingId(id), null);
  assert.equal(parseLaterId(id), "/r/x");
});

test("a real session id or nothing is neither", () => {
  for (const id of ["s1", "", null, undefined, "pending", "xpending:a"]) {
    assert.ok(!isPendingId(id));
    assert.equal(parsePendingId(id), null);
  }
  assert.equal(parsePendingId("pending:"), null);
});

test("a session that opens takes the screen only from somebody still waiting on it", async () => {
  assert.equal(leftPending(true, makePendingId("c1"), "c1"), false, "still on its screen");
  assert.equal(leftPending(true, null, "c1"), true, "went Home");
  assert.equal(leftPending(true, "s9", "c1"), true, "went to another session");
  assert.equal(leftPending(false, null, "c1"), false, "never stood on it here (a reload): as before");

  // Through the real op.ack: the same create, confirmed while the person stands in three places.
  for (const [active, entered, want] of [[makePendingId("c1"), true, ["s1"]], [null, true, []], ["s9", true, []], [null, false, ["s1"]]]) {
    const create = row("c1", { mode: "op", op: { t: "session.create", cwd: "/r/x" }, focus: true, sessionId: "create:/r/x", cwd: "/r/x", status: "pending" });
    const h = await makeHarness({ rows: [create] });
    try {
      const focused = [];
      h.c.activeIdRef.current = active;
      if (entered) h.c.pendingKept.current.set("c1", { cwd: "/r/x", title: "x", ts: 1 });
      h.c.focusSession = (id) => focused.push(id);
      h.c.adoptPendingSession = () => { h.c.activeIdRef.current = "s1"; }; // the adoption moves them first
      h.c.onOpAck({ t: "op.ack", ackId: "c1", ok: true, sessionId: "s1" });
      assert.deepEqual(focused, want, `standing on ${active}, entered ${entered}`);
      assert.equal(h.entry("c1"), undefined, "the row is retired either way");
    } finally { h.restore(); }
  }
});
