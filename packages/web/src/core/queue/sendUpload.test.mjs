/**
 * A queued upload's pure settle (`core/queue/sendUpload.ts`).
 *
 *     node --test packages/web/src/core/queue/sendUpload.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { rewriteDraft, rewritePathRows, uploadReceipt } from "./sendUpload.ts";

test("uploadReceipt: a skipped file fails for good with the host's reason", () => {
  assert.deepEqual(uploadReceipt({ saved: [], skipped: [{ name: ".env", error: "refused: secrets" }] }), { fail: "refused: secrets" });
  assert.deepEqual(uploadReceipt({ saved: [], skipped: [] }), { fail: "the host refused the file" });
  assert.deepEqual(uploadReceipt({}), { fail: "the host refused the file" });
  assert.deepEqual(uploadReceipt({ saved: [{ relPath: "" }] }), { fail: "the host refused the file" });
});

test("uploadReceipt: the first saved entry and its path", () => {
  const saved = { relPath: ".claude/inbox/a-1.png", mtime: 42 };
  assert.deepEqual(uploadReceipt({ saved: [saved, { relPath: "b" }], skipped: [] }), { saved, relPath: ".claude/inbox/a-1.png" });
});

const FROM = ".claude/inbox/a.png";
const TO = ".claude/inbox/a-1.png";

test("rewritePathRows: a row that does not name the path is the same object", () => {
  const r = { ackId: "x", sessionId: "s", cwd: "/r", text: "nothing", ts: 1, status: "queued", mode: "input" };
  assert.equal(rewritePathRows([r], FROM, TO)[0], r);
});

test("rewritePathRows: every occurrence in an input's text; its label kept", () => {
  const r = { ackId: "x", sessionId: "s", cwd: "/r", text: `${FROM} and ${FROM}`, ts: 1, status: "queued", mode: "input", label: "L" };
  const [out] = rewritePathRows([r], FROM, TO);
  assert.equal(out.text, `${TO} and ${TO}`);
  assert.equal(out.label, "L");
});

test("rewritePathRows: an op's payload text and prompt follow too, and the op is copied", () => {
  const op = { t: "session.create", cwd: "/r", prompt: `see ${FROM}`, ackId: "x" };
  const r = { ackId: "x", sessionId: "create:/r", cwd: "/r", text: `see ${FROM}`, ts: 1, status: "queued", mode: "op", op };
  const [out] = rewritePathRows([r], FROM, TO);
  assert.equal(out.text, `see ${TO}`);
  assert.equal(out.op.prompt, `see ${TO}`);
  assert.equal(out.op.ackId, "x", "the baked-in ackId is untouched");
  assert.equal(op.prompt, `see ${FROM}`, "the stored op is not mutated");
});

test("rewritePathRows: a backlog row's label is re-derived from the new text (40 chars)", () => {
  const text = `please look at ${FROM} carefully and fix it`;
  const r = { ackId: "x", sessionId: "/r", cwd: "/r", text, ts: 1, status: "queued", mode: "backlog", label: "old" };
  const [out] = rewritePathRows([r], FROM, TO);
  assert.equal(out.label, out.text.slice(0, 40));
});

test("rewriteDraft: the same string back when it does not name the path", () => {
  assert.equal(rewriteDraft("hello", FROM, TO), "hello");
  assert.equal(rewriteDraft(`a ${FROM} b ${FROM}`, FROM, TO), `a ${TO} b ${TO}`);
});
