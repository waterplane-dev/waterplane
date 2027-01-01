/**
 * How a session was opened, as its row says it (`originwords.ts`): the default
 * says nothing, every other way names what it came from and who started it,
 * and a fact nobody recorded is never said.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ORIGIN_LATE_MS, createOrigin, entryFrame, sessionOriginOfIntent, sessionOriginWords } from "../dist/index.js";

const text = (o, ctx) => sessionOriginWords(o, ctx)?.text ?? null;

test("the default — a tap that opened then and there — and an unknown origin say nothing", () => {
  assert.equal(text(undefined), null);
  assert.equal(text({ kind: "hand" }), null);
  assert.equal(text({ kind: "hand", lateMs: ORIGIN_LATE_MS - 1 }), null);
});

test("each way in has its own phrase", () => {
  assert.equal(text({ kind: "hand", lateMs: 12 * 60_000 }), "tapped offline, opened 12m later");
  assert.equal(text({ kind: "hand", relaunched: true }), "relaunched by you");
  assert.equal(text({ kind: "hand", resumed: true }), "resumed an earlier conversation");
  assert.equal(text({ kind: "fork" }), "fork");
  assert.equal(text({ kind: "fork", fromSession: "s1" }, { titleOf: (id) => (id === "s1" ? "api tests" : undefined) }), "fork of api tests");
  assert.equal(text({ kind: "backlog" }), "backlog item · started by itself");
  assert.equal(text({ kind: "backlog", byHand: true }), "backlog item · started by you");
  assert.equal(text({ kind: "backlog", chained: true }), "backlog item · after another item");
  assert.equal(text({ kind: "schedule" }), "from the backlog");
  assert.equal(text({ kind: "schedule", byHand: true }), "from the backlog · started by you");
  assert.equal(text({ kind: "agent" }), "posted by an agent · started by itself");
  assert.equal(text({ kind: "agent", byHand: true }), "posted by an agent · started by you");
  assert.equal(text({ kind: "fanout" }), "fan-out");
  assert.equal(text({ kind: "fanout", lead: true }), "fan-out lead");
  assert.equal(text({ kind: "resurrect" }), "reopened after the usage limit");
});

test("an agent's row never claims the person asked the agent for it", () => {
  const w = sessionOriginWords({ kind: "agent", itemLabel: "nightly sweep" });
  assert.doesNotMatch(`${w.text} ${w.title}`, /you asked|on your request/);
});

test("a create's lateness is measured on the phone's clock alone", () => {
  assert.deepEqual(createOrigin({ askedAt: 1_000, sentAt: 1_000 + 5 * 60_000 }), { kind: "hand", lateMs: 5 * 60_000 });
  assert.deepEqual(createOrigin({ askedAt: 1_000, sentAt: 2_000 }), { kind: "hand" });
  // No `sentAt` (an older client, the background relay): unknown, so absent.
  assert.deepEqual(createOrigin({ askedAt: 1_000 }), { kind: "hand" });
  assert.deepEqual(createOrigin({ forkAtTurn: "t1", askedAt: 0, sentAt: 10 ** 9 }), { kind: "fork" });
  assert.deepEqual(createOrigin({ replaceSessionId: "x", resumeSessionId: "c" }), { kind: "hand", relaunched: true });
  assert.deepEqual(createOrigin({ resumeSessionId: "c" }), { kind: "hand", resumed: true });
  assert.deepEqual(createOrigin({}, "s9"), { kind: "hand", companionOf: "s9" });
});

test("an intent's session carries who started it and whether it was chained", () => {
  const base = { id: "i1", payload: { kind: "prompt", steps: ["x"] }, trigger: { kind: "now" } };
  assert.equal(sessionOriginOfIntent(base).byHand, undefined);
  assert.equal(sessionOriginOfIntent({ ...base, startedBy: "hand" }).byHand, true);
  assert.equal(sessionOriginOfIntent({ ...base, trigger: { kind: "after", intentId: "i0" } }).chained, true);
});

test("a queued create carries its tap time as askedAt, riding on top of the frozen op", () => {
  const op = { t: "session.create", cwd: "/r", ackId: "a1" };
  const f = entryFrame({ ackId: "a1", sessionId: "create:/r", cwd: "/r", text: "", mode: "op", op, ts: 42, firstTryAt: 50 });
  assert.equal(f.askedAt, 42);
  assert.equal(f.firstSentAt, 50);
  assert.equal(op.askedAt, undefined);
  const other = entryFrame({ ackId: "a2", sessionId: "x", cwd: "/r", text: "", mode: "op", op: { t: "fanout.run", ackId: "a2" }, ts: 42 });
  assert.equal(other.askedAt, undefined);
});
