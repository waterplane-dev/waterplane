/**
 * The Send sheet opened ON a message still on this phone. What this guards: a corrected typo sent the message a second
 * time, a held one started because it was edited, or the words went with a save that could not land.
 *
 *     node --test packages/web/src/core/send/unsentEdit.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { makeHarness, row } = await import("../queue/flushHarness.mjs");
const { verbFns } = await import("../queue/verbs.ts");
const { seedFromUnsent, unsentBlocker, unsentLabel, unsentSave, UNSENT_GOING, UNSENT_TAP } = await import("./unsentEdit.ts");
const { settleEdit } = await import("./settleEdit.ts");
const { withRowAside } = await import("./aside.ts");
const { queueRow } = await import("../../activity/activityQueueRow.ts");
const { seedFromSchedule } = await import("./sendSeeds.ts");
const { seedAfterCut } = await import("./sendCut.ts");

const live = [{ id: "s1", cwd: "/repo", running: true }];
const names = { repoName: (c) => c.split("/").pop(), sessionTitle: () => "fix-e2e", buildName: () => "" };
const open = (e, sessions = live, known = true) => {
  const seed = seedFromUnsent(e, sessions, known);
  return { seed, edit: seed.edit, i: { prompts: seed.prompts, target: seed.target, when: seed.when, sequential: !!seed.sequential } };
};
const op = (o, over = {}) => row("o", { mode: "op", sessionId: "lane", op: { ...o, ackId: "o" }, ...over });
const work = (over = {}) => row("b", { mode: "backlog", sessionId: "/repo", text: "one", label: "one", ...over });

test("each kind opens on what it will really do, and a file, an answer or a build does not open", () => {
  const aim = (e) => { const { seed } = open(e); return [seed.prompts, seed.target, seed.when]; };
  assert.deepEqual(aim(row("a")), [["words of a"], { kind: "session", sessionId: "s1", cwd: "/repo" }, { kind: "now" }]);
  assert.deepEqual(aim(row("a", { holdUntilIdle: true }))[2], { kind: "idle" });
  assert.deepEqual(aim(row("a", { sessionId: "create:/repo", pendingCreate: true }))[1], { kind: "repo", cwd: "/repo" });
  assert.deepEqual(aim(work({ steps: ["one", "two"], hold: true, flagWhenDone: true, budget: { maxUsd: 2 } })),
    [["one", "two"], { kind: "repo", cwd: "/repo", flagWhenDone: true, budget: { maxUsd: 2 } }, { kind: "held" }]);
  assert.deepEqual(aim(op({ t: "session.create", cwd: "/repo", prompt: "go", launch: { model: "opus" } })), [["go"], { kind: "repo", cwd: "/repo", launch: { model: "opus" } }, { kind: "now" }]);
  assert.deepEqual(aim(op({ t: "fanout.run", dirs: ["/a", "/b"], text: "sweep" })), [["sweep"], { kind: "repos", dirs: ["/a", "/b"] }, { kind: "now" }]);
  const chained = op({ t: "intent.post", intent: { id: "i9", cwd: "/repo", payload: { kind: "prompt", steps: ["x", "y"] }, trigger: { kind: "after", id: "i0", title: "first" } } });
  assert.deepEqual([aim(chained)[0], aim(chained)[2].id], [["x", "y"], "i0"]);
  const rule = op({ t: "schedule.save", entry: { id: "s_7", rule: { kind: "once", at: 9e12 }, graceMin: 30, name: "", action: { kind: "backlog", repoDir: "/repo", text: "later" } } });
  assert.deepEqual([open(rule).seed.scheduleId, open(rule).seed.ackId, open(rule).edit.kind], ["s_7", "o", "unsent"], "saved again under the rule's own id");
  for (const e of [row("u", { mode: "upload" }), row("q", { answer: { fingerprint: "f" } }), op({ t: "build.run", repoDir: "/repo", buildId: "b" }),
    op({ t: "fanout.followup", runId: "r", text: "and now the tests" }), op({ t: "fanout.run", text: "sweep" }), op({ t: "fanout.run", dirs: [], text: "sweep" })]) {
    assert.equal(seedFromUnsent(e, live, true), null);
    const row = queueRow(e, { now: 1, online: true, deps: { isEditableEntry: () => true, isCreateOp: () => false, repoName: (c) => c } });
    for (const id of ["edit", "fix"]) assert.ok(row.actions.find((a) => a.id === id).disabledReason, `${e.op?.t ?? e.mode}: what cannot open is not offered (${id})`);
  }
});

test("a closed session is re-aimed at its repo; with no list to look in, nothing says it closed", () => {
  assert.deepEqual([open(row("a"), []).seed.target, open(row("a"), []).edit.sends], [{ kind: "repo", cwd: "/repo" }, true]);
  assert.deepEqual([open(row("a"), [], false).seed.target.kind, open(row("a"), [], false).edit.sends], ["session", undefined]);
  assert.equal(open(row("a", { status: "failed" })).edit.sends, true, "nothing sends a failed one by itself");
});

test("only changed words stay the same message; a place, a time, a turn or a new file is a new send", () => {
  const how = (e, over) => { const o = open(e); return unsentSave({ ...o.i, ...over }, o.edit, e); };
  assert.equal(how(row("a")), "nothing");
  assert.equal(how(row("a"), { prompts: ["other"] }), "words");
  assert.equal(how(row("a"), { prompts: ["other", "then this"] }), "send", "a typed message has one turn");
  assert.equal(how(work(), { prompts: ["other", "then this"] }), "words", "work carries its whole chain");
  assert.equal(how(row("a"), { when: { kind: "idle" } }), "send");
  assert.equal(how(row("a"), { target: { kind: "repo", cwd: "/repo" } }), "send");
  assert.equal(how(row("a"), { prompts: ["see .claude/inbox/new.jpg"] }), "send", "the file has to go ahead of the words");
  assert.equal(how(row("a", { text: "see .claude/inbox/old.jpg" }), { prompts: ["look at .claude/inbox/old.jpg"] }), "words");
  assert.equal(how(row("a", { status: "failed" })), "send", "unchanged too: a tap on it sends it");
});

test("a message on its way can't be changed, and says so; the button names what its tap does", () => {
  const o = open(row("a")), why = (e, over = {}) => unsentBlocker({ ...o.i, prompts: ["other"], ...over }, o.edit, e ? [e] : [], null, null);
  assert.equal(why(row("a")), null);
  assert.equal(why(row("a", { status: "pending" })), UNSENT_GOING);
  assert.match(why(row("a", { relayedAt: 5 })), /already sent it/);
  assert.ok(why(row("a"), { prompts: [" "] }));
  assert.equal(why(row("a"), { when: { kind: "held" }, target: { kind: "repos", dirs: ["/a"] } }), UNSENT_TAP);
  const label = (e, over = {}) => { const x = open(e); return unsentLabel({ ...x.i, ...over }, x.edit, [e], names, null); };
  assert.deepEqual([label(row("a")), label(row("a"), { prompts: ["other"] }), label(work({ hold: true }), { target: { kind: "repo", cwd: "/other" } })], ["Save", "Save", "Save"]);
  assert.match(label(row("a"), { when: { kind: "idle" } }), /fix-e2e/);
  assert.match(label(row("a", { status: "failed" })), /fix-e2e/);
});

/** Save `over` on the row `id` of a real queue, its flusher and verbs included. */
async function save(rows, id, over, fn) {
  const h = await makeHarness({ rows, sessions: live, status: "closed" });
  try {
    Object.assign(h.c, verbFns({ ...h.c, showToast() {}, sessions: live, setCompose() {}, setActiveId() {}, repoForCwd: () => null }));
    const o = open(h.entry(id));
    const r = settleEdit({ ...o.i, ...over }, o.edit, { ...h.c, wireLaunch: (l) => l });
    await fn(r, h);
  } finally { h.restore(); }
}

test("changed words are rewritten in place: one message, its own ackId, its place in the line", async () => {
  await save([row("a"), row("b")], "a", { prompts: ["the new words"] }, (r, h) => {
    assert.equal(r, "saved");
    assert.deepEqual(h.outbox().map((e) => [e.ackId, e.text]), [["a", "the new words"], ["b", "words of b"]]);
  });
  await save([work({ steps: ["one", "two"] })], "b", { prompts: ["uno", "two", "three"] }, (r, h) => {
    assert.deepEqual([r, h.entry("b").text, h.entry("b").steps], ["saved", "uno", ["uno", "two", "three"]]);
  });
  await save([op({ t: "session.create", cwd: "/repo", prompt: "go" })], "o", { prompts: ["stop"] }, (r, h) => {
    assert.deepEqual([r, h.entry("o").op.prompt, h.entry("o").op.ackId], ["saved", "stop", "o"]);
  });
});

test("a rewrite of a chain's first words in the queue list runs the new ones", async () => {
  const h = await makeHarness({ rows: [work({ steps: ["one", "two"] })], status: "closed" });
  try {
    verbFns({ ...h.c, showToast() {}, sessions: [], setCompose() {}, repoForCwd: () => null }).editQueued("b", "uno");
    assert.deepEqual(h.entry("b").steps, ["uno", "two"]);
  } finally { h.restore(); }
});

test("one that waits for a tap still does after it is moved", async () => {
  await save([work({ hold: true })], "b", { target: { kind: "repo", cwd: "/other" } }, (r, h) => {
    assert.equal(r, "saved");
    assert.deepEqual(h.outbox().map((e) => [e.ackId === "b", e.cwd, e.text, e.hold]), [[false, "/other", "one", true]]);
  });
});

test("unchanged, nothing is sent; refused, the row keeps its words; anything else goes to the send path", async () => {
  await save([row("a")], "a", {}, (r, h) => { assert.equal(r, "saved"); assert.equal(h.entry("a").text, "words of a"); });
  await save([row("a", { status: "pending" })], "a", { prompts: ["new"] }, (r, h) => { assert.equal(r, "refused"); assert.equal(h.entry("a").text, "words of a"); });
  await save([row("a")], "a", { when: { kind: "idle" } }, (r, h) => { assert.equal(r, "send"); assert.equal(h.outbox().length, 1); });
});

test("a rule nobody changed sends nothing; a part-way send leaves no edit behind", () => {
  const s = seedFromSchedule({ id: "s1", rule: { kind: "weekly", hour: 9, minute: 0, days: [1], offsetMin: 0 }, graceMin: 30, name: "", action: { kind: "backlog", repoDir: "/repo", text: "run" } });
  const i = { prompts: s.prompts, target: s.target, when: s.when, sequential: false };
  assert.equal(settleEdit(i, s.edit, {}), "saved");
  assert.equal(settleEdit({ ...i, prompts: ["walk"] }, s.edit, {}), "send");
  assert.equal(seedAfterCut(s, { prompts: ["rest"], target: s.target, when: { kind: "idle" } }).edit, undefined);
});

const parked = () => row("a", { armed: false });
const onWire = (h) => h.sends().map((f) => f.data ?? f.text);

test("a parked message is never typed ahead of the copy that replaces it", async () => {
  await save([parked()], "a", { when: { kind: "held" } }, (r, h) => {
    assert.equal(r, "saved");
    assert.ok(!h.sends().some((f) => f.ackId === "a"), "the old row stayed off the wire");
    assert.deepEqual(h.outbox().map((e) => [e.ackId === "a", e.mode, e.hold]), [[false, "backlog", true]]);
  });
  const h = await makeHarness({ rows: [parked()] });
  try {
    const typed = (text) => () => h.fns.submitInput("s1", "/repo", text, "prompt");
    assert.equal(withRowAside("a", h.c, typed("the new words"), (went) => !went), true);
    assert.ok(!h.sends().some((f) => f.ackId === "a"));
    assert.ok(JSON.stringify(onWire(h)).includes("the new words"), "the copy went out");
  } finally { h.restore(); }
});

test("a refused replacement leaves the row exactly as it was", async () => {
  const h = await makeHarness({ rows: [parked()] });
  try {
    const before = h.entry("a");
    assert.equal(withRowAside("a", h.c, () => false, (went) => !went), false);
    assert.equal(h.entry("a"), before);
    assert.deepEqual(h.sends(), []);
  } finally { h.restore(); }
});
