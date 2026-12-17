/**
 * "Make it a repo", host half (R-workspaces-005): the first commit keeps out what the workspace kept
 * out of its own history (files over 25 MB, repos of their own), a workspace with a remote is never
 * committed in, and no exported GIT_DIR aims the writes at another repo. `scripts/e2e-workspaces-promote.mjs`
 * drives the route.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createWorkspace } from "../dist/workspacemake.js";
import { createTopic } from "../dist/workspacetopic.js";
import { promoteTopic } from "../dist/workspacepromote.js";
import { D, git, root } from "./wskit.mjs";

async function setup(files) {
  const r = root();
  const w = await createWorkspace(r, join(r, "WS"), { git: "local" });
  const t = createTopic(w.path, "Big idea", D);
  for (const [name, body] of Object.entries(files)) writeFileSync(join(t.path, name), body);
  git(w.path, "add", "-A"); git(w.path, "commit", "-q", "-m", "seed");
  return { r, ws: w.path, topic: t.topic };
}

test("R-workspaces-005, R-workspaces-010: the new repo's first commit leaves out files over 25 MB and names them", async () => {
  const s = await setup({ "a.md": "hello" });
  writeFileSync(join(s.ws, s.topic, "big.bin"), Buffer.alloc(25 * 1024 * 1024 + 1));
  const rec = await promoteTopic(s.r, s.ws, s.topic, "bigidea", []);
  assert.ok(!("error" in rec), JSON.stringify(rec));
  const tracked = git(rec.path, "ls-files");
  assert.ok(tracked.includes("a.md") && !tracked.includes("big.bin"), tracked);
  assert.match(rec.warning, /Left out of the first commit.*big\.bin/);
  assert.ok(existsSync(join(rec.path, "big.bin")), "the file itself is untouched");
  assert.equal(git(rec.path, "log", "-1", "--format=%s"), `start: ${s.topic}`);
});

test("R-workspaces-005: a workspace with a remote is never committed in, as the session-end commit never is", async () => {
  const s = await setup({ "a.md": "hello" });
  git(s.ws, "remote", "add", "origin", "https://example.invalid/notes.git");
  const before = git(s.ws, "rev-list", "--count", "HEAD");
  const rec = await promoteTopic(s.r, s.ws, s.topic, "bigidea", []);
  assert.ok(!("error" in rec), JSON.stringify(rec));
  assert.equal(git(s.ws, "rev-list", "--count", "HEAD"), before, "no `moved out:` commit in a workspace that has a remote");
  assert.match(rec.warning, /git remote/);
});

test("R-workspaces-005, R-workspaces-010: the workspace drops the moved topic with one commit and an exported GIT_DIR changes nothing", async () => {
  const s = await setup({ "a.md": "hello" });
  const other = root(); git(other, "init", "-q", "-b", "main");
  const was = { d: process.env.GIT_DIR, w: process.env.GIT_WORK_TREE };
  process.env.GIT_DIR = join(other, ".git"); process.env.GIT_WORK_TREE = other;
  let rec;
  try { rec = await promoteTopic(s.r, s.ws, s.topic, "bigidea", []); } finally {
    for (const [k, v] of [["GIT_DIR", was.d], ["GIT_WORK_TREE", was.w]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  assert.ok(!("error" in rec), JSON.stringify(rec));
  assert.equal(git(s.ws, "log", "-1", "--format=%s"), `moved out: ${s.topic}`);
  assert.equal(git(s.ws, "ls-files"), ".gitignore", "the workspace no longer tracks the topic");
  assert.ok(existsSync(join(rec.path, ".git")));
  mkdirSync(join(other, "x")); // keep `other` referenced: its history was never written to
  assert.throws(() => git(other, "log", "-1"), /does not have any commits|bad default revision|unknown revision/);
});
