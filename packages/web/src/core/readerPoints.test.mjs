/**
 * What extensions add to the reader (`readerPoints.ts`), over a fake registry: which turns get a button, who is left
 * out, and that a throw costs one entry and one sentence.
 *
 *     node --test packages/web/src/core/readerPoints.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { bindTurnActions, createReaderActionTable, createTurnActionTable, turnActions } from "./readerPoints.ts";

const icon = () => null;
const turn = (o = {}) => ({ id: "t1", n: 1, prompt: "hello", blocks: [{ kind: "text", text: "An answer." }], ...o });
function fakeCore() {
  const toasts = [];
  return { toasts, core: { say: { toast: (t) => toasts.push(t), track() {} } } };
}
const act = (o = {}) => ({ id: "go", icon, title: "listen to this answer", run() {}, ...o });
const read = (o = {}) => ({ id: "from", icon, menuLabel: "Listen from here", barLabel: "Listen to these", run() {}, ...o });

test("turn actions: registry order, `available` and `hideWhen` leave one out, and the tap hands over session and turn", () => {
  const { core } = fakeCore();
  let on = true;
  const got = [];
  const table = createTurnActionTable([
    { id: "a", turnActions: [act({ run: (c, ctx) => got.push([c, ctx]) }), act({ id: "never", available: () => false })] },
    { id: "b", turnActions: [act()], hideWhen: () => !on },
    { id: "c" },
  ], () => core);
  const t = turn();
  assert.deepEqual(table.actions(t).map((x) => x.key), ["a:go", "b:go"]);
  table.actions(t)[0].run("s1");
  assert.equal(got[0][0], core);
  assert.deepEqual(got[0][1], { sessionId: "s1", turn: t });
  on = false;
  assert.deepEqual(table.actions(t).map((x) => x.key), ["a:go"]);
});

test("turn actions: a prompt the CLI has not started and a compaction's divider get none", () => {
  const { core } = fakeCore();
  const table = createTurnActionTable([{ id: "a", turnActions: [act()] }], () => core);
  assert.deepEqual(table.actions(turn({ queued: true })), []);
  assert.deepEqual(table.actions(turn({ marker: "compaction" })), []);
  assert.equal(table.actions(turn()).length, 1);
});

test("turn actions: `available` is asked once per turn as it was read, and again when that turn is read anew", () => {
  const { core } = fakeCore();
  let asked = 0;
  const table = createTurnActionTable([{ id: "a", turnActions: [act({ available: () => { asked++; return true; } })] }], () => core);
  const t = turn();
  for (let i = 0; i < 5; i++) table.actions(t);
  assert.equal(asked, 1);
  table.actions(turn());
  assert.equal(asked, 2);
});

test("turn actions: a throw drops or contains that one button and is said once", async () => {
  const { core, toasts } = fakeCore();
  const error = console.error; console.error = () => {};
  try {
    const table = createTurnActionTable([
      { id: "a", turnActions: [act({ available: () => { throw new Error("no"); } })] },
      { id: "b", turnActions: [act({ run: () => { throw new Error("no"); } })] },
    ], () => core);
    for (const t of [turn(), turn(), turn()]) assert.deepEqual(table.actions(t).map((x) => x.key), ["b:go"]);
    table.actions(turn())[0].run("s1");
    table.actions(turn())[0].run("s1");
    await null;
    assert.deepEqual(toasts, ["a stopped handling turn action go", "b stopped handling turn action go"]);
  } finally { console.error = error; }
});

test("reader actions: both labels, the picks as they were handed over, and none from an extension that is off", async () => {
  const { core, toasts } = fakeCore();
  const got = [];
  const table = createReaderActionTable([
    { id: "a", readerActions: [read({ run: (c, ctx) => got.push(ctx) })] },
    { id: "off", readerActions: [read()], hideWhen: () => true },
    { id: "bad", readerActions: [read({ run: () => { throw new Error("no"); } })] },
  ], () => core);
  assert.deepEqual(table.actions().map((x) => [x.key, x.menuLabel, x.barLabel]), [
    ["a:from", "Listen from here", "Listen to these"], ["bad:from", "Listen from here", "Listen to these"],
  ]);
  const ctx = { sessionId: "s1", picks: [{ turn: turn(), block: 0, l0: 1, l1: 1, text: "An answer." }], from: true };
  table.actions()[0].run(ctx);
  assert.deepEqual(got, [ctx]);
  const error = console.error; console.error = () => {};
  try { table.actions()[1].run(ctx); } finally { console.error = error; }
  await null;
  assert.deepEqual(toasts, ["bad stopped handling reader action from"]);
});

test("with no extension contributing, the core is not even asked for", () => {
  const never = () => { throw new Error("asked"); };
  assert.deepEqual(createTurnActionTable([{ id: "a" }], never).actions(turn()), []);
  assert.deepEqual(createReaderActionTable([{ id: "a" }], never).actions(), []);
  assert.deepEqual(turnActions(turn()), [], "unbound: no registry in sight");
  bindTurnActions(() => [{ key: "a:go" }]);
  assert.deepEqual(turnActions(turn()), [{ key: "a:go" }]);
  bindTurnActions(() => []);
});
