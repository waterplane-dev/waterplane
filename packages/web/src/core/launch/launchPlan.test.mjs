/** The launch core's pure decisions: which tap asks, which refuses, what a fork/relaunch/chain carries. */
import test from "node:test";
import assert from "node:assert/strict";
import {
  answeredBudget, chainToast, driftLine, forkQueueLabel, forkTitle, forkToast, launchVerdict,
  ownLaunch, relaunchPrompt, relaunchResume, resetLines, resumeForShell, splitChain, workspaceToAsk,
} from "./launchPlan.ts";

const dead = [{ id: "claude", name: "claude", kind: "agent", unavailable: "claude is not installed" }, { id: "copilot", name: "copilot", kind: "agent" }];
const deadOnly = [{ id: "claude", name: "claude", kind: "agent", unavailable: "claude is not installed" }];

test("no backends frame, ask off: a plain tap proceeds through the hosted gate", () => {
  assert.deepEqual(launchVerdict(null, false, { launch: {} }), { do: "proceed", hosted: true });
});
test("a resume skips the hosted gate and never asks", () => {
  assert.deepEqual(launchVerdict(null, true, { resume: true }), { do: "proceed", hosted: false });
});
test("launch ask on asks; an override or a resume does not", () => {
  assert.deepEqual(launchVerdict(null, true, {}), { do: "ask" });
  assert.deepEqual(launchVerdict(null, true, { override: true }), { do: "proceed", hosted: true });
});
test("a backend that cannot start refuses with its sentence, nothing queued", () => {
  assert.deepEqual(launchVerdict(deadOnly, false, { launch: { backend: "claude" } }), { do: "refuse", why: "claude is not installed" });
});
test("a dead backend with another startable one opens the ask even with the ask off, but not for a resume", () => {
  assert.deepEqual(launchVerdict(dead, false, { launch: { backend: "claude" } }), { do: "ask" });
  assert.deepEqual(launchVerdict(dead, false, { resume: true, launch: { backend: "claude" } }), { do: "refuse", why: "claude is not installed" });
});
test("with the ask on, a dead backend asks rather than refuses", () => {
  assert.deepEqual(launchVerdict(deadOnly, true, { launch: { backend: "claude" } }), { do: "ask" });
});

test("a shell resume is a fresh shell: no resume, no mode, no id", () => {
  assert.deepEqual(resumeForShell(true, true, "pick", "x"), { resume: false, mode: undefined, id: undefined });
  assert.deepEqual(resumeForShell(false, true, "pick", "x"), { resume: true, mode: "pick", id: "x" });
});

test("a session's own launch carries its backend, never the defaults", () => {
  assert.deepEqual(ownLaunch({ model: "m", effort: "low", permissionMode: "plan", remoteControlled: true, backend: "oc" }),
    { model: "m", effort: "low", permissionMode: "plan", remoteControlled: true, backend: "oc" });
});

test("drift line only with files; singular and plural", () => {
  assert.equal(driftLine(null), null);
  assert.equal(driftLine({ clean: true, files: [1] }), null);
  assert.equal(driftLine({ clean: false, files: [] }), null);
  assert.match(driftLine({ clean: false, files: [1] }), /has 1 uncommitted change —/);
  assert.match(driftLine({ clean: false, files: [1, 2] }), /has 2 uncommitted changes —/);
});

test("reset lines: the interrupt line only on a running turn, drift last", () => {
  const l = resetLines(3, true, "DRIFT");
  assert.equal(l.length, 5);
  assert.match(l[0], /turn #3/);
  assert.match(l[1], /interrupted/);
  assert.equal(l.at(-1), "DRIFT");
  assert.equal(resetLines(3, false, null).length, 3);
});

test("fork names itself, reset keeps the title; labels and toasts follow the mode", () => {
  assert.equal(forkTitle({ mode: "fork", n: 2 }, "T"), "T (before #2)");
  assert.equal(forkTitle({ mode: "reset", n: 2 }, "T"), "T");
  assert.equal(forkQueueLabel({ mode: "reset", n: 2 }, "T"), "reset T to before #2");
  assert.equal(forkToast({ mode: "fork", n: 2 }, false), "forking before #2 — a new session opens here");
  assert.equal(forkToast({ mode: "reset", n: 2 }, false), "resetting to before #2…");
  assert.match(forkToast({ mode: "reset", n: 2 }, true), /^queued/);
});

test("a relaunch resumes the same conversation by id, or starts clean — never --continue blind", () => {
  assert.deepEqual(relaunchResume("abc"), { resumeMode: "continue", resumeSessionId: "abc" });
  assert.deepEqual(relaunchResume(undefined), {});
  assert.equal(relaunchPrompt("  hi "), "hi");
  assert.equal(relaunchPrompt("   "), undefined);
  assert.equal(relaunchPrompt(undefined), undefined);
});

test("a chain drops blanks, the first rides in the create and the rest queue behind it", () => {
  assert.deepEqual(splitChain([" a ", "", "b", "  ", "c"]), { list: ["a", "b", "c"], first: "a", rest: ["b", "c"] });
  assert.deepEqual(splitChain([]), { list: [], first: undefined, rest: [] });
});
test("chain toast wording", () => {
  assert.equal(chainToast(false, 1, 0), "starting…");
  assert.equal(chainToast(false, 3, 2), "starting… 2 more queued behind it");
  assert.match(chainToast(true, 3, 2), /runs 3 prompts/);
  assert.match(chainToast(true, 1, 0), /runs this/);
});

test("the ask's budget answer wins; null means asked and none; undefined keeps the caller's", () => {
  assert.equal(answeredBudget(undefined, 5), 5);
  assert.equal(answeredBudget(null, 5), undefined);
  assert.equal(answeredBudget(7, 5), 7);
});

test("mergeLaunch drops empty selections; reopenCantWords says the host's own sentence first, and nothing for an exact reopen", async () => {
  const { mergeLaunch, reopenCantWords } = await import("./launchPlan.ts");
  assert.deepEqual(mergeLaunch({ model: "a", effort: "high" }, { model: undefined, backend: "x" }), { effort: "high", backend: "x" });
  assert.equal(reopenCantWords(null, { unadopted: "plugin not running" }, "id"), "plugin not running");
  assert.equal(reopenCantWords(null, {}, "id"), null);
});

test("R-workspaces-004: a fresh start at a workspace's own folder asks its topic, from any door; nothing else does", () => {
  const ws = { id: "w", kind: "workspace", worktreePath: "/dev/Workspace" };
  const repo = { id: "r", worktreePath: "/dev/app" };
  const repos = [ws, repo];
  assert.equal(workspaceToAsk(repos, "/dev/Workspace", {}, false, false), ws);
  assert.equal(workspaceToAsk(repos, "/dev/Workspace", { topic: "taxes" }, false, false), null, "already named");
  assert.equal(workspaceToAsk(repos, "/dev/Workspace", {}, true, false), null, "a resume or a companion");
  assert.equal(workspaceToAsk(repos, "/dev/Workspace", {}, false, true), null, "a shell has no topic");
  assert.equal(workspaceToAsk(repos, "/dev/app", {}, false, false), null, "a repo");
  assert.equal(workspaceToAsk(repos, "/dev/Workspace/taxes", {}, false, false), null, "a topic folder is not the root");
});
