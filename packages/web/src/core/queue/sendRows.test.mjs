/**
 * The rows the send path writes (`core/queue/sendRows.ts`).
 *
 *     node --test packages/web/src/core/queue/sendRows.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { promptFingerprint, serialGroup } from "@waterplane/shared";
import { answerRow, backlogRow, inputRow, opRow, opSerial, uploadRow } from "./sendRows.ts";

const NOW = 1_800_000_000_000;

test("inputRow: online is armed, offline is not (the reconnect prompt asks about it)", () => {
  const base = { ackId: "a", sessionId: "s1", cwd: "/r", text: "hi", kind: "prompt", holdUntilIdle: false, readMode: false, now: NOW };
  const on = inputRow({ ...base, offline: false });
  assert.deepEqual(on, { ackId: "a", sessionId: "s1", cwd: "/r", text: "hi", ts: NOW, status: "queued", attempts: 0, kind: "prompt", mode: "input", offline: false, armed: true, holdUntilIdle: undefined, view: "term" });
  const off = inputRow({ ...base, offline: true });
  assert.equal(off.armed, false);
  assert.equal(off.offline, true);
});

test("inputRow: the hold is set only when asked for, and the view is the one composed over", () => {
  const r = inputRow({ ackId: "a", sessionId: "s1", cwd: "/r", text: "/usage", kind: "command", offline: false, holdUntilIdle: true, readMode: true, now: NOW });
  assert.equal(r.holdUntilIdle, true);
  assert.equal(r.view, "read");
  assert.equal(r.kind, "command");
});

test("opRow: the ackId is BAKED INTO the payload, so a retry re-sends identical bytes", () => {
  const op = { t: "session.create", cwd: "/r", prompt: "go" };
  const r = opRow({ op, ackId: "k1", laneKey: "create:/r", cwd: "/r", text: "open", serial: undefined, focus: true, offline: false, now: NOW });
  assert.deepEqual(r.op, { ...op, ackId: "k1" });
  assert.equal(op.ackId, undefined, "the caller's op is not mutated");
  assert.equal(r.sessionId, "create:/r");
  assert.equal(r.mode, "op");
  assert.equal(r.armed, true);
  assert.equal(r.focus, true);
});

test("opRow: only a tap made with the link up may steal the view", () => {
  const op = { t: "fanout.run" };
  const off = opRow({ op, ackId: "k", laneKey: "fanout", cwd: "", text: "", serial: undefined, focus: true, offline: true, now: NOW });
  assert.equal(off.focus, undefined);
  assert.equal(off.armed, false);
  const noFocus = opRow({ op, ackId: "k", laneKey: "fanout", cwd: "", text: "", serial: undefined, focus: undefined, offline: false, now: NOW });
  assert.equal(noFocus.focus, undefined);
});

test("opSerial: only an open carrying a first prompt, with a cwd, with the switch on", () => {
  const open = { t: "session.create", cwd: "/r", prompt: "go" };
  assert.equal(opSerial(open, "/r", true), serialGroup("/r"));
  assert.equal(opSerial(open, "/r", false), undefined);
  assert.equal(opSerial({ ...open, prompt: undefined }, "/r", true), undefined);
  assert.equal(opSerial({ ...open, prompt: "" }, "/r", true), undefined);
  assert.equal(opSerial(open, "", true), undefined);
  assert.equal(opSerial({ t: "build.run" }, "/r", true), undefined);
});

test("uploadRow: always armed, even offline, and a typeless blob gets octet-stream", () => {
  const r = uploadRow({ ackId: "u", lane: "s1", cwd: "/r", repoId: "rid", name: "p.png", relPath: ".claude/inbox/p.png", size: 9, type: "", now: NOW });
  assert.equal(r.armed, true);
  assert.equal(r.mode, "upload");
  assert.equal(r.text, "file · p.png");
  assert.equal(r.sessionId, "s1");
  assert.deepEqual(r.upload, { repoId: "rid", name: "p.png", relPath: ".claude/inbox/p.png", size: 9, type: "application/octet-stream" });
  assert.equal(uploadRow({ ackId: "u", lane: "s1", cwd: "/r", repoId: "rid", name: "p.png", relPath: "x", size: 9, type: "image/png", now: NOW }).upload.type, "image/png");
});

test("backlogRow: lane is the target session, else the repo", () => {
  assert.equal(backlogRow({ text: "t", repoDir: "/r" }, "b", false, NOW).sessionId, "/r");
  const r = backlogRow({ text: "t", repoDir: "/r", targetSessionId: "s9" }, "b", false, NOW);
  assert.equal(r.sessionId, "s9");
  assert.equal(r.targetSessionId, "s9");
  assert.equal(r.cwd, "/r");
  assert.equal(r.mode, "backlog");
});

test("backlogRow: a one-step chain is no chain; falsy flags are absent; closeWhenDone keeps an explicit false", () => {
  const r = backlogRow({ text: "t", repoDir: "/r", steps: ["t"], resume: false, flagWhenDone: false, pastBudget: false, hold: false }, "b", true, NOW);
  assert.equal(r.steps, undefined);
  assert.equal(r.resume, undefined);
  assert.equal(r.flagWhenDone, undefined);
  assert.equal(r.pastBudget, undefined);
  assert.equal(r.hold, undefined);
  assert.equal(r.closeWhenDone, undefined);
  assert.equal(r.armed, false);
  const c = backlogRow({ text: "a", repoDir: "/r", steps: ["a", "b"], closeWhenDone: false, flagWhenDone: true, resume: true }, "b", false, NOW);
  assert.deepEqual(c.steps, ["a", "b"]);
  assert.equal(c.closeWhenDone, false);
  assert.equal(c.flagWhenDone, true);
  assert.equal(c.resume, true);
  assert.equal(c.armed, true);
});

const PROMPT = { kind: "tool", question: "Run it?", options: [{ index: 1, label: "Yes" }, { index: 2, label: "No" }] };
const S = { id: "s1", cwd: "/r", prompt: PROMPT };

test("answerRow: armed even offline, carries the box's fingerprint", () => {
  const r = answerRow({ s: S, p: PROMPT, data: "2", label: "No", ackId: "q", offline: true, now: NOW });
  assert.equal(r.armed, true);
  assert.equal(r.offline, true);
  assert.equal(r.mode, "input");
  assert.equal(r.text, "2");
  assert.equal(r.sessionId, "s1");
  assert.deepEqual(r.answer, { fingerprint: promptFingerprint(PROMPT), question: "Run it?", label: "No" });
});

test("answerRow: choice 0 and an empty typed text are kept (one answer, one ackId); submitBox false is absent", () => {
  const r = answerRow({ s: S, p: PROMPT, data: "1", label: "Yes", submitBox: false, choice: 0, text: "", ackId: "q", offline: false, now: NOW });
  assert.equal(r.answer.choice, 0);
  assert.equal(r.answer.text, "");
  assert.equal("submitBox" in r.answer, false);
  const b = answerRow({ s: S, p: PROMPT, data: "1", label: "Yes", submitBox: true, ackId: "q", offline: false, now: NOW });
  assert.equal(b.answer.submitBox, true);
  assert.equal("choice" in b.answer, false);
  assert.equal("text" in b.answer, false);
});
