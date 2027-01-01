/**
 * What the start page's box decides, and who decided it (`startLogic.ts`).
 *
 *     node --test packages/web/src/core/start/startLogic.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { NO_CHOICES, applyRoute, atWhen, fillIn, onlyMine, pickChoice, pickRepos, recut, reposByUse, sessionIn, settle, standingRepo, topRepos, wordsWorld } = await import("./startLogic.ts");

const NOW = new Date(2026, 11, 28, 21, 0).getTime();
const repo = (id, over = {}) => ({ id, repo: id, repoName: id, worktreePath: `/dev/${id}`, branch: "main", isPrimary: true, ...over });
const repos = [repo("a"), repo("b"), repo("c"), repo("w", { kind: "workspace" })];
const sessions = [{ id: "s1", title: "fix it", cwd: "/dev/a", running: true }, { id: "s2", title: "gone", cwd: "/dev/a", running: false }];
const world = { repos, sessions, launch: { model: "opus", effort: "high" }, models: ["opus", "sonnet"] };
const route = (over = {}) => ({ do: "run", repoIds: ["a"], sure: true, when: "now", ...over });
const apply = (r, c = NO_CHOICES, files = false) => applyRoute(c, route(r), world, { now: NOW, files });

test("R-tabs-025 a suggestion fills what nobody chose and never replaces a tap", () => {
  const tapped = { ...pickRepos(NO_CHOICES, ["b"], world), when: { v: { kind: "idle" }, by: "you" }, launch: { v: { model: "sonnet" }, by: "you" }, act: { v: "run", by: "you" } };
  const c = apply({ repoIds: ["a"], when: "at", at: "2026-12-28T23:00", model: "opus", do: "build", sessionId: "s1" }, tapped);
  assert.deepEqual(c.repos, { v: ["b"], by: "you" });
  assert.deepEqual(c.when, tapped.when);
  assert.deepEqual(c.launch, tapped.launch);
  assert.deepEqual(c.act, tapped.act);
  assert.equal(c.session.v, null, "a session of another repo than the tapped one");
  // Untouched, the same answer fills all of it, and says that it did.
  const d = apply({ when: "at", at: "2026-12-28T23:00", model: "sonnet", sessionId: "s1" });
  assert.deepEqual(d.repos, { v: ["a"], by: "words" });
  assert.deepEqual(d.session, { v: "s1", by: "words" });
  assert.deepEqual(d.when, { v: atWhen(new Date(2026, 11, 28, 23, 0).getTime()), by: "words" });
  assert.deepEqual(d.launch, { v: { model: "sonnet", effort: "high" }, by: "words" });
});

test("R-tabs-029 the page cut to a repo: the box starts there over a suggestion, not over a tap, and nothing is written", () => {
  const ai = apply({ repoIds: ["a"] });
  assert.deepEqual(standingRepo(ai, "b").repos, { v: ["b"], by: "you" });
  assert.deepEqual(ai.repos, { v: ["a"], by: "words" });
  const tapped = pickRepos(NO_CHOICES, ["c"], world);
  assert.equal(standingRepo(tapped, "b"), tapped);
  assert.equal(standingRepo(ai, null), ai);
  assert.equal(settle(standingRepo(apply({ sessionId: "s1" }), "b"), world).session.v, null, "a suggested session of another repo");
});

test("R-tabs-029 a repo tapped before the page was cut is back with every tab, unless another was tapped since", () => {
  const tapped = pickRepos(NO_CHOICES, ["c"], world), cut = recut(tapped, "b");
  assert.deepEqual(standingRepo(cut, "b").repos, { v: ["b"], by: "you" });
  assert.deepEqual(recut(apply({ repoIds: ["a"] }, cut), null).repos, { v: ["c"], by: "you" }, "a suggestion in between");
  assert.deepEqual(recut(pickRepos(cut, ["a"], world), null).repos, { v: ["a"], by: "you" });
  assert.equal(recut(NO_CHOICES, null), NO_CHOICES);
});

const { parseRouteWords } = await import("@waterplane/shared");
const fill = (c, text, over = {}) => fillIn(c, text, over.words === undefined ? parseRouteWords("b: invoice*\n@free: when idle") : over.words, wordsWorld(repos, sessions), world, { now: NOW, files: false });
test("R-tabs-025 what the words fill in belongs to these words only; a tap stays", () => {
  const first = fill(NO_CHOICES, "the invoices are late, when idle");
  assert.deepEqual([first.repos, first.when], [{ v: ["b"], by: "words" }, { v: { kind: "idle" }, by: "words" }]);
  const next = fill(first, "something else entirely");
  assert.deepEqual([next.repos, next.when, next.guesses], [NO_CHOICES.repos, NO_CHOICES.when, []]);
  const mine = pickChoice(first, { when: { v: { kind: "now" }, by: "you" } }, first.repos);
  const kept = fill(mine, "something else, when idle");
  assert.deepEqual([kept.repos, kept.when], [{ v: ["b"], by: "you" }, { v: { kind: "now" }, by: "you" }]);
});

test("R-tabs-025 switched off or empty, nothing is filled in", () => {
  assert.deepEqual(fill(NO_CHOICES, "the invoices", { words: null }), NO_CHOICES);
  assert.deepEqual(fill(NO_CHOICES, "  "), NO_CHOICES);
  const screen = { ...NO_CHOICES, screen: "usage", act: { v: "open", by: "words" } };
  assert.equal(onlyMine(screen).screen, undefined);
  assert.equal(onlyMine({ ...screen, act: { v: "open", by: "you" } }).screen, "usage", "a screen the person confirmed");
});

test("the words see every repo once and only open sessions with a name, never a shell", () => {
  const all = [...repos, repo("a-wt", { repoName: "a", isPrimary: false, worktreePath: "/dev/a-wt" })];
  const w = wordsWorld(all, [{ id: "s", tabTitle: "Red edge", cwd: "/dev/a", running: true }, { id: "sh", tabTitle: "Shell", backend: "shell", cwd: "/dev/a", running: true }, { id: "x", tabTitle: "Gone", cwd: "/dev/a", running: false }, { id: "n", cwd: "/dev/a", running: true }]);
  assert.deepEqual(w.repos.map((r) => r.id), ["a", "b", "c", "w"]);
  assert.deepEqual(w.sessions, [{ id: "s", title: "Red edge", repoId: "a" }]);
});

test("R-tabs-025 a session in a worktree or a topic folder is one of its repo's, as the desktop names it", () => {
  const all = [...repos, repo("a-wt", { repoName: "a", isPrimary: false, branch: "red-edge", worktreePath: "/dev/a/.claude/worktrees/red" }), repo("a-twin", { repoName: "a", where: "old/", worktreePath: "/old/a" })];
  const at = { sub: "/dev/a/packages/web", wt: "/dev/a/.claude/worktrees/red", topic: "/dev/w/taxes", twin: "/old/a", out: "/elsewhere" };
  const w = { ...world, repos: all, sessions: Object.entries(at).map(([id, cwd]) => ({ id, title: id, cwd, running: true })) };
  const picks = (repoId, sessionId) => applyRoute(NO_CHOICES, route({ repoIds: [repoId], sessionId }), w, { now: NOW, files: false }).session.v;
  assert.deepEqual([picks("a", "sub"), picks("a", "wt"), picks("w", "topic")], ["sub", "wt", "topic"]);
  assert.deepEqual([picks("a", "topic"), picks("b", "wt"), picks("a", "twin"), picks("w", "out")], [null, null, null, null]);
  // The person who picked the worktree itself meant that checkout.
  const wt = all.find((r) => r.id === "a-wt");
  assert.deepEqual([sessionIn(all, wt, { cwd: at.wt }), sessionIn(all, wt, { cwd: at.sub })], [true, false]);
  // And it stays chosen while the lists come and go.
  const c = picks("w", "topic") && settle(applyRoute(NO_CHOICES, route({ repoIds: ["w"], sessionId: "topic" }), w, { now: NOW, files: false }), w);
  assert.equal(c.session.v, "topic");
});

test("R-tabs-025 a repo or session that is not there is dropped, not guessed, and an unsure answer chooses nothing", () => {
  assert.deepEqual(apply({ repoIds: ["zzz"] }).repos, { v: [], by: "default" });
  assert.equal(apply({ sessionId: "s2" }).session.v, null, "closed");
  assert.equal(apply({ repoIds: ["b"], sessionId: "s1" }).session.v, null, "another repo's");
  const unsure = apply({ repoIds: ["a", "c"], sure: false });
  assert.deepEqual(unsure.repos, { v: [], by: "default" });
  assert.deepEqual(topRepos(unsure, repos).map((r) => r.id), ["a", "c", "b"], "what the words fit comes first");
  assert.equal(apply({ model: "gpt" }).launch.v, null);
});

test("a time nobody could read is asked, never started now; so is a word this app does not know", () => {
  assert.deepEqual(apply({ when: "at" }).when.v, { kind: "time" });
  assert.deepEqual(apply({ when: "at", at: "2026-12-28T20:00" }).when.v, { kind: "time" }, "past");
  assert.deepEqual(apply({ when: "someday" }).when.v, { kind: "time" });
  assert.deepEqual(apply({ when: "free" }).when.v, { kind: "idle" });
  assert.deepEqual(apply({ when: "backlog" }).when.v, { kind: "backlog" });
  assert.equal(apply({ when: "reset" }).when.v.kind, "at");
});

test("several repos leave a workspace out; a picture is for an agent, never for a build or a screen", () => {
  assert.deepEqual(apply({ repoIds: ["a", "w", "b"] }).repos.v, ["a", "b"]);
  assert.deepEqual(apply({ repoIds: ["w"] }).repos.v, ["w"]);
  assert.equal(apply({ do: "build" }).act.v, "build");
  assert.equal(apply({ do: "build" }, NO_CHOICES, true).act.v, "run");
  assert.equal(apply({ do: "open", screen: "usage" }).act.v, "open");
  assert.equal(apply({ do: "open", screen: "moon" }).act.v, "run", "a screen this app does not have");
});

test("a repo or session that went away since is out of the choices; the last used one stands in only as a default", () => {
  const c = apply({ sessionId: "s1" });
  assert.equal(settle(c, { ...world, sessions: [] }).session.v, null);
  assert.deepEqual(settle(c, { ...world, repos: repos.slice(1) }).repos.v, []);
  assert.deepEqual(settle(NO_CHOICES, world, "b").repos, { v: ["b"], by: "default" });
  assert.deepEqual(settle(c, world, "b").repos, c.repos, "a choice is never replaced by it");
});

test("repos stand last used first, by their sessions and the closed ones", () => {
  const list = reposByUse(repos, [{ ...sessions[0], lastTurnAt: 5 }], [{ cwd: "/dev/c", lastActive: 9 }]);
  assert.deepEqual(list.map((r) => r.id), ["c", "a", "b", "w"]);
});

test("R-workspaces-015 a session in a topic folder counts as a use of its workspace", () => {
  const list = reposByUse(repos, [{ ...sessions[0], lastTurnAt: 5 }], [{ cwd: "/dev/w/taxes", lastActive: 9 }, { cwd: "/elsewhere", lastActive: 20 }]);
  assert.deepEqual(list.map((r) => r.id), ["w", "a", "b", "c"]);
});

test("R-tabs-025 a tapped session, time or model keeps the repo it was tapped for, so a later answer cannot drop it", () => {
  for (const tap of [{ session: { v: "s1", by: "you" } }, { when: { v: { kind: "idle" }, by: "you" } }, { launch: { v: { model: "sonnet" }, by: "you" } }]) {
    const suggested = apply({});
    const tapped = pickChoice(suggested, tap, suggested.repos);
    assert.deepEqual(tapped.repos, { v: ["a"], by: "you" });
    for (const later of [apply({ repoIds: ["b"] }, tapped), apply({ repoIds: ["b"], sure: false }, tapped)]) {
      assert.deepEqual(later.repos, tapped.repos);
      assert.deepEqual(later[Object.keys(tap)[0]], Object.values(tap)[0]);
    }
  }
  assert.deepEqual(pickChoice(NO_CHOICES, { when: { v: { kind: "idle" }, by: "you" } }, NO_CHOICES.repos).repos, NO_CHOICES.repos, "no repo on the button: none is made up");
  const moved = { repos: { v: ["b"], by: "you" }, session: { v: null, by: "default" } };
  assert.deepEqual(pickChoice(apply({}), moved, apply({}).repos).repos, moved.repos, "the repo list's own answer wins");
});
