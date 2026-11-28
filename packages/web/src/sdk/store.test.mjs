/** `createView`, `useStoreSelect` and the selector cache behind it (internal helpers of sdk/store.ts). */
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

import { createStore, createView, selectReader, useStoreSelect } from "./store.ts";

test("a view builds once per touch, and nothing on touch with no subscriber", () => {
  let builds = 0;
  const v = createView(() => ({ n: ++builds }));
  assert.equal(v.get(), v.get());
  assert.equal(builds, 1);
  v.touch();
  assert.equal(builds, 1);
  assert.equal(v.get().n, 2);
  assert.equal(builds, 2);
});

test("a view emits on touch and the subscriber reads the rebuilt value", () => {
  let n = 0;
  const v = createView(() => ++n);
  const seen = [];
  const off = v.subscribe(() => seen.push(v.get()));
  v.touch();
  v.touch();
  assert.deepEqual(seen, [1, 2]);
  off();
  v.touch();
  assert.deepEqual(seen, [1, 2]);
});

test("a view reports the subscriber count 1, 0, 1 (the StrictMode double effect)", () => {
  const counts = [];
  const v = createView(() => 0, { onWatch: (n) => counts.push(n) });
  const off1 = v.subscribe(() => {});
  off1();
  off1(); // a second unsubscribe reports nothing
  const off2 = v.subscribe(() => {});
  assert.deepEqual(counts, [1, 0, 1]);
  off2();
  assert.deepEqual(counts, [1, 0, 1, 0]);
});

test("a view listener that unsubscribes mid-emit does not skip the next", () => {
  const v = createView(() => 0);
  const seen = [];
  const offA = v.subscribe(() => { seen.push("a"); offA(); });
  v.subscribe(() => seen.push("b"));
  v.touch();
  assert.deepEqual(seen, ["a", "b"]);
});

test("two snapshot reads without a change are the identical value", () => {
  const s = createStore({ a: 1 });
  const sel = (v) => ({ doubled: v.a * 2 });
  const read = selectReader(s, () => sel);
  assert.equal(read(), read());
  const before = read();
  s.set({ a: 1 }); // a new object, same selection by value but a new result object
  assert.notEqual(read(), before);
});

test("an equal selected result keeps its identity across store changes", () => {
  const s = createStore({ a: 1, b: 1 });
  const sel = (v) => v.a;
  const read = selectReader(s, () => sel);
  assert.equal(read(), 1);
  s.set((p) => ({ ...p, b: 2 }));
  assert.equal(read(), 1);
  s.set((p) => ({ ...p, a: 5 }));
  assert.equal(read(), 5);
});

test("useStoreSelect server-renders, for a store and a view", () => {
  const s = createStore({ n: 3 });
  const v = createView(() => ({ n: 7 }));
  const C = () => createElement("b", null, `${useStoreSelect(s, (x) => x.n)}/${useStoreSelect(v, (x) => x.n)}`);
  assert.match(renderToString(createElement(C)), /3\/7/);
});
