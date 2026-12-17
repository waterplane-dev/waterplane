/**
 * Workspaces, host half (R-workspaces-001, R-workspaces-003): a marked folder is ONE target with or
 * without git, its topic subfolders are never repos, the default is created once and never over
 * someone's files, and git in it is local-only. `scripts/e2e-workspaces.mjs` reads it through a host.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { discoverTargets, plainFolders } from "../dist/repos.js";
import { cleanTabTitle, MAX_TAB_CHARS } from "@waterplane/shared";
import { resolveWorkspaceStart } from "../dist/workspacetopic.js";
import { fitTabName, workspaceTabName, isWorkspace, readWorkspaceMarker, workspaceGit } from "../dist/workspace.js";
import { BELOW_LIMITS, createWorkspace, holdsRepoBelow } from "../dist/workspacemake.js";
import { ensureDefaultWorkspace, startDefaultWorkspace } from "../dist/workspacedefault.js";
import { passiveAllows } from "../dist/passive.js";
import { SetupPrefsStore, setSetupPrefsStore } from "../dist/setupprefs.js";
import { git, root, withKnob } from "./wskit.mjs";


test("R-workspaces-003: the default workspace is a local git folder with no remote and a repo-local identity", async () => {
  const r = root();
  const w = await withKnob(undefined, () => ensureDefaultWorkspace(r));
  assert.equal(w.created, true);
  assert.equal(w.path, join(r, "Workspace"));
  assert.ok(isWorkspace(w.path) && workspaceGit(w.path));
  assert.equal(git(w.path, "symbolic-ref", "--short", "HEAD"), "main");
  assert.equal(git(w.path, "config", "--local", "user.name"), "waterplane");
  assert.equal(git(w.path, "remote"), "", "no remote is ever added");
  assert.match(readFileSync(join(w.path, ".gitignore"), "utf8"), /^\.claude\/$/m);
});

test("R-workspaces-001: the default is created once; a second boot finds it", async () => {
  const r = root();
  await withKnob(undefined, async () => {
    const a = await ensureDefaultWorkspace(r);
    const b = await ensureDefaultWorkspace(r);
    assert.equal(b.created, false);
    assert.equal(b.path, a.path);
  });
});

test("R-workspaces-001, R-workspaces-014: a non-empty unmarked Workspace folder is never overwritten; the next name is used", async () => {
  const r = root();
  mkdirSync(join(r, "Workspace"));
  writeFileSync(join(r, "Workspace", "mine.txt"), "keep");
  await withKnob(undefined, async () => {
    const a = await ensureDefaultWorkspace(r);
    assert.equal(a.path, join(r, "Workspace-2"));
    assert.equal(isWorkspace(join(r, "Workspace")), false);
    assert.equal(readFileSync(join(r, "Workspace", "mine.txt"), "utf8"), "keep");
    assert.equal((await ensureDefaultWorkspace(r)).path, a.path, "found again, not a -3");
  });
});

test("R-workspaces-001: the folder knob must resolve inside a root", async () => {
  const r = root();
  const out = root();
  await withKnob(out, async () => {
    const a = await ensureDefaultWorkspace(r);
    assert.ok("error" in a);
    assert.equal(existsSync(join(out, ".claude")), false);
  });
  await withKnob(join(r, "Notes"), async () => {
    assert.equal((await ensureDefaultWorkspace(r)).path, join(r, "Notes"));
  });
});

test("R-workspaces-001, R-workspaces-014: the marker beats .git; a non-git workspace is listed; topics are never repos", async () => {
  const r = root();
  const g = await createWorkspace(r, join(r, "WithGit"), { git: "local" });
  const n = await createWorkspace(r, join(r, "Plain"), { git: "none" });
  assert.equal(g.git, true);
  assert.equal(n.git, false);
  assert.equal(existsSync(join(n.path, ".git")), false);
  // A topic that is itself a repo, inside a workspace, must not become a second target.
  mkdirSync(join(g.path, "topic-repo"));
  git(join(g.path, "topic-repo"), "init", "-q");
  mkdirSync(join(n.path, "a-topic"));
  mkdirSync(join(r, "real"));
  git(join(r, "real"), "init", "-q");
  const ts = await discoverTargets(r);
  const byName = Object.fromEntries(ts.map((t) => [t.repoName, t]));
  assert.deepEqual(Object.keys(byName).sort(), ["Plain", "WithGit", "real"], "one target per workspace, none per topic");
  assert.equal(byName.WithGit.kind, "workspace");
  assert.equal(byName.WithGit.git, true);
  assert.equal(byName.Plain.kind, "workspace");
  assert.equal(byName.Plain.git, false);
  assert.equal(byName.real.kind, undefined, "a repo carries no kind");
  assert.equal(ts.filter((t) => t.kind === "workspace" && t.hasOrigin !== undefined).length, 0);
});

test("R-workspaces-001: plain-folder listing skips a workspace, even one the last scan has not seen", async () => {
  const r = root();
  await createWorkspace(r, join(r, "Plain"), { git: "none" });
  mkdirSync(join(r, "dragged"));
  const folders = await plainFolders(r, []);
  assert.deepEqual(folders.map((f) => f.name), ["dragged"]);
});

test("R-workspaces-003, R-workspaces-014: a folder that is already a git repo is refused, never marked; escapes are refused", async () => {
  const r = root();
  mkdirSync(join(r, "repo"));
  git(join(r, "repo"), "init", "-q");
  assert.ok("error" in await createWorkspace(r, join(r, "repo"), { git: "none" }));
  assert.equal(isWorkspace(join(r, "repo")), false);
  assert.ok("error" in await createWorkspace(r, join(root(), "x"), { git: "local" }), "outside the root");
  assert.ok("error" in await createWorkspace(r, r, { git: "local" }), "the root itself");
});

test("a passive (kids') token is refused the workspace route", () => {
  assert.equal(passiveAllows("POST", "/api/workspace/add", new URLSearchParams(), () => true), false);
});

test("R-workspaces-001, R-workspaces-014: a folder that holds repos, or lies inside one, is never marked", async () => {
  const r = root();
  // (a) a group folder of repos: marking it would hide both repos from the list.
  for (const n of ["alpha", "beta"]) { mkdirSync(join(r, "clients", n), { recursive: true }); git(join(r, "clients", n), "init", "-q"); }
  const above = await createWorkspace(r, join(r, "clients"), { git: "local" });
  assert.match(above.error, /holds repos/);
  assert.equal(existsSync(join(r, "clients", ".git")) || existsSync(join(r, "clients", ".claude")), false, "nothing was written");
  assert.deepEqual((await discoverTargets(r)).map((t) => t.repoName).sort(), ["alpha", "beta"], "both repos are still listed");
  // (b) a folder inside a repo: its .git would break the person's own `git add -A`.
  mkdirSync(join(r, "app", "docs"), { recursive: true }); git(join(r, "app"), "init", "-q");
  const inside = await createWorkspace(r, join(r, "app", "docs"), { git: "local" });
  assert.match(inside.error, /inside a repo/);
  assert.equal(existsSync(join(r, "app", "docs", ".git")), false);
  // inside another workspace is the same refusal
  const ws = await createWorkspace(r, join(r, "WS"), { git: "none" });
  assert.match((await createWorkspace(r, join(ws.path, "sub"), { git: "none" })).error, /inside a repo or a workspace/);
  // a root that is itself a repo cannot hold a workspace either
  const rr = root(); git(rr, "init", "-q");
  assert.match((await createWorkspace(rr, join(rr, "Workspace"), { git: "local" })).error, /inside a repo/);
});

test("R-workspaces-001: reading a marker never moves a file aside; a broken one is simply not a workspace", async () => {
  const r = root();
  const w = await createWorkspace(r, join(r, "WS"), { git: "none" });
  const mark = join(w.path, ".claude", "workspace.json");
  writeFileSync(mark, '{"v":1,"name":"WS",}'); // a hand edit with a trailing comma
  assert.equal(readWorkspaceMarker(w.path), null);
  await discoverTargets(r);
  assert.deepEqual(readdirSync(join(w.path, ".claude")), ["workspace.json"], "no *.corrupt-* sibling");
  assert.equal(readFileSync(mark, "utf8"), '{"v":1,"name":"WS",}', "the bytes are untouched");
  // another tool's file in somebody's repo: an array, then JSONC
  mkdirSync(join(r, "repo", ".claude"), { recursive: true }); git(join(r, "repo"), "init", "-q");
  for (const body of ["[1,2]", "// c\n{}"]) {
    writeFileSync(join(r, "repo", ".claude", "workspace.json"), body);
    assert.equal(readWorkspaceMarker(join(r, "repo")), null);
    assert.deepEqual(readdirSync(join(r, "repo", ".claude")), ["workspace.json"]);
  }
});

test("R-workspaces-003: the marker's git choice is what counts, not a stray .git", async () => {
  const r = root();
  const none = await createWorkspace(r, join(r, "Notes"), { git: "none" });
  assert.equal(workspaceGit(none.path), false);
  git(none.path, "init", "-q"); // the person's own git, later
  assert.equal(workspaceGit(none.path), false, "a git:none folder with a .git is still not ours to commit in");
  const local = await createWorkspace(r, join(r, "L"), { git: "local" });
  assert.equal(workspaceGit(local.path), true);
});

test("R-workspaces-001: a large folder with no repo in it is still made a workspace; only past the limits is it refused in words", async () => {
  const r = root();
  for (let i = 0; i < 1600; i++) mkdirSync(join(r, "Docs", `d${i}`), { recursive: true }); // past the old 1500 cap
  assert.equal(BELOW_LIMITS.maxDirs > 1600, true);
  const ok = await createWorkspace(r, join(r, "Docs"), { git: "none" });
  assert.ok(!("error" in ok), JSON.stringify(ok));
  // a tight limit refuses in words, and nothing is written
  for (let i = 0; i < 30; i++) mkdirSync(join(r, "Big", `d${i}`), { recursive: true });
  const res = await createWorkspace(r, join(r, "Big"), { git: "none", limits: { maxDirs: 10, maxMs: 8000 } });
  assert.match(res.error, /too many subfolders/);
  assert.equal(isWorkspace(join(r, "Big")), false, "nothing was written");
  // the time limit counts too (a slow filesystem): a clock that jumps past it
  let t = 0;
  assert.equal(await holdsRepoBelow(join(r, "Big"), { maxDirs: 1e9, maxMs: 100 }, () => (t += 60)), "too-big");
});

test("R-workspaces-001: a repo or a marker below a folder is found at depth, and a folder with none says none", async () => {
  const r = root();
  mkdirSync(join(r, "A", "b", "c", ".git"), { recursive: true });
  mkdirSync(join(r, "Empty", "x"), { recursive: true });
  assert.equal(await holdsRepoBelow(join(r, "A")), "found");
  assert.equal(await holdsRepoBelow(join(r, "Empty")), "none");
  assert.match((await createWorkspace(r, join(r, "A"), { git: "none" })).error, /holds repos/);
});

test("R-workspaces-001: a failed set-up rolls back, so the next try meets the folder as it was", async () => {
  const r = root();
  mkdirSync(join(r, "Mine"));
  // git: "local" cannot init when .git is a FILE the init refuses: simulate with a read-only parent is flaky, so
  // fail the init by pointing PATH at nothing for this one call.
  const was = process.env.PATH;
  process.env.PATH = "/nonexistent";
  let res;
  try { res = await createWorkspace(r, join(r, "Mine"), { git: "local" }); } finally { process.env.PATH = was; }
  assert.match(res.error, /Could not set up the workspace/);
  assert.equal(isWorkspace(join(r, "Mine")), false, "no marker left behind");
  const again = await createWorkspace(r, join(r, "Mine"), { git: "local" });
  assert.ok(!("error" in again), JSON.stringify(again));
  const fresh = await (async () => { process.env.PATH = "/nonexistent"; try { return await createWorkspace(r, join(r, "New"), { git: "local" }); } finally { process.env.PATH = was; } })();
  assert.ok("error" in fresh);
  assert.equal(existsSync(join(r, "New")), false, "a folder this call made is removed again");
});

test("R-workspaces-003: workspace git is never aimed at another repo by an exported GIT_DIR", async () => {
  const other = root();
  git(other, "init", "-q", "-b", "main");
  const r = root();
  const was = { d: process.env.GIT_DIR, w: process.env.GIT_WORK_TREE };
  process.env.GIT_DIR = join(other, ".git"); process.env.GIT_WORK_TREE = other;
  let w;
  try { w = await createWorkspace(r, join(r, "WS"), { git: "local" }); } finally {
    for (const [k, v] of [["GIT_DIR", was.d], ["GIT_WORK_TREE", was.w]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  assert.ok(!("error" in w), JSON.stringify(w));
  assert.ok(existsSync(join(w.path, ".git")), "the workspace got its own .git");
  assert.equal(git(w.path, "config", "user.email"), "waterplane@localhost");
  let theirs = "";
  try { theirs = execFileSync("git", ["config", "--local", "--get", "user.email"], { cwd: other, encoding: "utf8" }).trim(); } catch { /* unset: exit 1 */ }
  assert.equal(theirs.includes("waterplane"), false, "the other repo's identity was not written");
});

test("R-workspaces-001: the default workspace's once-ever record is a catalogued state file, written as JSON", async () => {
  const { DEFAULT_WORKSPACE_FILE } = await import("../dist/workspace.js");
  const { readFileSync: rf } = await import("node:fs");
  const store = rf(new URL("../src/hoststore.ts", import.meta.url), "utf8");
  assert.ok(store.includes("DEFAULT_WORKSPACE_FILE"), "hoststore.ts LIVE_FILES names it");
  assert.equal(DEFAULT_WORKSPACE_FILE, "default-workspace.json");
  const r = root(); const done = join(root(), DEFAULT_WORKSPACE_FILE);
  process.env.WATERPLANE_WORKSPACE_DEFAULT = "1";
  await withKnob(undefined, async () => { await startDefaultWorkspace(r, done); });
  const rec = JSON.parse(readFileSync(done, "utf8"));
  assert.equal(rec.v, 1); assert.equal(rec.path, join(r, "Workspace"));
});

test("R-workspaces-007: a workspace or topic name the tab strip would refuse is clipped, never handed to the summary call", async () => {
  const r = root();
  const slug = "international-conference-travel"; // 31 characters, one hyphenated word
  assert.equal(cleanTabTitle(slug), undefined, "the premise: cleanTabTitle refuses it");
  for (const name of [slug, "x".repeat(40), "MyVeryLongResearchWorkspaceFolderName", "...", "a…b"]) {
    const fit = fitTabName(name);
    assert.ok(fit && fit.length <= MAX_TAB_CHARS, name);
    assert.equal(cleanTabTitle(fit), fit, `${name}: reads back unchanged after a restart`);
  }
  assert.equal(fitTabName(slug), "international-conference", "cut at a hyphen");
  assert.equal(fitTabName("Trip plan"), "Trip plan", "a name that fits is left alone");
  const w = await createWorkspace(r, join(r, "WS"), { git: "none", name: "MyVeryLongResearchWorkspaceFolderName" });
  assert.ok(workspaceTabName(w.path));
  mkdirSync(join(w.path, slug));
  assert.equal(workspaceTabName(join(w.path, slug)), "international-conference");
  const start = resolveWorkspaceStart(w.path, { topic: slug });
  assert.equal(cleanTabTitle(start.topicTab), start.topicTab, "the preset a route hands a session fits too");
});

test("R-workspaces-003: a marker that does not say git:local reads as none, so the person's own repo is never committed in", async () => {
  const r = root();
  mkdirSync(join(r, "Mine", ".claude"), { recursive: true }); git(join(r, "Mine"), "init", "-q");
  for (const body of ['{"v":1,"name":"Mine"}', '{"v":1,"name":"Mine","git":false}', '{"v":1,"name":"Mine","git":"off"}']) {
    writeFileSync(join(r, "Mine", ".claude", "workspace.json"), body);
    assert.equal(readWorkspaceMarker(join(r, "Mine")).git, "none", body);
    assert.equal(workspaceGit(join(r, "Mine")), false, body);
  }
  writeFileSync(join(r, "Mine", ".claude", "workspace.json"), '{"v":1,"name":"Mine","git":"local"}');
  assert.equal(workspaceGit(join(r, "Mine")), true, "an explicit local still is");
});

test("R-workspaces-001: the default is made once, ever: deleting or renaming it does not bring a new one back", async () => {
  const r = root(); const done = join(root(), "default-workspace.json");
  process.env.WATERPLANE_WORKSPACE_DEFAULT = "1"; // the suite switches it off (lib-brand); this test is about it
  await withKnob(undefined, async () => {
    await startDefaultWorkspace(r, done);
    assert.ok(isWorkspace(join(r, "Workspace")));
    const { renameSync } = await import("node:fs");
    renameSync(join(r, "Workspace"), join(r, "Notes"));
    await startDefaultWorkspace(r, done);
    assert.equal(existsSync(join(r, "Workspace")), false, "a second boot does not recreate it");
    // a person who already has a workspace of their own gets no extra one on a fresh machine state
    const r2 = root(); await createWorkspace(r2, join(r2, "Mine"), { git: "none" });
    await startDefaultWorkspace(r2, join(root(), "d.json"));
    assert.equal(existsSync(join(r2, "Workspace")), false);
  });
});

test("R-workspaces-002: a workspace is never listed with setupUnseen, a code repo beside it still is", async () => {
  const r = root();
  await createWorkspace(r, join(r, "Mine"), { git: "local" });
  const app = join(r, "app");
  mkdirSync(app);
  git(app, "init", "-q");
  setSetupPrefsStore(new SetupPrefsStore(root()));
  try {
    const by = Object.fromEntries((await discoverTargets(r)).map((t) => [t.kind ?? "repo", t.setupUnseen]));
    assert.equal(by.workspace, undefined, "a workspace has no set-up page to be unseen");
    assert.equal(by.repo, true);
  } finally { setSetupPrefsStore(null); }
});
