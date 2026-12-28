/** The one line a page of one extension may type into a terminal (`typeOnce.ts`): one frame, once, with the desktop's answer. */
import "../../../../scripts/lib-tsload.mjs";
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const { typerOn, TYPED_WAIT_MS } = await import("./typeOnce.ts");
const { coreAlone, mayWrite } = await import("./coreAlone.ts");

function rig({ status = "open", takes = true } = {}) {
  const sent = [], ears = new Set();
  const conn = { status, trySend: (f) => { if (!takes) return false; sent.push(f); return true; }, send: () => { throw new Error("send() keeps a frame for later"); }, on: (f) => { ears.add(f); return () => ears.delete(f); } };
  return { conn, sent, ears, type: typerOn(conn), say: (m) => { for (const f of [...ears]) f(m); } };
}

test("one frame goes out, as the masked field sends it, and the desktop's answer to that very frame decides", async () => {
  for (const [ok, want] of [[true, "typed"], [false, "not"]]) {
    const r = rig(), p = r.type("s1", "Made-up1");
    assert.equal(r.sent.length, 1);
    const { ackId, ...rest } = r.sent[0];
    assert.deepEqual(rest, { t: "session.input", id: "s1", data: "Made-up1\r" }, "no submit: that is a prompt's way");
    r.say({ t: "input.ack", id: "s1", ackId: "another", ok: !ok });
    r.say({ t: "input.ack", id: "s1", ackId, ok });
    assert.equal(await p, want);
    assert.equal(r.ears.size, 0);
  }
});

test("no answer is 'unsure', and nothing is written a second time", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const r = rig(), p = r.type("s1", "Made-up1");
    mock.timers.tick(TYPED_WAIT_MS * 3);
    assert.equal(await p, "unsure");
    assert.equal(r.sent.length, 1);
  } finally { mock.timers.reset(); }
});

test("with no link, no session or nothing to type, nothing is written and nothing waits", async () => {
  for (const [o, a] of [[{ status: "closed" }, ["s1", "x"]], [{ takes: false }, ["s1", "x"]], [{}, ["", "x"]], [{}, ["s1", ""]]]) {
    const r = rig(o);
    assert.equal(await r.type(...a), "not");
    assert.deepEqual([r.sent, r.ears.size], [[], 0]);
  }
});

test("the leave is for one object, once: the same words in another frame, or the frame again, stay out", () => {
  const f = { t: "session.input", id: "s1", data: "x\r" }, once = new WeakSet([f]);
  assert.equal(mayWrite({ ...f }, once), false);
  assert.equal(mayWrite(f), false);
  assert.equal(mayWrite(f, once), true);
  assert.equal(mayWrite(f, once), false);
});

test("the extension's own way out does not carry it", () => {
  const r = rig(), said = [];
  const core = coreAlone({ conn: r.conn, sheet: "x", world: () => ({ sessions: [], repos: [], reposAt: 0 }), refreshRepos() {}, toast: (t) => said.push(t), confirm: async () => true });
  void r.type("s1", "Made-up1");
  assert.equal(core.conn.trySend(r.sent[0]), false, "not even the frame that went out");
  assert.equal(r.sent.length, 1);
});
