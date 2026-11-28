import test from "node:test";
import assert from "node:assert/strict";
import "../../../../../scripts/lib-tsload.mjs";

const { createInstallAllow } = await import("./installAllow.ts");

function build(initial) {
  const disk = { list: initial };
  let loads = 0;
  const s = createInstallAllow(() => { loads++; return [...disk.list]; });
  return { disk, s, loads: () => loads };
}

test("nothing is read until first use (no storage at import)", () => {
  const { s, loads } = build(["a"]);
  assert.equal(loads(), 0);
  assert.deepEqual(s.get(), ["a"]);
  assert.deepEqual(s.get(), ["a"]);
  assert.equal(loads(), 1);
});

test("a copy adopted from another phone shows after reread, and subscribers hear it", () => {
  const { disk, s } = build(["a"]);
  s.get();
  let heard = 0;
  const off = s.store.subscribe(() => heard++);
  disk.list = ["a", "b"];
  s.reread();
  assert.deepEqual(s.store.get(), ["a", "b"]);
  assert.equal(heard, 1);
  off();
  s.reread();
  assert.equal(heard, 1);
});

test("an emptied list is empty, not stale", () => {
  const { disk, s } = build(["a"]);
  s.get();
  disk.list = [];
  s.reread();
  assert.deepEqual(s.store.get(), []);
});
