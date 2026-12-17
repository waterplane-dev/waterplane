/**
 * The launcher's pure half (`core/launcher/model.ts`): the order, the cut, the
 * roll-ups and every number a launcher control carries and the rows its tap
 * opens. The bulk-close facet engine has its own test file (`closeModel.test.mjs`).
 *
 *     node --test packages/web/src/core/launcher/model.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  closeScope, dragOrder, repoOfCwd, sessionRepoNameIn, filterSessions, nextSessionOrder, openingText, openingTitle,
  openCountByRepo, pinAt, pinAtShown, unpin, queuedChipCut, queuedKeysByRepo, rescuedKeysByRepo, activityOpenKeys, repoGroupsOf, rollupByRepo, rollupTotal, sessionRowTitleIn, setupMenuAim, setupMenuLabel, sessionNumbersOf, sortSessions, starredByRepoOf,
  starredSpared, closeMarked, isCloseSpared, markedWords, sessionRepoShownIn, repoShownByKey,
} from "./model.ts";

const repoOf = (s) => s.cwd.split("/").pop();
const ses = (id, cwd, createdAt, o = {}) => ({ id, cwd, createdAt, title: id, running: true, ...o });
const repo = (repoName, worktreePath, o = {}) => ({ id: worktreePath, repoName, worktreePath, branch: "main", isPrimary: true, ...o });

test("repoOfCwd: exact, nested subdir, deepest worktree wins, sibling prefix and outside are not inside", () => {
  const app = repo("app", "/dev/app");
  const wt = repo("app", "/dev/app-worktrees/feat", { branch: "feat", isPrimary: false });
  const nested = repo("app", "/dev/app/.claude/worktrees/x", { branch: "x", isPrimary: false });
  const trading = repo("trading", "/dev/trading");
  const repos = [app, wt, nested, trading];
  assert.equal(repoOfCwd(repos, "/dev/app"), app);
  assert.equal(repoOfCwd(repos, "/dev/trading/backend"), trading);
  assert.equal(repoOfCwd(repos, "/dev/trading/backend/src"), trading);
  assert.equal(repoOfCwd(repos, "/dev/app/.claude/worktrees/x/packages"), nested);
  assert.equal(repoOfCwd(repos, "/dev/app-worktrees/feat"), wt);
  assert.equal(repoOfCwd([app], "/dev/app-worktrees/feat"), null);
  assert.equal(repoOfCwd([app], "/dev/appx"), null);
  assert.equal(repoOfCwd(repos, "/var/folders/T/tmp.1/smctemp"), null);
  assert.equal(sessionRepoNameIn(repos, { cwd: "/dev/trading/backend" }), "trading");
  assert.equal(sessionRepoNameIn(repos, { cwd: "/tmp/smctemp" }), "smctemp");
});

test("rows sort by creation time and a repo's rows stay contiguous at its oldest session", () => {
  const list = [ses("b1", "/r/b", 2), ses("a1", "/r/a", 1), ses("b2", "/r/b", 4), ses("a2", "/r/a", 3)];
  // Interleaved by time (a1 b1 a2 b2) — grouped, repo `a` first because its oldest is oldest.
  assert.deepEqual(sortSessions(list, [], repoOf).map((s) => s.id), ["a1", "a2", "b1", "b2"]);
});

test("a manual order wins, and a session it does not know yet is appended", () => {
  const list = [ses("a1", "/r/a", 1), ses("a2", "/r/a", 2), ses("a3", "/r/a", 3)];
  assert.deepEqual(sortSessions(list, ["a2", "a1"], repoOf).map((s) => s.id), ["a2", "a1", "a3"]);
});

test("saving an order keeps hidden-but-alive ids and drops dead ones", () => {
  assert.deepEqual(nextSessionOrder(["x", "dead", "a"], ["a", "b"], new Set(["a", "b", "x"])), ["a", "b", "x"]);
});

test("a drag moves within a repo and refuses a cross-repo drop", () => {
  const sorted = [ses("a1", "/r/a", 1), ses("a2", "/r/a", 2), ses("b1", "/r/b", 3)];
  assert.deepEqual(dragOrder(sorted, "a2", "a1", repoOf), ["a2", "a1", "b1"]);
  assert.equal(dragOrder(sorted, "a2", "b1", repoOf), null);
  assert.equal(dragOrder(sorted, "a2", "a2", repoOf), null);
});

test("the status filter cuts the rows; a repo-scoped one only that repo's", () => {
  const sorted = [ses("a1", "/r/a", 1, { st: "wait" }), ses("b1", "/r/b", 2, { st: "wait" }), ses("a2", "/r/a", 3, { st: "done" })];
  const matches = (s, f) => s.st === f;
  assert.deepEqual(filterSessions(sorted, null, matches, repoOf).map((s) => s.id), ["a1", "b1", "a2"]);
  assert.deepEqual(filterSessions(sorted, { status: "wait" }, matches, repoOf).map((s) => s.id), ["a1", "b1"]);
  assert.deepEqual(filterSessions(sorted, { status: "wait", repo: "b" }, matches, repoOf).map((s) => s.id), ["b1"]);
});

test("a repo's roll-up buckets sum to its row count, and the total is the sum over repos", () => {
  const sorted = [ses("a1", "/r/a", 1, { st: "wait" }), ses("a2", "/r/a", 2, { st: "coding" }), ses("b1", "/r/b", 3, { st: "wait" })];
  const m = rollupByRepo(sorted, (s) => s.st, repoOf);
  const a = m.get("a");
  assert.equal(a.wait + a.blocked + a.coding + a.done + a.exited, 2);
  assert.equal(rollupTotal(m, "wait"), 2);
  assert.equal(rollupTotal(m, "blocked"), 0);
});

test("stars are their own count, never a roll-up bucket", () => {
  const sorted = [ses("a1", "/r/a", 1, { starred: true }), ses("a2", "/r/a", 2), ses("b1", "/r/b", 3, { starred: true })];
  const m = starredByRepoOf(sorted, repoOf);
  assert.equal(m.get("a"), 1);
  assert.equal(m.get("b"), 1);
});

test("open sessions are numbered per repo from 0; a closed one takes no number", () => {
  const sorted = [ses("a1", "/r/a", 1), ses("b1", "/r/b", 2), ses("a2", "/r/a", 3, { running: false }), ses("a3", "/r/a", 4)];
  const m = sessionNumbersOf(sorted, repoOf);
  assert.equal(m.get("a1"), 0);
  assert.equal(m.get("a3"), 1);
  assert.equal(m.get("b1"), 0);
  assert.equal(m.has("a2"), false);
});

test("the one list: repos alphabetically, live or idle — and a filter drops the idle ones", () => {
  const shown = [ses("b1", "/r/b", 1)];
  const repos = [repo("c", "/r/c"), repo("b", "/r/b"), repo("a", "/r/a")];
  assert.deepEqual(repoGroupsOf(shown, repos, false, repoOf).map((g) => `${g.repoName}:${g.sessions.length}`), ["a:0", "b:1", "c:0"]);
  assert.deepEqual(repoGroupsOf(shown, repos, true, repoOf).map((g) => g.repoName), ["b"]);
});

test("two clones with one folder name are two groups, each session under its own clone (2026-10-28)", () => {
  const repos = [
    repo("ciqkit", "/d/garmin/ciqkit", { where: "garmin/" }),
    repo("ciqkit", "/d/rw/out-ciqkit/ciqkit", { where: "out-ciqkit/" }),
  ];
  const shown = [ses("s1", "/d/rw/out-ciqkit/ciqkit", 1)];
  const key = (s) => sessionRepoNameIn(repos, s);
  assert.equal(key(shown[0]), "ciqkit · out-ciqkit/");
  assert.deepEqual(repoGroupsOf(shown, repos, false, key).map((g) => `${g.repoName}:${g.sessions.length}`),
    ["ciqkit · garmin/:0", "ciqkit · out-ciqkit/:1"]);
});

test("most open sessions first, ties alphabetically, counted off live sessions only", () => {
  const shown = [ses("b1", "/r/b", 1), ses("c1", "/r/c", 2), ses("c2", "/r/c", 3), ses("a1", "/r/a", 4, { running: false })];
  const repos = [repo("d", "/r/d"), repo("c", "/r/c"), repo("b", "/r/b"), repo("a", "/r/a")];
  const open = openCountByRepo(shown, repoOf);
  assert.equal(open.has("a"), false);
  assert.deepEqual(repoGroupsOf(shown, repos, false, repoOf, [], open).map((g) => g.repoName), ["c", "b", "a", "d"]);
  // Without the count it is the alphabetical list it always was.
  assert.deepEqual(repoGroupsOf(shown, repos, false, repoOf).map((g) => g.repoName), ["a", "b", "c", "d"]);
});

test("pinned repos lead in their placed order; the sort orders only the rest", () => {
  const shown = [ses("b1", "/r/b", 1), ses("c1", "/r/c", 2), ses("c2", "/r/c", 3)];
  const repos = [repo("d", "/r/d"), repo("c", "/r/c"), repo("b", "/r/b"), repo("a", "/r/a")];
  const open = openCountByRepo(shown, repoOf);
  const g = repoGroupsOf(shown, repos, false, repoOf, [], open, ["d", "a", "gone"]);
  assert.deepEqual(g.map((x) => `${x.repoName}${x.pinned ? "*" : ""}`), ["d*", "a*", "c", "b"]);
  assert.deepEqual(repoGroupsOf(shown, repos, false, repoOf, [], undefined, ["c"]).map((x) => x.repoName), ["c", "a", "b", "d"]);
});

test("pinAt places among the other pins and moves an existing pin; unpin drops only that one", () => {
  assert.deepEqual(pinAt([], "x", 3), ["x"]);
  assert.deepEqual(pinAt(["a", "b"], "x", 0), ["x", "a", "b"]);
  assert.deepEqual(pinAt(["a", "b"], "x", 1), ["a", "x", "b"]);
  assert.deepEqual(pinAt(["a", "b"], "x", 9), ["a", "b", "x"]);
  assert.deepEqual(pinAt(["a", "x", "b"], "x", 2), ["a", "b", "x"]);
  assert.deepEqual(unpin(["a", "x", "b"], "x"), ["a", "b"]);
  // A hidden pin `h` names no place and keeps its spot among the rest.
  const shown = new Set(["a", "b", "x"]);
  assert.deepEqual(pinAtShown(["a", "h", "b"], "x", 1, shown), ["a", "h", "x", "b"]);
  assert.deepEqual(pinAtShown(["a", "b", "h"], "x", 2, shown), ["a", "b", "x", "h"]);
  assert.deepEqual(pinAtShown(["h"], "x", 0, shown), ["h", "x"]);
});

test("the worktree cut keeps its repo's group even when no session runs in a worktree", () => {
  const repos = [repo("a", "/r/a"), repo("b", "/r/b")];
  // The rows the chip counted are the worktree rows under `a`'s header.
  assert.deepEqual(repoGroupsOf([], repos, true, repoOf, ["a"]).map((g) => `${g.repoName}:${g.sessions.length}`), ["a:0"]);
});

test("the queued chip counts waiting work, not failures, archived rows, standing rules or filed rows", () => {
  const outbox = [
    { ackId: "q1", cwd: "/r/a", status: "queued" },
    { ackId: "q2", cwd: "/r/a", status: "failed" },
    { ackId: "q3", cwd: "/r/a", status: "pending" },
  ];
  const work = (id, o = {}) => ({ id, cwd: "/r/a", state: "queued", trigger: { kind: "idle" }, payload: { kind: "prompt" }, target: { kind: "repo" }, ...o });
  const intents = [
    work("i1"),
    work("i2", { state: "blocked" }),
    work("i3", { state: "done" }),
    work("i4", { archived: true }),
    // A standing weekly rule — the schedules chip's, not this one's.
    work("i5", { trigger: { kind: "at", rule: { kind: "weekly" } } }),
    // A one-off with a clock IS this repo's waiting work.
    work("i6", { trigger: { kind: "at", rule: { kind: "once" } } }),
  ];
  const keys = queuedKeysByRepo(outbox, intents, new Set(["queue:q3"]), (cwd) => cwd.split("/").pop());
  assert.deepEqual(keys.get("a"), ["queue:q1", "intent:i1", "intent:i2", "intent:i6"]);
});

test("the waiting chip opens the Backlog only on rows the Backlog has; anything else opens Activity", () => {
  const work = (id, o = {}) => ({ id, cwd: "/r/a", state: "queued", trigger: { kind: "idle" }, payload: { kind: "prompt" }, target: { kind: "repo" }, ...o });
  const run = (outbox, intents) => {
    const keys = queuedKeysByRepo(outbox, intents, new Set(), (cwd) => cwd.split("/").pop()).get("a") ?? [];
    return { keys, cut: queuedChipCut(keys, intents) };
  };
  // two backlog rows, one checkout: the Backlog, on exactly the ids the number counted
  const two = run([], [work("i1"), work("i2", { state: "blocked" })]);
  assert.equal(two.keys.length, 2);
  assert.deepEqual(two.cut, { kind: "backlog", cwd: "/r/a", ids: ["i1", "i2"] });
  // a queued build is counted by the chip but is not a Backlog row: Activity, which lists it
  const build = run([], [work("i1"), work("b1", { payload: { kind: "build" } })]);
  assert.equal(build.keys.length, 2);
  assert.deepEqual(build.cut, { kind: "activity" });
  // a phone-side send is counted too and is no intent at all
  assert.deepEqual(run([{ ackId: "q1", cwd: "/r/a", status: "queued" }], [work("i1")]).cut, { kind: "activity" });
  // a queued parked launch is not a Backlog row either
  assert.deepEqual(run([], [work("l1", { trigger: { kind: "files" } })]).cut, { kind: "activity" });
});

test("bulk close: a star is a SCOPE — every count and the spared number read one list", () => {
  const visible = [ses("a1", "/r/a", 1, { starred: true }), ses("a2", "/r/a", 2), ses("b1", "/r/b", 3)];
  assert.deepEqual(closeScope(visible, "a", true, repoOf).map((s) => s.id), ["a2"]);
  assert.deepEqual(closeScope(visible, "a", false, repoOf).map((s) => s.id), ["a1", "a2"]);
  assert.equal(starredSpared(visible, "a", true, repoOf), 1);
  assert.equal(starredSpared(visible, "a", false, repoOf), 0);
  assert.equal(closeScope(visible, undefined, true, repoOf).length, 2);
});

test("bulk close: a follow-up flag is spared like a star, by the same toggle and one predicate", () => {
  const flag = { by: "agent", at: 1, reason: "read it" };
  const visible = [ses("a1", "/r/a", 1, { starred: true }), ses("a2", "/r/a", 2, { followUp: flag }),
    ses("a3", "/r/a", 3, { starred: true, followUp: { by: "hand", at: 2 } }), ses("a4", "/r/a", 4)];
  assert.deepEqual(visible.filter(isCloseSpared).map((s) => s.id), ["a1", "a2", "a3"]);
  assert.deepEqual(closeScope(visible, "a", true, repoOf).map((s) => s.id), ["a4"]);
  assert.equal(starredSpared(visible, "a", true, repoOf), 3, "a session carrying both counts once");
  const c = closeMarked(visible, "a", repoOf);
  assert.deepEqual(c, { n: 3, starred: 2, flagged: 2 });
  assert.equal(markedWords(c), "3 starred & flagged");
  assert.equal(markedWords(closeMarked([visible[1]], "a", repoOf)), "1 flagged");
  assert.equal(markedWords(closeMarked([visible[0]], "a", repoOf)), "1 starred");
});

test("an in-flight open always says how many, one included", () => {
  assert.equal(openingText({ status: "queued", n: 1 }), "queued 1");
  assert.equal(openingText({ status: "pending", n: 2 }), "opening… 2");
  assert.match(openingTitle({ status: "pending", n: 2 }), /^2 sessions opening/);
});

test("the setup menu entry is always a door, with its count only when there are findings", () => {
  assert.equal(setupMenuLabel(undefined), "setup check");
  assert.equal(setupMenuLabel({ ok: true, issues: 0, fixable: 0 }), "setup check");
  assert.equal(setupMenuLabel({ ok: false, issues: 3, fixable: 1 }), "setup check · 3");
  assert.deepEqual(setupMenuAim({ ok: false, issues: 3, fixable: 1 }), { weight: "finding" }, "a number on the line opens the cut it counts");
  assert.deepEqual(setupMenuAim({ ok: true, issues: 0, fixable: 0 }), {});
});

test("a row title outside the list is never empty", () => {
  const repos = [repo("myapp", "/r/myapp")];
  assert.equal(sessionRowTitleIn(repos, ses("x", "/r/myapp", 1, { tabTitle: "fix the tabs" })), "fix the tabs");
  assert.equal(sessionRowTitleIn([], ses("x", "/r/elsewhere", 1)), "elsewhere");
});

test("the quick filter wants every typed word, anywhere in what the row shows", async () => {
  const { matchesText } = await import("./model.ts");
  const f = ["Red edge for overdue", "make overdue tasks show a red edge", "todo-garden"];
  assert.equal(matchesText("", f), true);
  assert.equal(matchesText("   ", f), true);
  assert.equal(matchesText("OVERDUE", f), true);
  assert.equal(matchesText("garden red", f), true, "words across fields, any order");
  assert.equal(matchesText("garden blue", f), false, "every word must match");
  assert.equal(matchesText("x", [undefined, null, ""]), false);
});

test("the activity count: unsettled sends plus desktop rows that wait on a person, never self-clearing work", () => {
  const it = (id, o = {}) => ({ id, cwd: "/r/a", state: "blocked", trigger: { kind: "idle" }, payload: { kind: "prompt" }, target: { kind: "repo" }, ...o });
  const outbox = [
    { ackId: "q1", status: "queued" }, { ackId: "q2", status: "failed" }, { ackId: "q3", status: "sent" },
    { ackId: "q4", status: "queued" }, // filed here
    { ackId: "L1", status: "queued" }, // a launch the host already holds
  ];
  const intents = [
    it("g1", { blockReason: "gate" }), // an agent-posted item waiting for a tap
    it("a1", { blockReason: "awaitingAnswer" }),
    it("w1", { blockReason: "idle" }), // clears itself
    it("t1", { blockReason: "notYet" }), // a clock
    it("x1", { blockReason: "gate", archived: true }),
    it("c1", { blockReason: "gate", groupId: "p1" }), // folded into its sweep's row
    it("L1", { state: "queued", blockReason: null }),
    it("d1", { blockReason: "gate" }), // marked done here
  ];
  const keys = activityOpenKeys(outbox, intents, new Set(["queue:q4", "intent:d1"]));
  assert.deepEqual(keys, ["queue:q1", "queue:q2", "intent:g1", "intent:a1"]);
});

test("a shown name is words only: the group key, the colour key and the lookup stay on the folder name", () => {
  const named = [repo("myapp", "/dev/myapp", { displayName: "waterplane" }), repo("ciqkit", "/dev/ciqkit")];
  const s = ses("a", "/dev/myapp", 1);
  assert.equal(sessionRepoNameIn(named, s), "myapp");
  assert.equal(sessionRepoShownIn(named, s), "waterplane");
  assert.equal(sessionRepoShownIn(named, ses("b", "/dev/ciqkit", 2)), "ciqkit");
  assert.equal(sessionRepoShownIn(named, ses("c", "/x/elsewhere", 3)), "elsewhere");
  assert.equal(repoShownByKey(named, "myapp"), "waterplane");
  assert.equal(repoShownByKey(named, "nobody"), "nobody");
  // A sheet head with no branch to say falls back to the repo AS SHOWN.
  assert.equal(sessionRowTitleIn(named, s), "waterplane");
  // The groups are still made by the folder name.
  assert.deepEqual(repoGroupsOf([s], named, false, (x) => sessionRepoNameIn(named, x)).map((g) => g.repoName).sort(), ["ciqkit", "myapp"]);
});

test("the red rescued chip counts its own rows once: marked, open, not archived, not failed — and the waiting chip does not count them again", () => {
  const rescued = { why: "Typed for a session that never opened.", at: 1 };
  const work = (id, o = {}) => ({ id, cwd: "/r/a", state: "queued", trigger: { kind: "idle" }, payload: { kind: "prompt" }, target: { kind: "repo" }, ...o });
  const intents = [
    work("r1", { rescued }),
    work("r2", { rescued, state: "blocked" }),
    work("r3", { rescued, state: "running" }),   // sent: out of the count
    work("r4", { rescued, state: "done" }),
    work("r5", { rescued, archived: true }),     // discarded / set aside
    work("p1"),                                  // an ordinary waiting row
  ];
  const outbox = [
    { ackId: "q1", mode: "backlog", cwd: "/r/a", status: "queued", rescued },   // offline rescue, still on the phone
    { ackId: "q2", mode: "backlog", cwd: "/r/a", status: "failed", rescued },
    { ackId: "q3", mode: "backlog", cwd: "/r/a", status: "queued" },
  ];
  const name = (cwd) => cwd.split("/").pop();
  const res = rescuedKeysByRepo(outbox, intents, new Set(), name).get("a");
  assert.deepEqual(res, ["queue:q1", "intent:r1", "intent:r2"]);
  const waiting = queuedKeysByRepo(outbox, intents, new Set(), name).get("a");
  assert.deepEqual(waiting, ["queue:q3", "intent:p1"], "a rescued row is on ONE chip");
  assert.deepEqual(rescuedKeysByRepo(outbox, intents, new Set(["intent:r1"]), name).get("a"), ["queue:q1", "intent:r2"], "a row marked dealt with leaves the count");
  // one function feeds the number and the cut: all-intents opens exactly those rows in the Backlog
  const only = rescuedKeysByRepo([], intents, new Set(), name).get("a");
  assert.deepEqual(queuedChipCut(only, intents), { kind: "backlog", cwd: "/r/a", ids: ["r1", "r2"] });
  assert.equal(queuedChipCut(res, intents).kind, "activity", "a phone-side row is not on the Backlog yet, so the cut is Activity");
});

test("R-workspaces-002: workspaces are listed first, apart from the repos, whatever the sort or pins", () => {
  const repos = [repo("alpha", "/d/alpha"), repo("Notes", "/d/Notes", { kind: "workspace", branch: ""}), repo("zed", "/d/zed")];
  const groups = repoGroupsOf([ses("1", "/d/zed", 1)], repos, false, repoOf, [], new Map([["zed", 1]]), ["zed"], new Set(["Notes"]));
  assert.deepEqual(groups.map((g) => g.repoName), ["Notes", "zed", "alpha"], "workspace, then the pinned repo, then the rest");
  assert.deepEqual(groups.map((g) => g.workspace), [true, false, false]);
});
