/** The dead-uploads list maths (`outboxDeadUploads.ts`). node --test packages/web/src/core/queue/outboxDeadUploads.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import { DEAD_UPLOADS_CAP, deadUploadIn, deadUploadMap, deadUploadsOf, withDeadUpload, withoutDeadUpload } from "./outboxDeadUploads.ts";
import { readFileSync } from "node:fs";

test("marking a path dead appends it, and re-marking moves it to the newest end with the new reason", () => {
  let all = withDeadUpload([], ".claude/inbox/a.jpg", "discarded");
  all = withDeadUpload(all, ".claude/inbox/b.jpg", "evicted");
  all = withDeadUpload(all, ".claude/inbox/a.jpg", "failed");
  assert.deepEqual(all, [{ p: ".claude/inbox/b.jpg", r: "evicted" }, { p: ".claude/inbox/a.jpg", r: "failed" }]);
});

test("the list is bounded: past the cap the OLDEST mark goes, the input is untouched", () => {
  const full = Array.from({ length: DEAD_UPLOADS_CAP }, (_, i) => ({ p: `p${i}`, r: "x" }));
  const next = withDeadUpload(full, "new", "y");
  assert.equal(next.length, DEAD_UPLOADS_CAP);
  assert.equal(next[0].p, "p1", "p0 dropped");
  assert.deepEqual(next.at(-1), { p: "new", r: "y" });
  assert.equal(full.length, DEAD_UPLOADS_CAP, "the read copy is unchanged");
  assert.equal(DEAD_UPLOADS_CAP, 40);
});

test("forgetting a path removes only that path (a re-attach makes it live)", () => {
  const all = [{ p: "a", r: "1" }, { p: "b", r: "2" }];
  assert.deepEqual(withoutDeadUpload(all, "a"), [{ p: "b", r: "2" }]);
  assert.deepEqual(withoutDeadUpload(all, "zz"), all);
});

test("a text naming a dead path is refused with that path's reason; the first match wins", () => {
  const all = [{ p: ".claude/inbox/a.jpg", r: "discarded" }, { p: ".claude/inbox/b.jpg", r: "evicted" }];
  assert.deepEqual(deadUploadIn(all, "see .claude/inbox/b.jpg and .claude/inbox/a.jpg"), { relPath: ".claude/inbox/a.jpg", reason: "discarded" });
  assert.equal(deadUploadIn(all, "see .claude/inbox/c.jpg"), null);
  assert.equal(deadUploadIn([], "anything"), null);
});

test("the map is path → reason, one entry per path", () => {
  assert.deepEqual(deadUploadMap([{ p: "a", r: "1" }, { p: "b", r: "2" }]), { a: "1", b: "2" });
  assert.deepEqual(deadUploadMap([]), {});
});

test("a corrupted list is read without throwing and never false-matches; the good marks still refuse", () => {
  const stored = [null, 7, "x", [], { r: "no path" }, { p: "" , r: "empty" }, { p: 3, r: "n" }, { p: ".claude/inbox/a.jpg", r: "failed" }, { p: ".claude/inbox/b.jpg" }];
  const all = deadUploadsOf(stored);
  assert.deepEqual(all, [{ p: ".claude/inbox/a.jpg", r: "failed" }, { p: ".claude/inbox/b.jpg", r: "it never uploaded" }]);
  assert.equal(deadUploadIn(all, "the value is undefined here"), null, "an element without p is not a match on 'undefined'");
  assert.equal(deadUploadIn(all, "any text at all"), null, "an empty p is not a match on everything");
  assert.deepEqual(deadUploadIn(all, "see .claude/inbox/b.jpg"), { relPath: ".claude/inbox/b.jpg", reason: "it never uploaded" });
  assert.deepEqual(deadUploadMap(all), { ".claude/inbox/a.jpg": "failed", ".claude/inbox/b.jpg": "it never uploaded" });
  assert.deepEqual(deadUploadsOf(null), []);
  assert.deepEqual(deadUploadsOf({ p: "x" }), []);
  assert.deepEqual(stored.length, 9, "the stored copy is not touched");
});

test("outbox.ts reads the dead-upload key only through deadUploadsOf (a read never rewrites it)", () => {
  const src = readFileSync(new URL("../../outbox.ts", import.meta.url), "utf8");
  const reads = src.match(/read<[^>]*>\(DEAD_UPLOADS_KEY/g) ?? [];
  assert.equal(reads.length, 4);
  assert.equal(src.match(/deadUploadsOf\(read<unknown>\(DEAD_UPLOADS_KEY, \[\]\)\)/g)?.length, 4);
  const readers = ["deadUploadReason", "deadUploads"].map((f) => src.slice(src.indexOf(`export function ${f}(`)).split("\n}\n")[0]);
  for (const body of readers) assert.doesNotMatch(body, /write\(/, "a reader never writes");
});
