/**
 * Where words the app rescues by itself go: the repo's backlog, marked, or the
 * workspace's; and where nothing can take them, nowhere, said (R-queue-031).
 *
 *     node --test packages/web/src/rescueFile.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { rescueRoute, rescueWords, workspaceAmong, RESCUE_WHY } from "./rescueFile.ts";

const deps = (over = {}) => {
  const filed = [];
  return { filed, deps: { file: (f) => { filed.push(f); return false; }, fallbackCwd: () => "/r/last", ...over } };
};

test("the route: the rescue's own repo, else the fallback's, else nowhere", () => {
  assert.deepEqual(rescueRoute({ cwd: "/r/a", fallbackCwd: "/r/b", canFile: true }), { to: "backlog", cwd: "/r/a" });
  assert.deepEqual(rescueRoute({ cwd: undefined, fallbackCwd: "/r/b", canFile: true }), { to: "backlog", cwd: "/r/b" });
  assert.deepEqual(rescueRoute({ cwd: null, fallbackCwd: null, canFile: true }), { to: "nowhere", because: "no-repo" });
  assert.deepEqual(rescueRoute({ cwd: "/r/a", canFile: false }), { to: "nowhere", because: "no-filer" });
});

test("the workspace is the first one listed; with none there is none", () => {
  assert.equal(workspaceAmong([{ worktreePath: "/r/a" }, { worktreePath: "/w", kind: "workspace" }, { worktreePath: "/w2", kind: "workspace" }]), "/w");
  assert.equal(workspaceAmong([{ worktreePath: "/r/a" }]), null);
});

test("a rescue is filed held, marked with its reason, never auto-fired, chain kept", () => {
  const { filed, deps: d } = deps();
  const out = rescueWords(d, { text: "one", steps: ["two"], cwd: "/r/a", why: RESCUE_WHY.neverOpened }, 99);
  assert.deepEqual(out, { where: "backlog", cwd: "/r/a", offline: false });
  const f = filed[0];
  assert.equal(f.repoDir, "/r/a");
  assert.equal(f.hold, true);
  assert.equal("autoFire" in f, false);
  assert.deepEqual(f.steps, ["one", "two"], "steps[0] repeats text, as fileNote does");
  assert.deepEqual(f.rescued, { why: RESCUE_WHY.neverOpened, at: 99 });
});

test("offline filing is reported, not refused", () => {
  const { deps: d } = deps({ file: () => true });
  assert.deepEqual(rescueWords(d, { text: "x", cwd: "/r/a", why: "w" }), { where: "backlog", cwd: "/r/a", offline: true });
});

test("nothing can take them: `kept`, with a sentence, so the caller leaves its source alone", () => {
  for (const [over, because] of [[{ fallbackCwd: () => null }, "no-repo"], [{ file: null }, "no-filer"], [{ file: () => null }, "refused"]]) {
    const out = rescueWords(deps(over).deps, { text: "x", ...(because === "no-repo" ? {} : { cwd: "/r/a" }), why: "w" });
    assert.equal(out.where, "kept");
    assert.equal(out.because, because);
    assert.ok(out.refusal.length > 10);
  }
});
