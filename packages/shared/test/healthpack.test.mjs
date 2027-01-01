import test from "node:test";
import assert from "node:assert/strict";
import { healthRowPacker, healthRowUnpacker, parseHealthRows } from "../dist/index.js";

/** `n` rows whose lists drift a little, as a repo's do. */
const series = (n) => Array.from({ length: n }, (_, i) => {
  const files = Array.from({ length: 200 }, (_, k) => `src/m${String(k + Math.floor(i / 7)).padStart(4, "0")}.ts`);
  return {
    sha: `s${i}`, day: "2026-12-01",
    deadExports: { value: files.map((f) => `${f}#x`) },
    untested: { value: files.filter((_, k) => k % 3 !== i % 3), unnamed: files.slice(i % 5) },
    classics: { value: { files: 300 } },
  };
});
const packAll = (rows) => rows.map(healthRowPacker());
const text = (rows) => rows.map((r) => JSON.stringify(r)).join("\n") + "\n";

test("a packed series reads back row for row, and is much smaller", () => {
  const rows = series(130), packed = packAll(rows);
  assert.ok(packed.filter((r) => r.packed).length > 120);
  assert.deepEqual(packed.filter((r) => !r.packed).map((r) => r.sha), ["s0", "s51", "s102"], "a whole row every 50");
  assert.ok(text(packed).length < text(rows).length / 3);
  assert.deepEqual(parseHealthRows(text(packed)), rows);
});

test("a row that a difference cannot give back exactly stays whole: an entry twice, another order, no list, a reason", () => {
  const u = (value) => ({ sha: JSON.stringify(value), untested: { value } });
  const rows = [u(["a", "b", "c"]), u(["a", "b", "b"]), u(["b", "a"]), u([]), u(["z", "a"]),
    { sha: "r", untested: { value: null, reason: "no test convention" } }, { sha: "n" }];
  assert.deepEqual(parseHealthRows(text(packAll(rows))), rows);
});

test("without its base, or with the base measured again, the lists are absent with a reason, never another length", () => {
  const packed = packAll(series(3)), changed = structuredClone(packed[0]);
  changed.untested.value.pop();
  for (const rows of [packed.slice(1), [changed, ...packed.slice(1)]]) {
    const last = rows.map(healthRowUnpacker()).at(-1);
    assert.equal(last.untested.value, null);
    assert.equal(last.deadExports.value, null);
    assert.match(last.untested.reason, /no longer in the file/);
    assert.equal(last.classics.value.files, 300);
  }
});
