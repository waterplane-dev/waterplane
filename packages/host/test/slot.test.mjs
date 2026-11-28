/**
 * slot.ts: the one cell a module singleton lives in. Imports dist/ like the
 * other host tests (npm run build -w @waterplane/host first).
 */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

const { slot, resetSlots, slotBootBegin, slotBootReport } = await import("../dist/slot.js");

beforeEach(() => resetSlots());

const captureWarn = (fn) => {
  const seen = [];
  const orig = console.warn;
  console.warn = (...a) => seen.push(a.join(" "));
  try {
    fn();
  } finally {
    console.warn = orig;
  }
  return seen;
};

test("an unset slot peeks null; get throws with the name", () => {
  const s = slot("t-unset");
  assert.equal(s.peek(), null);
  assert.throws(() => s.get(), /\[slot\] t-unset read before install/);
});

test("set installs, set(null) uninstalls", () => {
  const s = slot("t-set");
  s.set({ a: 1 });
  assert.deepEqual(s.get(), { a: 1 });
  s.set(null);
  assert.equal(s.peek(), null);
});

test("getOr builds once", () => {
  const s = slot("t-getor");
  let n = 0;
  const a = s.getOr(() => ({ n: ++n }));
  const b = s.getOr(() => ({ n: ++n }));
  assert.equal(a, b);
  assert.equal(n, 1);
});

test("update on a record keeps the other fields", () => {
  const s = slot("t-update", { initial: () => ({ a: 1, b: 2 }) });
  s.update({ b: 3 });
  assert.deepEqual(s.get(), { a: 1, b: 3 });
});

test("reset returns to a fresh initial(), not the first object", () => {
  let n = 0;
  const s = slot("t-reset", { initial: () => ({ n: ++n }) });
  const first = s.get();
  s.update({ n: 99 });
  s.reset();
  assert.notEqual(s.get(), first);
  assert.equal(s.get().n, 2);
  const plain = slot("t-reset-plain");
  plain.set(1);
  plain.reset();
  assert.equal(plain.peek(), null);
});

test("resetSlots covers every slot", () => {
  const a = slot("t-all-a");
  const b = slot("t-all-b", { initial: () => 7 });
  a.set(1);
  b.set(8);
  resetSlots();
  assert.equal(a.peek(), null);
  assert.equal(b.get(), 7);
});

test("two slots with the same name coexist", () => {
  const a = slot("t-twin");
  const b = slot("t-twin");
  a.set(1);
  assert.equal(b.peek(), null);
  resetSlots();
  assert.equal(a.peek(), null);
});

test("before slotBootBegin an early peek warns nothing", () => {
  const s = slot("t-quiet", { boot: true });
  assert.deepEqual(captureWarn(() => s.peek()), []);
  assert.deepEqual(slotBootReport().early, []);
});

test("after slotBootBegin one warning per boot slot, name in early", () => {
  const s = slot("t-boot", { boot: true });
  slotBootBegin();
  const warns = captureWarn(() => {
    assert.equal(s.peek(), null);
    s.peek();
  });
  assert.equal(warns.length, 1);
  assert.match(warns[0], /\[slot\] t-boot read before install/);
  const r = slotBootReport();
  assert.deepEqual(r.early.filter((n) => n === "t-boot"), ["t-boot"]);
  assert.ok(r.missing.includes("t-boot"));
  s.set({});
  assert.ok(!slotBootReport().missing.includes("t-boot"));
});

test("a non-boot slot never warns", () => {
  const s = slot("t-plain");
  slotBootBegin();
  assert.deepEqual(captureWarn(() => s.peek()), []);
  assert.ok(!slotBootReport().early.includes("t-plain"));
  assert.ok(!slotBootReport().missing.includes("t-plain"));
});

test("an installed boot slot does not warn", () => {
  const s = slot("t-installed", { boot: true });
  s.set({});
  slotBootBegin();
  assert.deepEqual(captureWarn(() => s.peek()), []);
});
