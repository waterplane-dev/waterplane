/**
 * The stranded-pending-draft rescue loop (`outboxStranded.ts`): a draft is cleared only once its words
 * landed somewhere, and a refusal leaves it where it is. node --test packages/web/src/core/queue/outboxStranded.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";
const { rescueStranded } = await import("./outboxStranded.ts");
const { RESCUE_WHY } = await import("@waterplane/shared");

/** Effects that record every call, in order. */
function effects({ live = [], cwd = {}, save = () => true, rescue = () => ({ where: "pad", because: "no-repo", refusal: null }) } = {}) {
  const calls = [];
  return {
    calls,
    fx: {
      isLive: (id) => live.includes(id),
      cwdOf: (id) => cwd[id],
      saveDraft: (id, text) => { calls.push(["save", id, text]); return save(id, text); },
      rescue: (p) => { calls.push(["rescue", p]); return rescue(p); },
    },
  };
}

test("only a pending:<ack> id that no screen stands on is touched; sessions, live and + later are left alone", () => {
  const { calls, fx } = effects({ live: ["pending:live"] });
  const r = rescueStranded({ s1: "real session", "pending:live": "on screen", "pending:later:/r": "later", "pending:gone": "lost" }, {}, fx);
  assert.deepEqual(calls.map((c) => c[0] === "save" ? `save ${c[1]}` : `rescue ${c[1].text}`), ["rescue lost", "save pending:gone"]);
  assert.deepEqual(r, { moved: 1, refused: 0, adopted: [], filed: [] });
});

test("a blank stranded draft is just cleared — nothing rescued", () => {
  const { calls, fx } = effects();
  const r = rescueStranded({ "pending:a": "   " }, {}, fx);
  assert.deepEqual(calls, [["save", "pending:a", ""]]);
  assert.deepEqual(r, { moved: 0, refused: 0, adopted: [], filed: [] });
});

test("an ADOPTED pending id: the words are written (saveDraft redirects them to the session), counted per session", () => {
  const adoptions = { a: { sid: "s9", at: 1 }, b: { sid: "s9", at: 1 } };
  const { calls, fx } = effects();
  const r = rescueStranded({ "pending:a": "one", "pending:b": "two" }, adoptions, fx);
  assert.deepEqual(calls, [["save", "pending:a", "one"], ["save", "pending:b", "two"]], "never rescued, never cleared");
  assert.deepEqual(r.adopted, [{ sessionId: "s9", n: 2 }]);
});

test("an adopted draft whose write is REFUSED counts as refused", () => {
  const { fx } = effects({ save: () => false });
  const r = rescueStranded({ "pending:a": "one" }, { a: { sid: "s9", at: 1 } }, fx);
  assert.deepEqual(r, { moved: 0, refused: 1, adopted: [], filed: [] });
});

test("never opened: rescued with its repo, chain and the never-opened reason, THEN cleared", () => {
  const { calls, fx } = effects({ cwd: { "pending:a": "/repo" }, rescue: () => ({ where: "backlog", cwd: "/repo", offline: false }) });
  rescueStranded({ "pending:a": "one\ftwo" }, {}, fx);
  assert.deepEqual(calls, [
    ["rescue", { text: "one", steps: ["two"], cwd: "/repo", why: RESCUE_WHY.neverOpened }],
    ["save", "pending:a", ""],
  ]);
});

test("a pad refusal clears NOTHING: the draft stays to be tried again", () => {
  const { calls, fx } = effects({ rescue: () => ({ where: "pad", because: "refused", refusal: "the pad is full" }) });
  const r = rescueStranded({ "pending:a": "words" }, {}, fx);
  assert.equal(calls.filter((c) => c[0] === "save").length, 0);
  assert.deepEqual(r, { moved: 0, refused: 1, adopted: [], filed: [] });
});

test("filed rows are tallied per repo, offline if ANY of them was", () => {
  const outs = [{ where: "backlog", cwd: "/r1", offline: false }, { where: "backlog", cwd: "/r1", offline: true }, { where: "backlog", cwd: "/r2", offline: false }];
  const { fx } = effects({ rescue: () => outs.shift() });
  const r = rescueStranded({ "pending:a": "1", "pending:b": "2", "pending:c": "3" }, {}, fx);
  assert.deepEqual(r.filed, [{ cwd: "/r1", n: 2, offline: true }, { cwd: "/r2", n: 1, offline: false }]);
  assert.equal(r.moved, 0);
});
