/**
 * The compose draft is one store (`draftStore.ts`), and the loss line is one too.
 *
 *     node --test packages/web/src/core/compose/draftStore.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = {
  getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0,
};

const { composeDraftStore, composeNow } = await import("./draftStore.ts");
const { lossStore, reportLoss, dismissLoss, resetLossesForTest } = await import("../../lossNotice.ts");

beforeEach(() => { composeDraftStore.set(""); resetLossesForTest(); });

test("two updaters in one tick both land, in order", () => {
  composeDraftStore.set((p) => p + "a");
  composeDraftStore.set((p) => p + "b");
  assert.equal(composeDraftStore.get(), "ab");
});

test("composeNow reads the value the moment set returns, before any render", () => {
  composeDraftStore.set("typed");
  assert.equal(composeNow.current, "typed");
  composeDraftStore.set((p) => p + " more");
  assert.equal(composeNow.current, "typed more");
});

test("composeNow is read-only: it has a getter and no setter", () => {
  const d = Object.getOwnPropertyDescriptor(composeNow, "current");
  assert.equal(typeof d.get, "function");
  assert.equal(d.set, undefined);
});

test("an equal text emits nothing", () => {
  let n = 0;
  const off = composeDraftStore.subscribe(() => { n++; });
  composeDraftStore.set("x");
  composeDraftStore.set("x");
  composeDraftStore.set((p) => p);
  off();
  assert.equal(n, 1);
});

test("set is the same stable function on every read", () => {
  const a = composeDraftStore.set;
  const b = composeDraftStore.set;
  assert.equal(a, b);
  a("via detached set");
  assert.equal(composeNow.current, "via detached set");
});

test("lossNotice emits once per change and not on an equal list", () => {
  let n = 0;
  const off = lossStore.subscribe(() => { n++; });
  reportLoss({ kind: "refused", what: "drafts" });
  assert.equal(n, 1);
  reportLoss({ kind: "refused", what: "drafts" }); // same notice again: one line, no emit
  assert.equal(n, 1);
  reportLoss({ kind: "refused", what: "drafts", keptSlot: "k" }); // what is kept changed
  assert.equal(n, 2);
  dismissLoss("refused:drafts");
  assert.equal(n, 3);
  dismissLoss("refused:drafts"); // already gone
  assert.equal(n, 3);
  off();
});
