/** The workspace target kind, said once for host and phone (R-workspaces-002). */
import test from "node:test";
import assert from "node:assert/strict";
import { defaultReadingsRepo, isCodeRepo, isWorkspaceTarget } from "../dist/index.js";

const repo = { id: "r", isPrimary: true };
const ws = { id: "w", isPrimary: true, kind: "workspace" };
const wt = { id: "t", isPrimary: false };

test("isWorkspaceTarget: the kind, tolerant of a lookup that found nothing", () => {
  assert.equal(isWorkspaceTarget(ws), true);
  assert.equal(isWorkspaceTarget(repo), false);
  assert.equal(isWorkspaceTarget(null), false);
  assert.equal(isWorkspaceTarget(undefined), false);
});

test("isCodeRepo: a primary that is not a workspace", () => {
  assert.equal(isCodeRepo(repo), true);
  assert.equal(isCodeRepo(ws), false);
  assert.equal(isCodeRepo(wt), false);
});

test("a repo reading is never aimed at a workspace by default", () => {
  assert.equal(defaultReadingsRepo({ activeRepo: ws, repos: [ws, repo] }).id, "r", "a session in a workspace falls back to the first code repo");
  assert.equal(defaultReadingsRepo({ activeRepo: null, repos: [ws, wt, repo] }).id, "r");
  assert.equal(defaultReadingsRepo({ activeRepo: ws, repos: [ws] }), null);
  assert.equal(defaultReadingsRepo({ activeRepo: wt, repos: [ws, repo, wt] }).id, "t", "the active repo wins when it is a repo, a worktree too");
});
