/**
 * `api.recentWork` (plugin API 2.26): the turns of a session log, the log reader's bounds, and commits and notes of a repo.
 * Logs are generated in a private Claude config dir, the repo is a real one in a temp dir.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { closeSync, mkdirSync, mkdtempSync, openSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = (p) => { const d = realpathSync(mkdtempSync(join(tmpdir(), p))); after(() => rmSync(d, { recursive: true, force: true })); return d; };
process.env.CLAUDE_CONFIG_DIR = tmp("wp-rw-claude-");
const { turnsOfLog, openerOf } = await import("../dist/recentwork/turnlog.js");
const { recentWork, projectsOf, NOTE_DIRS } = await import("../dist/recentwork.js");
const { repoScope } = await import("../dist/plugins/pluginapi.js");
const { claudeProjectDir } = await import("../dist/claudeconfig.js");

const T0 = Date.parse("2026-12-25T10:00:00Z");
const iso = (min) => new Date(T0 + min * 60_000).toISOString();
let n = 0;
const rec = (min, o) => ({ uuid: `u${++n}`, timestamp: iso(min), entrypoint: "cli", ...o });
const user = (min, text, o = {}) => rec(min, { type: "user", message: { role: "user", content: text }, ...o });
const says = (min, text) => rec(min, { type: "assistant", message: { model: "m", content: [{ type: "text", text }] } });
const tool = (min) => rec(min, { type: "assistant", message: { model: "m", content: [{ type: "tool_use", id: "t1", name: "Bash", input: {} }] } });
const result = (min) => rec(min, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "<task-notification> is only text here" }] } });
const queued = (min, prompt) => rec(min, { type: "attachment", attachment: { type: "queued_command", prompt } });
const write = (dir, name, rows) => { mkdirSync(dir, { recursive: true }); const p = join(dir, name); writeFileSync(p, rows.map((r) => JSON.stringify(r)).join("\n") + "\n"); return p; };
const span = { from: T0 - 60_000, to: T0 + 600 * 60_000 };
const logs = tmp("wp-rw-logs-");
const turns = (rows, o = {}) => turnsOfLog(write(logs, `${++n}.jsonl`, rows), "c1", { ...span, ...o });
const brief = (list) => list.map((t) => [t.ask, t.answer, t.byPerson]);

test("an answer is the text after the last tool call; a turn without one is no finished turn", async () => {
  const out = await turns([
    user(0, "build it<system-reminder>\nsecret plumbing\n</system-reminder>"), says(1, "I will look first."), tool(2), result(3), says(4, "Built."), says(5, "It holds."),
    user(6, "and now?"), says(7, "Checking."), tool(8), result(9),
    user(10, "stop"), says(11, "Stopped."),
  ]);
  assert.deepEqual(brief(out), [["build it", "Built.\n\nIt holds.", true], ["stop", "Stopped.", true]]);
  assert.deepEqual([out[0].sessionId, out[0].at], ["c1", T0 + 5 * 60_000]);
});

test("who opened a turn: background reports and other sessions are not the person", async () => {
  const out = await turns([
    user(0, "start three agents"), tool(1), says(2, "They run."),
    user(3, "<task-notification>\n<status>completed</status>\n</task-notification>", { origin: { kind: "task-notification" } }), says(4, "The first is back."),
    user(5, "Another Claude session sent a message: hi", { isMeta: true, origin: { kind: "peer", from: "x" } }), says(6, "Told it."),
    user(7, "<command-message>review</command-message>\n<command-name>/review</command-name>\n<command-args>all</command-args>"), says(8, "Reviewed."),
  ]);
  assert.deepEqual(out.map((t) => t.byPerson), [true, false, false, true]);
  assert.equal(out[0].answer, "They run.", "a later report does not replace the answer the person got");
  assert.equal(out[3].ask, "/review all");
  assert.equal(openerOf(result(1)), null);
});

test("what comes in while a turn works belongs to it, and a compaction opens nothing", async () => {
  const out = await turns([
    user(0, "fix the box"), tool(1), result(2),
    queued(3, "also the label"), queued(3, "<cross-session-message from=\"x\">hello</cross-session-message>"),
    user(4, "This session is being continued from a previous conversation", { isCompactSummary: true }),
    user(5, "<task-notification>x</task-notification>"), user(5, "<command-name>/effort</command-name>\n<command-args>max</command-args>"),
    tool(6), result(7), says(8, "Both fixed."),
    queued(9, "next one"), user(9, "next one"), says(10, "Done too."),
  ]);
  assert.deepEqual(brief(out), [["fix the box\n\nalso the label", "Both fixed.", true], ["next one", "Done too.", true]]);
});

test("a refused call's stand-in, an interrupted turn, a running turn and a headless log are left out", async () => {
  const wall = rec(1, { type: "assistant", isApiErrorMessage: true, message: { model: "<synthetic>", content: [{ type: "text", text: "try later" }] } });
  assert.deepEqual(await turns([user(0, "go"), wall]), []);
  assert.deepEqual(await turns([user(0, "go"), says(1, "Half a"), user(2, "[Request interrupted by user]")]), []);
  const rows = [user(0, "one"), says(1, "First."), user(2, "two"), says(3, "Let me")];
  assert.deepEqual((await turns(rows, { open: true })).map((t) => t.ask), ["one"]);
  assert.equal((await turns(rows)).length, 2);
  assert.deepEqual(await turns([user(0, "Name this session", { entrypoint: "sdk-cli" }), says(1, "a name")]), []);
});

test("the span is judged by the last words, and a turn opened before it keeps its ask", async () => {
  const rows = [user(0, "old"), says(1, "Old answer."), user(2, "long job"), tool(3), says(90, "Finished late.")];
  assert.deepEqual(brief(await turns(rows, { from: T0 + 60 * 60_000 })), [["long job", "Finished late.", true]]);
  assert.deepEqual((await turns(rows, { to: T0 + 60 * 60_000 })).map((t) => t.ask), ["old"]);
});

/** A log of `mb` megabytes: `days` of old work in front, today's at the end, with a few very long lines. */
function bigLog(path, mb) {
  const fd = openSync(path, "w"), pad = "x".repeat(30_000);
  let size = 0, i = 0;
  const put = (o) => { size += writeSync(fd, JSON.stringify(o) + "\n"); };
  while (size < (mb - 6) * 1024 * 1024) { const m = -20_000 + i++; put(user(m, `old ask ${i}`)); put(tool(m)); put(result(m)); put(says(m, `old answer ${pad}`)); }
  put(user(-5, "the long one")); // opened before the span, five megabytes of work, ended in it
  put(rec(-4, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t", content: "y".repeat(4 * 1024 * 1024) }] } }));
  put(tool(-3)); put(says(5, "Long one done.")); put(user(6, "short")); put(says(7, "Short done."));
  closeSync(fd);
  return i;
}

test("a 30 MB log is read from where the time starts, and the event loop is never held for long", async () => {
  const path = join(logs, "big.jsonl");
  const old = bigLog(path, 30);
  assert.ok(statSync(path).size > 28 * 1024 * 1024);
  // Work done between two turns of the loop, in CPU time: a busy test machine must not fail this.
  const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
  const gaps = []; let last = cpu();
  const beat = setInterval(() => { const now = cpu(); gaps.push(now - last); last = now; }, 5);
  try {
    const recent = await turnsOfLog(path, "big", { from: T0, to: span.to });
    assert.deepEqual(brief(recent), [["the long one", "Long one done.", true], ["short", "Short done.", true]]);
    const all = await turnsOfLog(path, "big", { from: 0, to: span.to });
    assert.equal(all.length, old + 2, "and the whole file when asked for all of it");
  } finally { clearInterval(beat); }
  const worst = Math.max(...gaps);
  // More than once is enough: a fast machine is through in a few turns.
  assert.ok(gaps.length > 1, "the loop turned while the file was read");
  assert.ok(worst < 200, `the loop stood still for ${Math.round(worst)} ms`);
});

// ── a project: worktrees, commits, notes ───────────────────────────────────

const root = tmp("wp-rw-root-"), repo = join(root, "shop"), wt = join(root, "shop-wt");
const git = (dir, ...a) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], { encoding: "utf8", env: { ...process.env, GIT_COMMITTER_DATE: iso(1), GIT_AUTHOR_DATE: iso(1), GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined } });
const file = (dir, rel, text) => { mkdirSync(join(dir, rel, ".."), { recursive: true }); writeFileSync(join(dir, rel), text); };
mkdirSync(repo);
git(repo, "init", "-q", "-b", "main");
file(repo, "a.txt", "1"); file(repo, `${NOTE_DIRS[0]}/001-db.md`, `# SQLite\n${"why ".repeat(3000)}`); file(repo, `${NOTE_DIRS[0]}/README.md`, "index"); file(repo, "docs/adr/.env.md", "KEY=1");
git(repo, "add", "."); git(repo, "commit", "-qm", "Choose SQLite", "-m", "One file, no server.");
git(repo, "worktree", "add", "-q", "-b", "side", wt);
file(wt, "docs/architecture/plan.md", "The plan on a branch"); git(wt, "add", "."); git(wt, "commit", "-qm", "Plan the side");
file(repo, "a.txt", "2"); git(repo, "stash", "-q");
const target = (o) => ({ id: "p", repoName: "shop", branch: "main", isPrimary: true, worktreePath: repo, outboxCount: 0, changedCount: 0, ...o });
const quiet = join(root, "quiet"); mkdirSync(quiet); git(quiet, "init", "-q");
const listed = [target(), target({ id: "w", branch: "side", isPrimary: false, worktreePath: wt }), target({ id: "q", repoName: "quiet", worktreePath: quiet })];
const deps = { names: () => new Map([["bbb", "The side plan"]]), targets: async () => listed, readFile: (t, p, max) => repoScope(t).readFile(p, max), working: () => new Set() };

test("a project folds its worktrees in: turns, commits of every branch, decision records through the guards", async () => {
  const shared = [user(0, "same start"), says(1, "Copied by a fork.")];
  write(claudeProjectDir(repo), "aaa.jsonl", shared);
  write(claudeProjectDir(wt), "bbb.jsonl", [...shared, user(2, "in the worktree"), says(3, "There.")]);
  // A session started in a subfolder has a folder of its own; its records say where it ran.
  const dirOf = (cwd) => join(process.env.CLAUDE_CONFIG_DIR, "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"));
  write(dirOf(join(repo, "packages/app")), "ccc.jsonl", [user(4, "in a subfolder", { cwd: join(repo, "packages/app") }), says(5, "Here.")]);
  write(dirOf(join(root, "shop-other")), "ddd.jsonl", [user(4, "someone else's", { cwd: join(root, "shop-other") }), says(5, "No.")]);
  const stale = write(claudeProjectDir(repo), "old.jsonl", [user(6, "untouched file"), says(7, "Never opened.")]);
  utimesSync(stale, new Date(T0 - 86_400_000), new Date(T0 - 86_400_000));

  const out = await recentWork(deps, { from: span.from, to: span.to });
  assert.deepEqual(out.map((r) => [r.repoId, r.name, r.dir]), [["p", "shop", repo]], "only projects with work, under the primary");
  assert.deepEqual(out[0].turns.map((t) => t.ask), ["same start", "in the worktree", "in a subfolder"]);
  assert.deepEqual(out[0].commits.map((c) => c.subject).sort(), ["Choose SQLite", "Plan the side"], "every branch, no stash");
  assert.equal(out[0].commits.find((c) => c.subject === "Choose SQLite").body, "One file, no server.");
  assert.deepEqual(out[0].notes.map((x) => x.path).sort(), ["docs/architecture/plan.md", "docs/decisions/001-db.md"], "no index, no secret");
  assert.ok(out[0].notes.every((x) => x.text.length <= 4000));
  assert.deepEqual(out[0].conversations, [{ id: "aaa", title: "same start", dir: repo }, { id: "bbb", title: "The side plan", dir: wt }, { id: "ccc", title: "", dir: null }],
    "each once: the tab's name before the first prompt, and no folder for one no archive lists");
});

test("repoIds picks projects by any of their checkouts; a bad span is empty; a workspace brings its turns only", async () => {
  assert.equal((await recentWork(deps, { ...span, repoIds: ["w"] })).length, 1);
  assert.deepEqual(await recentWork(deps, { ...span, repoIds: ["q"] }), []);
  assert.deepEqual(await recentWork(deps, { from: NaN }), []);
  const [ws] = await recentWork({ ...deps, targets: async () => [target({ kind: "workspace" })] }, span);
  assert.ok(ws.turns.length > 0);
  assert.deepEqual([ws.commits, ws.notes], [[], []]);
  assert.deepEqual(projectsOf([...listed, target({ id: "p2", where: "old/" })]).map((p) => p.all.map((t) => t.id)), [["p", "w"], ["q"], ["p2"]]);
});
