import { test } from "node:test";
import assert from "node:assert/strict";
import { readParts as read } from "./parts.ts";

const readParts = (ask) => read(ask, (ls) => ({ ...ls[0], items: ls.flatMap((l) => l.items), commits: Object.assign({}, ...ls.map((l) => l.commits)) }));

const part = (n, parts, version = "v") => ({ ok: true, result: { repoName: "r", parts, version, items: [{ id: `i${n}` }], commits: { [`c${n}`]: {} } } });

test("parts are joined in order, commits merged", async () => {
  const r = await readParts(async (n) => part(n, 3));
  assert.deepEqual(r.result.items.map((i) => i.id), ["i0", "i1", "i2"]);
  assert.deepEqual(Object.keys(r.result.commits), ["c0", "c1", "c2"]);
});
test("an older host's whole list is taken as it is, in one call", async () => {
  let calls = 0;
  const r = await readParts(async () => { calls++; return { ok: true, result: { items: [{ id: "a" }], commits: {} } }; });
  assert.equal(calls, 1);
  assert.equal(r.result.items.length, 1);
});
test("a list that changed between two parts is read again, never joined", async () => {
  let calls = 0;
  const r = await readParts(async (n) => part(n, 2, ++calls === 2 ? "old" : "new"));
  assert.equal(calls, 4);
  assert.equal(r.result.items.length, 2);
  let n = 0;
  const never = await readParts(async (p) => part(p, 2, String(n++)));
  assert.equal(never.ok, false);
  assert.match(never.error, /kept changing/);
});
test("one failed part fails the read: never a short list", async () => {
  const r = await readParts(async (n) => (n === 1 ? { ok: false, error: "x" } : part(n, 3)));
  assert.deepEqual(r, { ok: false, error: "x" });
});
