import test from "node:test";
import assert from "node:assert/strict";
import { orderRepos, repoBranchLine, repoOptionLabel, sweepDirs, sweepRepos, targetNoun, visibleRepos } from "./repoPickerWords.ts";

const repo = (repoName, worktreePath, o = {}) => ({ id: worktreePath, repoName, worktreePath, branch: "main", isPrimary: true, ...o });
const ws = repo("Workspace", "/d/Workspace", { kind: "workspace", branch: "" });
const repos = [repo("alpha", "/d/alpha"), ws, repo("beta", "/d/beta")];

test("R-workspaces-002: the send screen lists workspaces first and names them 'workspace', not 'repo'", () => {
  assert.deepEqual(orderRepos(repos).map((r) => r.repoName), ["Workspace", "alpha", "beta"]);
  assert.deepEqual(orderRepos(repos, "/d/beta").map((r) => r.repoName), ["beta", "Workspace", "alpha"], "the home row still leads");
  assert.equal(repoBranchLine(ws), "workspace");
  assert.equal(repoOptionLabel(ws), "Workspace · workspace");
  assert.equal(targetNoun(repos, "/d/Workspace"), "workspace");
  assert.equal(targetNoun(repos, "/d/alpha"), "repo");
  assert.equal(targetNoun(repos, null), "repo");
});

test("R-workspaces-004, R-workspaces-012: a sweep names repos only, a workspace stays listed only once it is already an answer", () => {
  assert.deepEqual(sweepRepos(repos).map((r) => r.repoName), ["alpha", "beta"]);
  assert.deepEqual(sweepRepos(repos, ["/d/Workspace"]).map((r) => r.repoName), ["alpha", "Workspace", "beta"]);
  const plain = [repos[0], repos[2]];
  assert.equal(sweepRepos(plain), plain, "no workspace: the same list");
  assert.deepEqual(sweepDirs(repos, ["/d/Workspace", "/d/alpha"]), ["/d/alpha"]);
});

test("a workspace is a primary, so the worktree toggle never hides it", () => {
  assert.deepEqual(visibleRepos(repos, false).map((r) => r.repoName), ["alpha", "Workspace", "beta"]);
});
