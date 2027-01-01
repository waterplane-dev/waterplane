import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { append, load, packSeries, rewriteRows } from "./repohealth/series.mjs";

const row = (i) => ({
  sha: `s${i}`, day: "2026-12-01", ts: i, prereg: "v",
  deadExports: { value: Array.from({ length: 60 }, (_, k) => `src/größe${100 + k + (i >> 3)}.ts#x`) },
  untested: { unnamed: [], value: Array.from({ length: 60 }, (_, k) => `src/m${100 + k + (i >> 2)}.ts`) },
});
const dirOf = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rh-pack-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test("a series past the line is packed, reads the same, and takes appends, edits and a second packing", (t) => {
  const dir = dirOf(t), path = join(dir, "s.jsonl"), rows = Array.from({ length: 80 }, (_, i) => row(i));
  append(path, rows);
  assert.equal(packSeries(path), null, "a small file stays plain rows");
  const { before, after } = packSeries(path, 0);
  assert.ok(after < before / 3, `${before} to ${after}`);
  assert.deepEqual(load(path), rows);
  append(path, [row(80)]);
  rewriteRows(path, new Map([["s40", (r) => ({ ...r, own: { value: 1 } })]]));
  const now = [...rows, row(80)].map((r) => (r.sha === "s40" ? { ...r, own: { value: 1 } } : r));
  assert.deepEqual(load(path), now);
  packSeries(path, 0);
  assert.deepEqual(load(path), now);
  assert.deepEqual(readdirSync(dir), ["s.jsonl"]);
});

test("a file with a torn line is left exactly as it was", (t) => {
  const dir = dirOf(t), path = join(dir, "s.jsonl");
  append(path, [row(0), row(1)]);
  writeFileSync(path, '{"sha":"cut', { flag: "a" });
  const was = readFileSync(path);
  assert.equal(packSeries(path, 0), null);
  assert.deepEqual(readFileSync(path), was);
  assert.deepEqual(readdirSync(dir), ["s.jsonl"]);
});
