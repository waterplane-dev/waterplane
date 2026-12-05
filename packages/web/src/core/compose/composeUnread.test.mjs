import test from "node:test";
import assert from "node:assert/strict";
import { armAimOf, hiddenFlush, sendGate, unreadAnswer } from "./composeUnread.ts";

const base = { asked: false, hasActive: true, armed: false, pending: false, words: "hi" };

test("sendGate: an unread send already waiting asks to call it off, before anything else", () => {
  assert.equal(sendGate({ ...base, armed: true, pending: true }), "armed");
  assert.equal(sendGate({ ...base, armed: true, words: "" }), "armed");
});

test("sendGate: a recording still out asks whether to send it unread", () => {
  assert.equal(sendGate({ ...base, pending: true }), "ask");
  assert.equal(sendGate({ ...base, pending: true, words: "" }), "ask");
});

test("sendGate: once the dictation question is answered it is not asked again", () => {
  assert.equal(sendGate({ ...base, asked: true, armed: true, pending: true }), "go");
  assert.equal(sendGate({ ...base, asked: true, pending: true, words: "" }), "stop");
});

test("sendGate: nothing on screen or an empty box sends nothing; otherwise go", () => {
  assert.equal(sendGate({ ...base, hasActive: false, armed: true, pending: true }), "stop");
  assert.equal(sendGate({ ...base, words: "" }), "stop");
  assert.equal(sendGate(base), "go");
});

test("unreadAnswer: a tap outside is nothing; the three answers name their event", () => {
  assert.equal(unreadAnswer(null, false), null);
  assert.equal(unreadAnswer(undefined, true), null);
  assert.deepEqual(unreadAnswer({ ok: false, alt: true }, true), { kind: "typedOnly", event: "action:compose.dictation.typedonly" });
  assert.deepEqual(unreadAnswer({ ok: false }, false), { kind: "readFirst", event: "action:compose.dictation.readfirst" });
  assert.deepEqual(unreadAnswer({ ok: true }, false), { kind: "arm", event: "action:compose.dictation.unread" });
  assert.deepEqual(unreadAnswer({ ok: true }, true), { kind: "arm", event: "action:compose.dictation.unread.phone" });
});

test("armAimOf: the session on screen persists no aim; elsewhere names it; a refusing aim persists nothing", () => {
  assert.equal(armAimOf(undefined), undefined);
  assert.equal(armAimOf({ refuse: "gone" }), null);
  assert.deepEqual(armAimOf({ target: { kind: "session", sessionId: "s2", cwd: "/q" } }), { sid: "s2", cwd: "/q" });
  assert.deepEqual(armAimOf({ target: { kind: "repo", cwd: "/q" } }), { cwd: "/q" });
});

test("hiddenFlush: only the phone recogniser's waiting send, on its session, with words beyond the typed part", () => {
  const u = { sid: "s1", base: "look at", landed: null };
  const o = { engine: "browser", activeId: "s1", box: "look at the page " };
  assert.equal(hiddenFlush(u, o), "look at the page");
  assert.equal(hiddenFlush(null, o), null);
  assert.equal(hiddenFlush({ ...u, landed: true }, o), null);
  assert.equal(hiddenFlush({ ...u, armToken: "a" }, o), null, "a host recording carries the send itself");
  assert.equal(hiddenFlush(u, { ...o, engine: "host" }), null);
  assert.equal(hiddenFlush(u, { ...o, activeId: "s2" }), null, "left the session: the in-memory wait says so");
  assert.equal(hiddenFlush(u, { ...o, box: "look at " }), null, "nothing heard yet");
});

test("sendGate: one send waits at a time — a recording out here while one waits in another session is refused, nothing out goes", () => {
  assert.equal(sendGate({ ...base, elsewhere: true, pending: true }), "elsewhere");
  assert.equal(sendGate({ ...base, elsewhere: true }), "go");
  assert.equal(sendGate({ ...base, asked: true, elsewhere: true, pending: true }), "go");
});
