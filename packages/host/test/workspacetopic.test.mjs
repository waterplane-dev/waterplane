/**
 * Workspace topics, auto-commit and the per-topic outbox (R-workspaces-003, -004).
 * `scripts/e2e-workspaces.mjs` drives the launch through a real host.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorkspace } from "../dist/workspacemake.js";
import { WORKSPACE_STATE, workspaceOfCwd } from "../dist/workspace.js";
import { D, git, root } from "./wskit.mjs";
import { autoCommitWorkspace, describeAutoCommit, withWorkspaceGit } from "../dist/workspacegit.js";
import { createTopic, listTopics, releaseTopicInbox, resolveTopic, resolveWorkspaceStart, topicSlug, transportFileRef } from "../dist/workspacetopic.js";
import { countOutbox, countOutboxByTopic, deleteArtifact, discoverArtifacts, listTransport, markOutboxSeen, outboxSeenAt, resolveInTree, sweepTransport } from "../dist/files.js";
import { passiveAllows } from "../dist/passive.js";


test("R-workspaces-004: topicSlug is deterministic and model-free", () => {
  const rows = [
    ["How do I compare the best standing desks?", "compare-best-standing-desks"],
    ["Plan a trip to Lisbon in March", "plan-trip-lisbon-march"],
    ["Café Résumé überarbeiten", "cafe-resume-uberarbeiten"],
    ["日本語 の 旅行 計画", "日本語-の-旅行-計画"],
    ["Q3 budget!!! v2", "q3-budget-v2"],
    ["", "2026-12-17-topic"],
    ["the and of", "2026-12-17-topic"],
    ["a".repeat(60), "a".repeat(40)],
    ["alpha bravo charlie delta echo foxtrot", "alpha-bravo-charlie-delta"],
  ];
  for (const [text, want] of rows) assert.equal(topicSlug(text, D), want, JSON.stringify(text));
  assert.ok(topicSlug("supercalifragilisticexpialidocious wonderful words here", D).length <= 40);
});

test("R-workspaces-004: a topic is a direct subfolder; a collision gets -2, -3", async () => {
  const r = root();
  const w = await createWorkspace(r, join(r, "WS"), { git: "none" });
  const a = createTopic(w.path, "Standing desks", D);
  const b = createTopic(w.path, "Standing desks", D);
  const c = createTopic(w.path, "standing desks", D);
  assert.deepEqual([a.topic, b.topic, c.topic], ["standing-desks", "standing-desks-2", "standing-desks-3"]);
  assert.ok(existsSync(join(w.path, "standing-desks-2")));
  assert.deepEqual(listTopics(w.path).map((t) => t.name).sort(), ["standing-desks", "standing-desks-2", "standing-desks-3"]);
  // An existing topic is reused as named; anything else is a new one.
  assert.deepEqual(resolveTopic(w.path, "standing-desks-2"), { topic: "standing-desks-2", path: join(w.path, "standing-desks-2"), created: false });
  assert.equal(resolveTopic(w.path, "Fresh idea").created, true);
});

test("R-workspaces-004: typed words with separators are slugged, so an ordinary launch works and nothing lands outside the workspace", async () => {
  const r = root();
  const w = await createWorkspace(r, join(r, "WS"), { git: "none" });
  // Typed words, not names: "TCP/IP basics" is a normal thing to type, and the slug holds no separator.
  const rows = [["TCP/IP basics", "tcp-ip-basics"], ["../x", "x"], ["foo\\bar", "foo-bar"], ["/etc/x", "etc-x"], ["x/../../y", "x-y"], ["..", `${new Date().getFullYear()}`]];
  for (const [typed, slug] of rows) {
    const t = createTopic(w.path, typed, D);
    assert.ok(!("error" in t), `${typed}: ${JSON.stringify(t)}`);
    if (typed !== "..") assert.equal(t.topic, slug, typed);
    assert.equal(join(w.path, t.topic), t.path, "a direct child of the workspace");
  }
  assert.ok(!existsSync(join(r, "x")) && !existsSync(join(r, "y")) && !existsSync(join(r, "etc")));
  // Only "nothing typed" is refused.
  for (const bad of ["", "   "]) {
    assert.ok("error" in createTopic(w.path, bad), `createTopic ${JSON.stringify(bad)}`);
    assert.ok("error" in resolveTopic(w.path, bad), `resolveTopic ${JSON.stringify(bad)}`);
  }
  mkdirSync(join(r, "notws"));
  assert.ok("error" in createTopic(join(r, "notws"), "x"), "a plain folder is not a workspace");
  // The launch path the phone uses: its raw typed words reach the topic folder, never an error toast.
  const start = resolveWorkspaceStart(w.path, { topic: "Q3/Q4 plan" });
  assert.ok(!("error" in start), JSON.stringify(start));
  assert.equal(start.cwd, join(w.path, "q3-q4-plan"));
});

test("R-workspaces-004: transportFileRef(cwd, rel) is the prefix of (cwd, \"\") plus rel, which the pull catch-up relies on", async () => {
  const r = root();
  const w = await createWorkspace(r, join(r, "WS"), { git: "none", name: "Research" });
  const t = createTopic(w.path, "trip", D);
  for (const cwd of [t.path, w.path, join(r, "plain")]) {
    const prefix = transportFileRef(cwd, "").relPath;
    for (const rel of [".claude/outbox/a.md", "b.png"]) assert.equal(transportFileRef(cwd, rel).relPath, prefix + rel, cwd);
  }
  assert.deepEqual(
    (({ repoDir, repoName, relPath }) => ({ repoDir, repoName, relPath }))(transportFileRef(t.path, "x.md")),
    { repoDir: w.path, repoName: "Research", relPath: "trip/x.md" });
  assert.equal(transportFileRef(w.path, "x.md").repoDir, w.path);
});

test("R-workspaces-003: a file over 25 MB or a nested repo already staged is left out of the commit and named", async () => {
  for (const born of [true, false]) {
    const r0 = root();
    const w = await createWorkspace(r0, join(r0, "WS"), { git: "local" });
    if (!born) git(w.path, "update-ref", "-d", "HEAD");
    mkdirSync(join(w.path, "notes", "sub"), { recursive: true });
    writeFileSync(join(w.path, "notes", "a.md"), "a");
    writeFileSync(join(w.path, "notes", "big [1].bin"), Buffer.alloc(26 * 1024 * 1024));
    git(join(w.path, "notes", "sub"), "init", "-q");
    git(join(w.path, "notes", "sub"), "-c", "user.email=a@b", "-c", "user.name=a", "commit", "-q", "--allow-empty", "-m", "x");
    git(w.path, "add", "-A");
    const r = await autoCommitWorkspace(w.path, "notes", D);
    assert.equal(r.committed, true, r.reason);
    assert.deepEqual(r.skipped, ["notes/big [1].bin"]);
    assert.deepEqual(r.nested, ["notes/sub"]);
    const tree = git(w.path, "ls-tree", "-r", "--name-only", "HEAD").split("\n");
    assert.ok(tree.includes("notes/a.md"), tree.join());
    assert.ok(!tree.some((p) => p.includes("big") || p.startsWith("notes/sub")), tree.join());
    assert.equal(statSync(join(w.path, "notes", "big [1].bin")).size, 26 * 1024 * 1024, "the file itself is untouched");
  }
});

test("R-workspaces-003: an ignored big file added with -f is left out and does not stop the commit", async () => {
  const r0 = root();
  const w = await createWorkspace(r0, join(r0, "WS"), { git: "local" });
  mkdirSync(join(w.path, "notes"), { recursive: true });
  writeFileSync(join(w.path, "notes", ".gitignore"), "*.bin\n");
  writeFileSync(join(w.path, "notes", "a.md"), "a");
  writeFileSync(join(w.path, "notes", "big.bin"), Buffer.alloc(26 * 1024 * 1024));
  git(w.path, "add", "-f", "notes/big.bin");
  const r = await autoCommitWorkspace(w.path, "notes", D);
  assert.equal(r.committed, true, r.reason);
  assert.deepEqual(r.skipped, ["notes/big.bin"]);
  const tree = git(w.path, "ls-tree", "-r", "--name-only", "HEAD").split("\n");
  assert.ok(tree.includes("notes/a.md") && !tree.includes("notes/big.bin"), tree.join());
});

test("R-workspaces-003, R-workspaces-009: auto-commit is deterministic, skips files over 25 MB, and leaves git:none alone", async () => {
  const r = root();
  const w = await createWorkspace(r, join(r, "WS"), { git: "local" });
  const t = createTopic(w.path, "Notes", D);
  assert.deepEqual(workspaceOfCwd(t.path), { ws: w.path, topic: "notes" });
  writeFileSync(join(t.path, "a.md"), "hello");
  writeFileSync(join(t.path, "big.bin"), Buffer.alloc(25 * 1024 * 1024 + 1));
  const first = await autoCommitWorkspace(w.path, "notes", D);
  assert.equal(first.committed, true);
  assert.deepEqual(first.skipped, ["notes/big.bin"]);
  assert.equal(git(w.path, "log", "-1", "--format=%s"), "notes: 2026-12-17 09:05");
  assert.ok(!git(w.path, "ls-files").includes("big.bin") && git(w.path, "ls-files").includes("notes/a.md"), "the big file is not in the commit");
  const again = await autoCommitWorkspace(w.path, "notes", D);
  assert.equal(again.committed, false, "nothing changed, nothing committed");
  assert.equal(git(w.path, "rev-list", "--count", "HEAD"), "1");
  // A deletion and a repo-local identity: the commit never needs a global one.
  writeFileSync(join(t.path, "a.md"), "edited");
  assert.equal((await autoCommitWorkspace(w.path, "notes", new Date(2026, 11, 18, 0, 0))).committed, true);
  assert.equal(git(w.path, "log", "-1", "--format=%s"), "notes: 2026-12-18 00:00");
  assert.equal(git(w.path, "remote"), "");

  const n = await createWorkspace(r, join(r, "Plain"), { git: "none" });
  const nt = createTopic(n.path, "x", D);
  writeFileSync(join(nt.path, "f.txt"), "y");
  const none = await autoCommitWorkspace(n.path, "x", D);
  assert.equal(none.committed, false);
  assert.equal(existsSync(join(n.path, ".git")), false, "git:none never gets a .git");
});

test("R-workspaces-004, R-workspaces-008: a workspace's outbox is the union of its topics' outboxes, each item naming its topic", async () => {
  const r = root();
  const w = await createWorkspace(r, join(r, "WS"), { git: "none" });
  const a = createTopic(w.path, "alpha", D);
  const b = createTopic(w.path, "beta", D);
  for (const [t, f] of [[a, "one.png"], [b, "two.pdf"], [b, "three.md"]]) {
    mkdirSync(join(t.path, ".claude", "outbox"), { recursive: true });
    writeFileSync(join(t.path, ".claude", "outbox", f), "x");
  }
  writeFileSync(join(a.path, "plain.png"), "x"); // not in an outbox: never listed
  const { files } = discoverArtifacts(w.path, { scope: "outbox" });
  const seen = Object.fromEntries(files.map((f) => [f.name, f.topic]));
  assert.deepEqual(seen, { "one.png": "alpha", "two.pdf": "beta", "three.md": "beta" });
  assert.ok(files.every((f) => f.relPath.startsWith(`${f.topic}/.claude/outbox/`)));
  assert.equal(countOutbox(w.path), 3, "the badge counts what the gallery lists");
  assert.equal(countOutbox(w.path, "alpha"), 1, "a topic row counts its own outbox");
  assert.equal(countOutbox(w.path, "beta"), 2);
  assert.deepEqual(Object.fromEntries(countOutboxByTopic(w.path)), { alpha: 1, beta: 2 }, "one walk, the same numbers");
  const past = new Date(Date.now() - 60_000);
  for (const t of [a, b]) for (const f of ["one.png", "two.pdf", "three.md"]) {
    try { utimesSync(join(t.path, ".claude", "outbox", f), past, past); } catch { /* not in this topic */ }
  }
  markOutboxSeen(w.path);
  assert.equal(countOutbox(w.path), 0, "opening the gallery stamps every topic's outbox");
  assert.equal(countOutbox(w.path, "alpha"), 0, "a topic row is read against the workspace's mark, so it clears too");
  assert.equal(countOutbox(w.path, "beta"), 0);
  // A symlinked outbox leaving the topic is not followed.
  const c = createTopic(w.path, "gamma", D);
  mkdirSync(join(c.path, ".claude"), { recursive: true });
  const elsewhere = mkdtempSync(join(tmpdir(), "waterplane-out-"));
  writeFileSync(join(elsewhere, "secret.png"), "x");
  symlinkSync(elsewhere, join(c.path, ".claude", "outbox"));
  assert.ok(!discoverArtifacts(w.path, { scope: "outbox" }).files.some((f) => f.name === "secret.png"));
  assert.equal(readFileSync(join(a.path, ".claude", "outbox", "one.png"), "utf8"), "x", "the topic's own outbox file is still there, untouched");
});

test("R-workspaces-004: a topic made after the last look does not drag the badge's edge back to zero", async () => {
  const r = root();
  const ws = await createWorkspace(r, join(r, "WS"), { git: "none" });
  const a = createTopic(ws.path, "alpha", D);
  mkdirSync(join(a.path, ".claude", "outbox"), { recursive: true });
  writeFileSync(join(a.path, ".claude", "outbox", "old.md"), "x");
  const past = new Date(Date.now() - 60_000);
  utimesSync(join(a.path, ".claude", "outbox", "old.md"), past, past);
  markOutboxSeen(ws.path);
  const b = createTopic(ws.path, "beta", D); // no outbox, so no stamp, when the person looked
  mkdirSync(join(b.path, ".claude", "outbox"), { recursive: true });
  writeFileSync(join(b.path, ".claude", "outbox", "new.md"), "x");
  const later = new Date(Date.now() + 2000);
  utimesSync(join(b.path, ".claude", "outbox", "new.md"), later, later);
  assert.equal(countOutbox(ws.path), 1);
  const edge = outboxSeenAt(ws.path);
  assert.ok(edge > 0, "the edge is the one mark, not 0");
  const cut = discoverArtifacts(ws.path, { scope: "outbox" }).files.filter((f) => f.mtime > edge);
  assert.deepEqual(cut.map((f) => f.name), ["new.md"], "the cut shows exactly what was counted");
  utimesSync(join(b.path, ".claude", "outbox", "new.md"), past, past);
  markOutboxSeen(ws.path);
  assert.equal(countOutbox(ws.path), 0);
});

test("a workspace's seen mark that is a link is never written through", async () => {
  const r = root();
  const ws = await createWorkspace(r, join(r, "WS"), { git: "none" });
  markOutboxSeen(ws.path);
  const state = join(ws.path, WORKSPACE_STATE);
  writeFileSync(join(ws.path, "notes.md"), "keep");
  rmSync(join(state, ".outbox-seen"), { force: true });
  symlinkSync(join(ws.path, "notes.md"), join(state, ".outbox-seen"));
  markOutboxSeen(ws.path);
  assert.equal(readFileSync(join(ws.path, "notes.md"), "utf8"), "keep");
});

test("R-workspaces-003: every git writer in a workspace runs one at a time, a failure never blocks the next", async () => {
  const r = root();
  const w = await createWorkspace(r, join(r, "WS"), { git: "local" });
  const order = [];
  const slow = withWorkspaceGit(w.path, async () => { order.push("a:start"); await new Promise((ok) => setTimeout(ok, 40)); order.push("a:end"); });
  const boom = withWorkspaceGit(w.path, async () => { order.push("b"); throw new Error("x"); });
  const last = withWorkspaceGit(w.path, async () => { order.push("c"); return 7; });
  await assert.rejects(boom);
  assert.equal(await last, 7);
  await slow;
  assert.deepEqual(order, ["a:start", "a:end", "b", "c"]);
  // the promote and the session-end commit share the one queue
  writeFileSync(join(w.path, "n.md"), "x");
  const [c1] = await Promise.all([autoCommitWorkspace(w.path, "n", D), withWorkspaceGit(w.path, async () => order.push("d"))]);
  assert.equal(c1.committed, true);
});

test("a repo's outbox is unchanged by the workspace reader", () => {
  const r = root();
  mkdirSync(join(r, ".claude", "outbox"), { recursive: true });
  writeFileSync(join(r, ".claude", "outbox", "p.png"), "x");
  const { files } = discoverArtifacts(r, { scope: "outbox" });
  assert.deepEqual(files.map((f) => [f.relPath, f.topic]), [[".claude/outbox/p.png", undefined]]);
  assert.equal(countOutbox(r), 1);
});

test("the topic routes are refused to a passive (kids') token", () => {
  for (const [m, p] of [["GET", "/api/workspace/topics"], ["POST", "/api/workspace/topic"]]) {
    assert.equal(passiveAllows(m, p, new URLSearchParams(), () => true), false, `${m} ${p}`);
  }
});

test("R-workspaces-003, R-workspaces-009: a repo of its own inside a workspace is left out and named; the rest is still committed", async () => {
  const r = root();
  const w = await createWorkspace(r, join(r, "WS"), { git: "local" });
  const a = createTopic(w.path, "tax-notes", D), b = createTopic(w.path, "try-library", D);
  git(b.path, "init", "-q"); writeFileSync(join(b.path, "x.js"), "1"); // no commit: `git add` alone would exit 128
  writeFileSync(join(a.path, "n.md"), "n");
  const res = await autoCommitWorkspace(w.path, "tax-notes", D);
  assert.equal(res.committed, true, res.reason);
  assert.deepEqual(res.nested, ["try-library"]);
  assert.ok(git(w.path, "ls-files").includes("tax-notes/n.md") && !git(w.path, "ls-files").includes("try-library"));
  assert.match(describeAutoCommit(res, "tax-notes"), /left out \(a git repo of its own\): try-library/);
  assert.equal(describeAutoCommit({ committed: false, skipped: [], reason: "nothing changed" }, "x"), null, "a quiet no-op says nothing");
  assert.match(describeAutoCommit({ committed: false, skipped: [], reason: "git failed: boom" }, "x"), /not committed: git failed: boom/, "a failure is never silent");
});

test("R-workspaces-003, R-workspaces-009: a git:none folder the person later git-inits, or one with a remote, is never committed in", async () => {
  const r = root();
  const none = await createWorkspace(r, join(r, "Notes"), { git: "none" });
  git(none.path, "init", "-q"); git(none.path, "config", "user.name", "me"); git(none.path, "config", "user.email", "me@x");
  writeFileSync(join(none.path, "f.md"), "x");
  const a = await autoCommitWorkspace(none.path, null, D);
  assert.equal(a.committed, false);
  assert.throws(() => git(none.path, "log", "-1"), "no commit was made behind the person's back");
  const loc = await createWorkspace(r, join(r, "L"), { git: "local" });
  git(loc.path, "remote", "add", "origin", "https://example.invalid/x.git");
  writeFileSync(join(loc.path, "f.md"), "x");
  const b = await autoCommitWorkspace(loc.path, null, D);
  assert.equal(b.committed, false);
  assert.match(b.reason, /remote/);
});

test("R-workspaces-004: the workspace root's own outbox is listed, counted and deletable, and so is every topic's", async () => {
  const r = root();
  const w = await createWorkspace(r, join(r, "WS"), { git: "none" });
  const t = createTopic(w.path, "tax-research", D);
  mkdirSync(join(w.path, ".claude", "outbox"), { recursive: true });
  mkdirSync(join(t.path, ".claude", "outbox"), { recursive: true });
  writeFileSync(join(w.path, ".claude", "outbox", "root.md"), "r");
  writeFileSync(join(t.path, ".claude", "outbox", "a.md"), "a");
  const { files } = discoverArtifacts(w.path, { scope: "outbox" });
  assert.deepEqual(files.map((f) => f.relPath).sort(), [".claude/outbox/root.md", "tax-research/.claude/outbox/a.md"]);
  assert.equal(countOutbox(w.path), 2);
  const swept = listTransport(w.path, "outbox").map((f) => f.relPath).sort();
  assert.deepEqual(swept, [".claude/outbox/root.md", "tax-research/.claude/outbox/a.md"], "the bulk sweep sees the topic too");
  assert.equal(deleteArtifact(w.path, "tax-research/.claude/outbox/a.md"), true);
  const out = sweepTransport(w.path, [".claude/outbox/root.md"]);
  assert.deepEqual([out.deleted, out.failed], [1, []]);
  assert.equal(deleteArtifact(w.path, "tax-research/notes.md"), false, "only transport folders are deletable");
});

test("R-workspaces-001, R-workspaces-008: a topic reads the phone's upload at `.claude/inbox/<name>`, before and during its session", async () => {
  const r = root();
  const w = await createWorkspace(r, join(r, "WS"), { git: "local" });
  writeFileSync(join(w.path, ".gitignore"), ".claude/\n");
  mkdirSync(join(w.path, ".claude", "inbox"), { recursive: true });
  writeFileSync(join(w.path, ".claude", "inbox", "x.jpg"), "img");   // the phone uploaded to the workspace target first
  const start = resolveWorkspaceStart(w.path, { topic: "Tax research", model: "m" });
  assert.equal(start.cwd, join(w.path, "tax-research"));
  assert.deepEqual(start.launch, { model: "m" }, "the topic never rides on into the stored launch");
  assert.equal(readFileSync(join(start.cwd, ".claude", "inbox", "x.jpg"), "utf8"), "img", "the path the prompt names resolves from the topic");
  assert.ok(existsSync(join(start.cwd, ".claude/inbox/x.jpg")));
  writeFileSync(join(w.path, ".claude", "inbox", "y.jpg"), "later");   // a later prompt's attachment
  assert.ok(existsSync(join(start.cwd, ".claude/inbox/y.jpg")));
  assert.ok(!discoverArtifacts(w.path, { scope: "repo" }).files.some((f) => f.relPath.startsWith("tax-research/.claude/inbox")), "listed once, not once per topic");
  resolveTopic(w.path, "tax-research"); // an existing topic gets the link too, idempotently
  // a root start with no topic stays at the root; a non-workspace never resolves a topic
  assert.deepEqual(resolveWorkspaceStart(w.path, undefined), { cwd: w.path, launch: undefined });
  assert.deepEqual(resolveWorkspaceStart(join(r, "elsewhere"), { topic: "x" }), { cwd: join(r, "elsewhere"), launch: undefined });
  assert.ok("error" in resolveWorkspaceStart(w.path, { topic: "  " }), "nothing typed is refused");
  releaseTopicInbox(start.cwd);
  assert.equal(existsSync(join(start.cwd, ".claude", "inbox")), false, "a promoted topic's link is removed");
  assert.equal(lstatSync(join(w.path, ".claude", "inbox", "x.jpg")).isFile(), true, "the workspace's own files stay");
});
