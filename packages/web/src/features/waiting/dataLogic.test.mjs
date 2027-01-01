/**
 * The one reading: worked out once per change, and what the phone keeps for a start without its desktop.
 *
 *     node --test packages/web/src/features/waiting/dataLogic.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { deps, work, NOW, GARDEN } from "../../waiting/waitingHarness.mjs";
import { TICK_MS, intentsNow, intentsToKeep, sharedList, wordsFor } from "./dataLogic.ts";

const same = { outbox: [], blocked: new Map(), intents: [work(), work({ manual: true })], sessions: [], backlog: [], repos: [], dismissed: new Map(), confirmedDone: new Map(), pace: null, peerJobs: [], cwdVisible: () => true };
const reading = (over = {}) => ({ now: NOW, online: true, gone: [], auto: true, budgetUntil: null, deps, ...same, ...over });

test("read twice, worked out once; a change of anything makes a new list", () => {
  const read = sharedList();
  const first = read(reading());
  assert.equal(first.items.length, 2);
  assert.equal(read(reading({ now: NOW + 1, gone: [] })), first, "a second reader, or the next heartbeat, costs nothing");
  for (const over of [{ now: NOW + TICK_MS }, { online: false }, { auto: false }, { intents: [...same.intents] }, { gone: ["s1"] }, { dismissed: new Map() }, { cwdVisible: () => true }])
    assert.notEqual(read(reading(over)), first, Object.keys(over)[0]);
});

test("a repo the person hides is counted, not shown", () => {
  const list = sharedList()(reading({ cwdVisible: (cwd) => cwd !== GARDEN }));
  assert.deepEqual([list.items.length, list.hidden], [0, 2]);
});

test("kept for a start without the desktop: all that is open and the newest that is over", () => {
  const over = Array.from({ length: 80 }, (_, i) => work({ id: `f${i}`, state: "done", settledAt: NOW - i }));
  const kept = intentsToKeep([...over, work({ id: "open" })]);
  assert.equal(kept.length, 61);
  assert.ok(kept.some((i) => i.id === "open") && kept.some((i) => i.id === "f0") && !kept.some((i) => i.id === "f79"));
});

test("what was kept is shown only until the desktop has spoken, also when it says there is nothing", () => {
  const kept = [work()], live = [work()];
  assert.equal(intentsNow([], kept, false), kept);
  assert.deepEqual(intentsNow([], kept, true), []);
  assert.equal(intentsNow(live, kept, false), live);
  assert.deepEqual(intentsNow([], null, false), []);
});

test("what goes into the session a queued open makes: the words it is opened with, then what was written for it, in order", () => {
  const e = (ackId, order, over = {}) => ({ id: ackId, order, row: { subject: { source: "queue", entry: { ackId, ...over } } } });
  const open = e("c1", 1, { op: { t: "session.create", prompt: "first" } }), bare = e("c2", 1, { op: { t: "session.create" } });
  const list = { unsent: [e("m2", 3, { createAck: "c1" }), open, bare], items: [e("m1", 2, { createAck: "c1" }), e("x", 0, { createAck: "other" })], hidden: 0 };
  assert.deepEqual(wordsFor(list, "c1").map((it) => it.id), ["c1", "m1", "m2"]);
  assert.deepEqual(wordsFor(list, "c2"), [], "an open without words shows none");
});
