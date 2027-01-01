import "../../../../../scripts/lib-tsload.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";

const { statusLine } = await import("./statusLogic.ts");

const rec = (name, state, more = {}) => ({ item: { id: name, name, size: 1000, mtime: 1, ts: 1 }, state, received: 0, attempts: 0, updatedAt: 0, ...more });

test("the status line says why a row is not moving", () => {
  const half = { received: 500 };
  assert.match(statusLine(rec("f", "downloading", { ...half, rate: 100, lastProgressAt: 1000 }), 2000), /^50% · .* left$/);
  assert.match(statusLine(rec("f", "downloading", { ...half, lastProgressAt: 1000 }), 60_000), /^stalled at 50%/);
  assert.match(statusLine(rec("f", "paused", half), 0), /^paused · .* kept$/);
  assert.equal(statusLine(rec("f", "failed", { ...half, error: "http 500" }), 0), "stopped at 50% · http 500");
  assert.equal(statusLine(rec("f", "failed", { error: "http 404" }), 0), "the desktop no longer has this file");
  assert.match(statusLine(rec("f", "queued", { ...half, nextRetryAt: 5000 }), 0), /^retrying in 5s/);
  assert.match(statusLine(rec("f", "queued"), 0), /^waiting to start/);
});
