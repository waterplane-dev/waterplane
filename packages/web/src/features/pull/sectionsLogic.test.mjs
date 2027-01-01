import "../../../../../scripts/lib-tsload.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";

const { splitDownloads, ruleRepos, ruleRepoName, reposOn, byItselfWords } = await import("./sectionsLogic.ts");

const rec = (name, state, more = {}) => ({ item: { id: name, name, size: 1000, mtime: 1, ts: 1 }, state, received: 0, attempts: 0, updatedAt: 0, ...more });
const names = (rs) => rs.map((r) => r.item.name);

test("R-downloads-020: coming is every unfinished row, an app among them while it downloads", () => {
  const s = splitDownloads([
    rec("a.apk", "downloading", { pkg: "a.b" }), rec("b.pdf", "queued"), rec("c.zip", "paused"), rec("d.png", "failed"), rec("e.md", "done"),
  ], true);
  assert.deepEqual(names(s.coming), ["a.apk", "b.pdf", "c.zip", "d.png"]);
  assert.deepEqual(names(s.files), ["e.md"]);
});

test("R-downloads-020: a finished app is not a file where the apps have their own screen", () => {
  const all = [rec("app.apk", "done", { pkg: "a.b", install: "installed" }), rec("cleared.apk", "done", { pkg: "a.b", evicted: true, cleanedAt: 5 }),
    rec("unread.apk", "done"), rec("old.pdf", "done", { evicted: true })];
  const s = splitDownloads(all, true);
  assert.deepEqual(names(s.inApps), ["app.apk", "cleared.apk"]);
  assert.deepEqual(names(s.files), ["unread.apk"]);
  assert.deepEqual(names(s.cleared), ["old.pdf"]);
  // No such screen: apps are ordinary files here.
  const t = splitDownloads(all, false);
  assert.deepEqual(names(t.files), ["app.apk", "unread.apk"]);
  assert.deepEqual(names(t.cleared), ["cleared.apk", "old.pdf"]);
  assert.equal(t.inApps.length, 0);
});

test("an app file whose bytes went without an install is listed under cleared, never nowhere", () => {
  const s = splitDownloads([rec("gone.apk", "done", { pkg: "a.b", evicted: true })], true);
  assert.deepEqual([names(s.inApps), names(s.cleared)], [[], ["gone.apk"]]);
});

test("files are newest first", () => {
  const at = (name, mtime) => ({ ...rec(name, "done"), item: { name, mtime } });
  assert.deepEqual(names(splitDownloads([at("old", 1), at("new", 9)], false).files), ["new", "old"]);
});

const repo = (name, isPrimary = true, branch = "main") => ({ worktreePath: `/${name}`, repoName: name, isPrimary, branch });

test("a switch per primary checkout, plus the repo the page was opened for, first", () => {
  const repos = [repo("a"), repo("a-wt", false, "fix"), repo("b")];
  assert.deepEqual(ruleRepos(repos).map((r) => r.repoName), ["a", "b"]);
  assert.deepEqual(ruleRepos(repos, "/b").map((r) => r.repoName), ["b", "a"]);
  assert.deepEqual(ruleRepos(repos, "/a-wt").map((r) => r.repoName), ["a-wt", "a", "b"]);
  assert.equal(ruleRepoName(repos[1]), "a-wt · fix");
});

test("R-downloads-021: the top row says what comes, and never counts unread rules", () => {
  const repos = [repo("a"), repo("b")];
  assert.equal(reposOn(repos, new Map([["/a", { enabled: true }]])), null);
  assert.equal(reposOn(repos, new Map([["/a", { enabled: true }], ["/b", { enabled: false }]])), 1);
  assert.equal(reposOn([], new Map()), null);
  assert.equal(byItselfWords({ auto: false, hasApps: true, on: 3 }), "off");
  assert.equal(byItselfWords({ auto: true, hasApps: true, on: 7 }), "your apps, 7 repos");
  assert.equal(byItselfWords({ auto: true, hasApps: true, on: null }), "your apps");
  assert.equal(byItselfWords({ auto: true, hasApps: true, on: 0 }), "your apps");
  assert.equal(byItselfWords({ auto: true, hasApps: false, on: 1 }), "1 repo");
  assert.equal(byItselfWords({ auto: true, hasApps: false, on: 0 }), "no repos");
  assert.equal(byItselfWords({ auto: true, hasApps: false, on: null }), "on");
});
