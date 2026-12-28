/**
 * The share sheet's wording and its session list.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { folderFor, shareOtherSessions, sharePictures, shareSummary, startedAt } from "./logic.ts";

test("shareSummary counts pictures, files and text by how they will be routed", () => {
  assert.equal(shareSummary({ files: [{ type: "image/png", name: "a" }, { type: "application/pdf", name: "b" }], text: "x" }), "1 picture · 1 file · text");
  assert.equal(shareSummary({ files: [{ type: "image/svg+xml", name: "a.svg" }, { type: "", name: "c.JPG" }], text: "" }), "1 picture · 1 file");
  assert.equal(shareSummary({ files: [], text: "" }), "nothing");
});

test("shareOtherSessions: live ones, without the one on screen", () => {
  const ss = [{ id: "a", running: true }, { id: "b", running: false }, { id: "c", running: true }];
  assert.deepEqual(shareOtherSessions(ss, "a").map((s) => s.id), ["c"]);
  assert.deepEqual(shareOtherSessions(ss, null).map((s) => s.id), ["a", "c"]);
});

test("sharePictures counts what the annotator could open", () => {
  assert.equal(sharePictures({ files: [{ type: "image/jpeg", name: "a" }, { type: "", name: "b.png" }, { type: "image/svg+xml", name: "c.svg" }] }), 2);
});

test("R-workspaces-004: a share into a workspace lands on the topic session, a repo only on its own folder", () => {
  assert.equal(startedAt("/d/ws", true, "/d/ws/budget"), true);
  assert.equal(startedAt("/d/ws/", true, "/d/ws/budget"), true);
  assert.equal(startedAt("/d/ws", true, "/d/ws"), true);
  assert.equal(startedAt("/d/ws", true, "/d/ws-other"), false);
  assert.equal(startedAt("/d/repo", false, "/d/repo/sub"), false);
});

const repos = [{ id: "a", worktreePath: "/Users/me/dev/shop", isPrimary: true }, { id: "b", worktreePath: "/Users/me/dev/shop/.wt/x", isPrimary: false }];

test("R-apk-033: a folder another app names is looked up in the list, or stands beside a listed repo, or is none", () => {
  assert.equal(folderFor("/Users/me/dev/shop/", repos).repo.id, "a");
  assert.equal(folderFor("/Users/me/dev/shop/src/deep", repos).cwd, "/Users/me/dev/shop", "inside a repo: that repo");
  assert.equal(folderFor("/Users/me/dev/shop/.wt/x", repos).repo.id, "b", "the nearest one");
  assert.deepEqual(folderFor("/Users/me/dev/.new/t1", repos), { cwd: "/Users/me/dev/.new/t1", repo: null });
  for (const bad of ["", "shop", "/Users/me/.ssh", "/etc", "/Users/me/devil", "/Users/me/dev/../.ssh", "/Users/me/dev/a\nb", "/Users/me/dev/a\u202eb"]) assert.equal(folderFor(bad, repos), null, bad);
  assert.equal(folderFor("/Users/me/dev/x", []), null, "no list, no folder");
  assert.equal(folderFor("/anything", [{ id: "r", worktreePath: "/repo", isPrimary: true }]), null, "a repo at the top of the disk opens nothing beside it");
});
