/** What a queued row IS (`outboxEntry.ts`). node --test packages/web/src/core/queue/outboxEntry.test.mjs */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";
const { isCreateOp, isEditableEntry, isSerializable } = await import("./outboxEntry.ts");
const outbox = await import("../../outbox.ts");

const row = (over = {}) => ({ ackId: "a1", sessionId: "s1", cwd: "/r", text: "hi", ts: 1, status: "queued", ...over });

test("outbox.ts still exports the very same predicates", () => {
  assert.equal(outbox.isEditableEntry, isEditableEntry);
  assert.equal(outbox.isCreateOp, isCreateOp);
  assert.equal(outbox.isSerializable, isSerializable);
});

test("only a QUEUED row may be rewritten", () => {
  assert.equal(isEditableEntry(row()), true);
  assert.equal(isEditableEntry(row({ status: "pending" })), false);
  assert.equal(isEditableEntry(row({ status: "failed" })), false);
});

test("a row the background link already wrote is locked: the desktop holds the OLD words", () => {
  assert.equal(isEditableEntry(row({ relayedAt: 5 })), false);
});

test("an upload and an answer are never prose to rewrite", () => {
  assert.equal(isEditableEntry(row({ mode: "upload" })), false);
  assert.equal(isEditableEntry(row({ answer: { fingerprint: "f", question: "q", label: "2" } })), false);
});

test("an op is editable only where its text IS the payload: fan-out run/follow-up, session.create", () => {
  for (const t of ["fanout.run", "fanout.followup", "session.create"]) assert.equal(isEditableEntry(row({ mode: "op", op: { t } })), true, t);
  assert.equal(isEditableEntry(row({ mode: "op", op: { t: "build.run" } })), false);
  assert.equal(isEditableEntry(row({ mode: "op" })), false, "an op with no payload");
  assert.equal(isEditableEntry(row({ mode: "backlog" })), true);
});

test("isCreateOp names the session.create op and nothing else", () => {
  assert.equal(isCreateOp(row({ mode: "op", op: { t: "session.create" } })), true);
  assert.equal(isCreateOp(row({ op: { t: "session.create" } })), false, "mode input");
  assert.equal(isCreateOp(row({ mode: "op", op: { t: "fanout.run" } })), false);
});

test("only a create CARRYING A PROMPT in a known repo is serialized; a bare open never waits", () => {
  const create = (op, cwd = "/r") => row({ mode: "op", op: { t: "session.create", ...op }, cwd });
  assert.equal(isSerializable(create({ prompt: "do it" })), true);
  assert.equal(isSerializable(create({})), false, "a bare open");
  assert.equal(isSerializable(create({ prompt: "" })), false);
  assert.equal(isSerializable(create({ prompt: "do it" }, "")), false, "no repo");
  assert.equal(isSerializable(row({ mode: "op", op: { t: "fanout.run", prompt: "x" } })), false);
});
