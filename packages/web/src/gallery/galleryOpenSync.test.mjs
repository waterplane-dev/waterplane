// The viewer follows a file regenerated at the same path. Pure; no DOM.
import test from "node:test";
import assert from "node:assert/strict";
import { newerOpenRow } from "./galleryOpenSync.ts";

const row = (relPath, mtime, repoId) => ({ relPath, mtime, repoId, size: 1, ctime: mtime });

test("a listing row at the open path with a later mtime replaces the open row", () => {
  const open = row("a.md", 10, "r1");
  const fresh = row("a.md", 20, "r1");
  assert.equal(newerOpenRow(open, [row("b.md", 99, "r1"), fresh]), fresh);
});

test("same, older, other-repo or absent rows leave the viewer alone", () => {
  const open = row("a.md", 10, "r1");
  assert.equal(newerOpenRow(open, [row("a.md", 10, "r1")]), null);
  assert.equal(newerOpenRow(open, [row("a.md", 5, "r1")]), null);
  assert.equal(newerOpenRow(open, [row("a.md", 20, "r2")]), null);
  assert.equal(newerOpenRow(open, []), null);
  assert.equal(newerOpenRow(null, [row("a.md", 20, "r1")]), null);
});

test("an unversioned open (mtime 0) picks up the listing's version", () => {
  const fresh = row("plan.md", 7, undefined);
  assert.equal(newerOpenRow(row("plan.md", 0, undefined), [fresh]), fresh);
});

test("an open row with a repoId matches listing rows without one, resolved by the context repo", () => {
  const open = row("plan.md", 10, "r1");
  const fresh = row("plan.md", 20, undefined);
  assert.equal(newerOpenRow(open, [fresh], "r1"), fresh);
  assert.equal(newerOpenRow(open, [fresh], "r2"), null);
});
