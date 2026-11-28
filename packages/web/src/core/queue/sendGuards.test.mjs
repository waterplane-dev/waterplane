/**
 * The send path's two pre-queue questions (`core/queue/sendGuards.ts`).
 *
 *     node --test packages/web/src/core/queue/sendGuards.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { isLocalCommand } from "@waterplane/shared";
import { uploadRefusalText, viewHoldToast } from "./sendGuards.ts";

const PATH = ".claude/inbox/photo_1.png";
const failedUpload = { ackId: "u", sessionId: "s1", cwd: "/r", text: "file · photo_1.png", ts: 1, status: "failed", mode: "upload", upload: { repoId: "r", name: "photo_1.png", relPath: PATH, size: 1, type: "image/png" } };

test("uploadRefusalText: a failed upload still in the queue refuses the text, and the dead-reason reader is not asked", () => {
  let asked = 0;
  const said = uploadRefusalText([failedUpload], `look at ${PATH}`, () => { asked++; return { relPath: "x", reason: "y" }; });
  assert.equal(said, "photo_1.png — it never uploaded. Re-attach it before sending.");
  assert.equal(asked, 0);
});

test("uploadRefusalText: a path remembered dead (row gone) refuses with its own reason", () => {
  const said = uploadRefusalText([], `see ${PATH}`, (t) => (t.includes(PATH) ? { relPath: PATH, reason: "the host refused the file" } : null));
  assert.equal(said, "photo_1.png — the host refused the file. Re-attach it before sending.");
});

test("uploadRefusalText: a live or unnamed upload is no refusal", () => {
  const live = { ...failedUpload, status: "queued" };
  assert.equal(uploadRefusalText([live], `see ${PATH}`, () => null), null);
  assert.equal(uploadRefusalText([failedUpload], "no path here", () => null), null);
});

const sess = (o) => ({ id: "s1", cwd: "/r", running: true, ...o });

test("viewHoldToast: a view command at a BUSY session is held, with the command named", () => {
  assert.ok(isLocalCommand("/usage"), "precondition: /usage opens a view");
  assert.equal(viewHoldToast("/usage", [sess({ hooked: true, turnActive: true })], "s1"), "/usage opens a view — held until this turn ends");
  assert.equal(viewHoldToast("  /usage  ", [sess({ hooked: false, idle: false })], "s1"), "/usage opens a view — held until this turn ends");
});

test("viewHoldToast: an idle, unknown or not-running session takes it at once", () => {
  assert.equal(viewHoldToast("/usage", [sess({ hooked: true, turnActive: false })], "s1"), null);
  assert.equal(viewHoldToast("/usage", [sess({ hooked: false, idle: true })], "s1"), null);
  assert.equal(viewHoldToast("/usage", [sess({ hooked: false, running: false, idle: false })], "s1"), null);
  assert.equal(viewHoldToast("/usage", [sess({ hooked: true, turnActive: true })], "other"), null);
});

test("viewHoldToast: prose and /fast on|off are never held", () => {
  const busy = [sess({ hooked: true, turnActive: true })];
  assert.equal(viewHoldToast("fix the bug", busy, "s1"), null);
  assert.equal(viewHoldToast("/fast on", busy, "s1"), null);
  assert.equal(viewHoldToast("/fast off", busy, "s1"), null);
});
