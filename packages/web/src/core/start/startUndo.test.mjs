// What the start page's one line says after a start (`startUndo.ts` `receiptWords`); the rest of the undo is in startPlan.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { receiptWords, undoSteps, undoWord } from "./startUndo.ts";
import { markAttempt, requeue } from "../queue/logic.ts";
import { rollbackStuck } from "../queue/queueEdges.ts";

test("R-tabs-024 a start that had to wait says so only while its row is in the queue", () => {
  const r = { text: "Waits to be sent, then starts in a.", sentText: "Started in a.", sent: { rows: [{ ackId: "x", kind: "other" }] } };
  assert.equal(receiptWords(r, [{ ackId: "x" }]), r.text);
  assert.equal(receiptWords(r, []), r.sentText);
  assert.equal(receiptWords({ text: "Started in a.", sent: r.sent }, []), "Started in a.");
  assert.equal(receiptWords({ ...r, sent: { rows: [] } }, []), r.text, "nothing known about its rows: nothing claimed");
});

test("R-tabs-024 a row that was sent once and came back to the queue is not taken back: the desktop may have run it", () => {
  const rows = [{ ackId: "x", kind: "other" }], row = { ackId: "x", status: "queued", mode: "input", ts: 1, attempts: 0 };
  const steps = (e) => undoSteps(rows, [e], new Map(), []);
  assert.deepEqual(steps(row), [{ from: "queue", ackId: "x" }], "never sent");
  const sent = markAttempt(row, 5);
  assert.equal(steps(sent), null, "on the wire");
  assert.equal(steps(rollbackStuck([sent]).list[0]), null, "the socket closed before the receipt");
  assert.equal(steps(requeue(sent, true, 9)), null, "the receipt did not come in time");
});

test("R-tabs-024 an Undo the desktop holds is settled by what its rows say, never by the frame having gone out", () => {
  const word = (...rows) => undoWord(rows.map((_, i) => `r${i}`), rows.flatMap((r, i) => (r ? [{ id: `r${i}`, ...r }] : [])));
  assert.equal(word({ state: "queued" }), null, "asked, not answered");
  assert.equal(word({ state: "blocked" }), null);
  assert.equal(word(null), null, "a row never heard about");
  assert.equal(word({ state: "canceled" }), "back");
  for (const state of ["starting", "running", "done"]) assert.equal(word({ state }), "started");
  assert.equal(word({ state: "canceled", startedAt: 5 }), "started", "a run somebody stopped: its words went out");
  assert.equal(word({ state: "failed" }), "ended");
  assert.equal(word({ state: "canceled" }, { state: "queued" }), null, "half an answer is none");
  assert.equal(word({ state: "canceled" }, { state: "running" }), "part");
  assert.equal(undoWord(["r0"], [{ id: "r0", state: "canceled" }], 1), "part", "one more is still in this phone's queue");
});
