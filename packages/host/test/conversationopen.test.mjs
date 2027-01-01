/**
 * A plain resume of a conversation that is already open is answered with the session that has it
 * (R-sessions-079). 2026-12-31: a stray `pkill` ended the tmux clients, an agent reopened the
 * cut-off conversations, then the owner did, and four of them ran twice on one log and one folder.
 *
 * Stubbed: no PTY, no tmux. `drive.conversationOpen` over a core proxy.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

const { conversationOpen } = await import("../dist/sessions/drive.js");

const CONV = "96571ec7-aced-463c-a061-0f7ee0d66a75";

function harness({ alive = [], attachFails = false } = {}) {
  const sessions = new Map();
  const calls = [];
  const base = {
    sessions,
    hasLiveTmux: (id) => alive.includes(id),
    loadLive: () => null,
    reattach: (m) => {
      if (attachFails) throw new Error("no such pane");
      calls.push(["reattach", m]);
      sessions.set(m.id, { info: { ...m, running: true } });
    },
    persistLive: (m) => calls.push(["persistLive", m.id]),
    dropClosed: (id) => calls.push(["dropClosed", id]),
  };
  const core = new Proxy(base, { get: (t, k) => (k in t ? t[k] : () => undefined) });
  const add = (id, running, info = {}) => {
    const s = { info: { id, cwd: "/repo", title: id, createdAt: 1, claudeSessionId: CONV, running, ...info }, launch: { model: "opus" }, origin: { kind: "hand" } };
    sessions.set(id, s);
    return s;
  };
  return { core, sessions, calls, add };
}

test("a running session with the conversation is the answer, whatever exited rows stand beside it", () => {
  const h = harness();
  h.add("old", false);
  h.add("now", true);
  assert.deepEqual(conversationOpen(h.core, CONV), { open: "now", ended: [] });
  assert.equal(h.sessions.size, 2, "asking changes nothing");
});

test("another backend's own conversation id counts the same", () => {
  const h = harness();
  h.add("oc", true, { claudeSessionId: undefined, backendSessionId: "ses_abc" });
  assert.equal(conversationOpen(h.core, "ses_abc").open, "oc");
});

test("a conversation nobody has open: nothing to go to, and its ended rows are named", () => {
  const h = harness();
  h.add("old", false);
  h.add("other", true, { claudeSessionId: "another" });
  h.add("fresh", true, { claudeSessionId: undefined });
  assert.deepEqual(conversationOpen(h.core, CONV), { open: null, ended: ["old"] });
});

test("an exited row whose pane is alive is attached again, with its launch, id and origin", () => {
  const h = harness({ alive: ["old"] });
  h.add("old", false);
  assert.deepEqual(conversationOpen(h.core, CONV), { open: "old", ended: [] });
  const meta = h.calls.find((c) => c[0] === "reattach")[1];
  assert.equal(meta.cwd, "/repo");
  assert.equal(meta.claudeSessionId, CONV);
  assert.deepEqual(meta.launch, { model: "opus" });
  assert.deepEqual(meta.origin, { kind: "hand" });
  assert.equal(h.sessions.get("old").info.running, true);
  assert.ok(h.calls.some((c) => c[0] === "persistLive" && c[1] === "old"), "a restart must find it again");
  assert.ok(h.calls.some((c) => c[0] === "dropClosed" && c[1] === "old"), "it is not closed any more");
});

test("when the attach fails the row is kept as it was", () => {
  const h = harness({ alive: ["old"], attachFails: true });
  const s = h.add("old", false);
  assert.deepEqual(conversationOpen(h.core, CONV), { open: null, ended: ["old"] });
  assert.equal(h.sessions.get("old"), s);
});
