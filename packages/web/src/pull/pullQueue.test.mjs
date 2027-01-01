// A row deleted by hand must not come back from a host list that still names it: the host answers each
// dismiss with its list, so a "delete all" reads lists naming the rows it has not dismissed yet.
import "../../../../scripts/lib-tsload.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";

const { pullAdd, pullPause, pullSync, pullRetry } = await import("./pullQueue.ts");
const { pumpEligible } = await import("../downloadState.ts");

const item = (id) => ({ id, repoId: "r", repoDir: "", repoName: "", name: `${id}.apk`, relPath: `${id}.apk`, size: 1, mtime: 1, ts: 1, source: "auto" });
const manager = (removed) => ({
  records: {}, removed: new Set(removed), active: null,
  list() { return Object.values(this.records); },
  dropSuperseded() {}, shadowed: () => false, persist() {}, evictOld: async () => {}, pump() {},
});

test("sync leaves out a row removed by hand and takes the others", () => {
  const m = manager(["a"]);
  pullSync.call(m, [item("a"), item("b")]);
  assert.deepEqual(Object.keys(m.records), ["b"]);
});

test("a file queued afresh on the desktop is wanted again", () => {
  const m = manager(["a"]);
  pullAdd.call(m, item("a"));
  pullSync.call(m, [item("a")]);
  assert.deepEqual(Object.keys(m.records), ["a"]);
});

test("the row's own download button fetches a held APK: retry marks the row as a tap", () => {
  const m = manager([]);
  const pumped = [];
  m.pump = (...a) => pumped.push(a);
  m.patch = (id, p) => { m.records[id] = { ...m.records[id], ...p }; };
  pullAdd.call(m, item("a"));
  pullRetry.call(m, "a");
  const rec = m.records.a;
  assert.equal(rec.local, true);
  assert.deepEqual(pumped.at(-1), [true, "a"]);
  assert.equal(pumpEligible(rec, { auto: true, force: true, maxAttempts: 50, now: 1, noApk: true }), true);
});

test("a download waiting for its next try can be stopped too: the pump leaves it until a tap", () => {
  const m = manager([]);
  m.patch = (id, p) => { m.records[id] = { ...m.records[id], ...p }; };
  pullAdd.call(m, item("a"));
  m.patch("a", { local: true, attempts: 3, nextRetryAt: 99 });
  pullPause.call(m, "a");
  assert.deepEqual([m.records.a.state, m.records.a.nextRetryAt], ["paused", undefined]);
  assert.equal(pumpEligible(m.records.a, { auto: true, force: false, maxAttempts: 50, now: 1000, noApk: false }), false);
  m.patch("a", { state: "done" });
  pullPause.call(m, "a");
  assert.equal(m.records.a.state, "done", "a finished one is not touched");
});
