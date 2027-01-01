/**
 * `dispatchPlan.ts` — what each arm of `dispatchIntent` is handed. Pinned: the
 * id the hook minted is the id sent (never a second mint here), the whole
 * chain rides every draft, every launch goes through the gate handed in, the
 * re-decide patch carries every field ABSOLUTELY (a replay lands the same row
 * in the same state), and each receipt says what happened — a chained sweep is
 * refused in words, never sent with steps dropped.
 *
 *     node --test packages/web/src/core/send/dispatchPlan.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  budgetFrames, chainDraftOf, chainToast, clockSessionDraft, clockSessionToast, editPatchOf, kindOf,
  repoIdleToast, scheduleCleared, scheduleNote, sendSteps, sessionSendToast, sweepChainRefusal, sweepNowToast, sweepQueuedToast,
} from "./dispatchPlan.ts";

const weekly = { kind: "weekly", hour: 9, minute: 0, days: [1], offsetMin: 0 };
const AT = { kind: "at", rule: weekly, graceMin: 30 };
const AFTER = { kind: "after", id: "i_prev", onlyIfOk: true, title: "migrate" };
const wired = [];
const wire = (o) => { wired.push(o); return { ...o, gated: true }; };

test("sendSteps: trimmed, blanks dropped, head and 40-char label", () => {
  const long = "x".repeat(50);
  assert.deepEqual(sendSteps(["  " + long + " ", "", "  ", "two"]), { steps: [long, "two"], first: long, label: "x".repeat(40) });
  assert.deepEqual(sendSteps(["", " "]), { steps: [], first: "", label: "" });
  assert.equal(kindOf("  /compact"), "command");
  assert.equal(kindOf("fix /tmp"), "prompt");
});

test("budgetFrames: only a real change is sent, by the one frame that has a budget; a session target asks for none", () => {
  const editing = { id: "i_1", budget: { maxUsd: 2 } };
  assert.deepEqual(budgetFrames({ target: { kind: "repo", cwd: "/a", budget: { maxUsd: 2 } }, when: AT }, editing), []);
  assert.deepEqual(budgetFrames({ target: { kind: "repo", cwd: "/a", budget: { maxUsd: 3 } }, when: AT }, editing), [{ t: "backlog.update", id: "i_1", budget: { maxUsd: 3 } }]);
  assert.deepEqual(budgetFrames({ target: { kind: "repo", cwd: "/a" }, when: AT }, editing), [{ t: "backlog.update", id: "i_1", budget: null }], "a cleared cap is a change too");
  assert.deepEqual(budgetFrames({ target: { kind: "session", sessionId: "s", cwd: "/a" }, when: AT }, { id: "i" }), []);
});

test("editPatchOf: the whole decision, every field absolute, launch through the gate or null", () => {
  wired.length = 0;
  const launch = { model: "opus" }, row = { id: "i", label: "one", payload: { kind: "prompt", steps: ["one"] } };
  const p = editPatchOf({ target: { kind: "repo", cwd: "/a", resume: false, launch }, when: AFTER }, ["one", "two"], row, wire);
  assert.deepEqual(p, {
    payload: { kind: "prompt", steps: ["one", "two"] },
    trigger: AFTER,
    target: { kind: "repo" }, cwd: "/a", resume: false,
    closeWhenDone: null, flagWhenDone: null, launch: { model: "opus", gated: true },
    holdForHost: undefined, label: "one",
  });
  assert.deepEqual(wired, [launch]);
  const untouched = editPatchOf({ target: { kind: "repo", cwd: "/a" }, when: { kind: "idle" } }, ["x"], row, wire);
  assert.equal(untouched.launch, null, "null is back on the defaults — absent would keep the old one");
  assert.deepEqual(untouched.trigger, { kind: "idle" });
  const sess = editPatchOf({ target: { kind: "session", sessionId: "s1", cwd: "/a" }, when: { ...AT, waitUntilFree: true } }, ["x"], row, wire);
  assert.deepEqual(sess.target, { kind: "session", sessionId: "s1" });
  assert.deepEqual(sess.trigger, { kind: "at", rule: weekly, graceMin: 30 });
  assert.equal(sess.holdForHost, true);
  assert.equal(sess.launch, undefined);
  assert.equal(editPatchOf({ target: { kind: "session", sessionId: "s1", cwd: "/a" }, when: { kind: "now" } }, ["x"], row, wire).trigger.kind, "now");
  assert.equal(untouched.label, "x", "the app's own slice of the old words is cut again");
  assert.equal("label" in editPatchOf({ target: { kind: "repo", cwd: "/a" }, when: AFTER }, ["x"], { ...row, label: "Nightly" }, wire), false, "a given name stays");
});

test("clockSessionDraft: the minted id, the whole chain, pinned and auto", () => {
  const d = clockSessionDraft({ kind: "session", sessionId: "s1", cwd: "/a" }, AT, ["one", "two"], "one", "i_given");
  assert.deepEqual(d, {
    id: "i_given", cwd: "/a", payload: { kind: "prompt", steps: ["one", "two"] },
    target: { kind: "session", sessionId: "s1" }, trigger: { kind: "at", rule: weekly, graceMin: 30 },
    holdForHost: undefined, auto: true, pinned: true, label: "one",
  });
  assert.equal(clockSessionDraft({ kind: "session", sessionId: "s1", cwd: "/a" }, { ...AT, waitUntilFree: true }, ["x"], "x", "i").holdForHost, true);
  assert.match(clockSessionToast(true, 2, null), /^Not sent yet · 2 turns — it reaches the desktop when the link is back, then waits for when its window opens$/);
  assert.match(clockSessionToast(false, 1, null), /^It starts by itself: when its window opens — it goes to that session/);
});

test("scheduleCleared: only a row that HAD a cap and lost it sends null", () => {
  assert.deepEqual(scheduleCleared({ budget: { maxUsd: 1 } }, { kind: "repo", cwd: "/a" }), { budget: null });
  assert.deepEqual(scheduleCleared({ budget: { maxUsd: 1 } }, { kind: "repo", cwd: "/a", budget: { maxUsd: 1 } }), {});
  assert.deepEqual(scheduleCleared(null, { kind: "repo", cwd: "/a" }), {});
  assert.deepEqual(scheduleCleared({}, { kind: "repos", dirs: [] }), {});
});

test("scheduleNote: a chained sweep says what was dropped, a timed one-off is a backlog receipt, else the schedule's", () => {
  const base = { sweep: false, steps: 1, timed: false, offline: false, where: "", nextAt: null };
  assert.deepEqual(scheduleNote({ ...base, sweep: true, steps: 3, timed: true }),
    { kind: "toast", text: "the first step starts at its time — a sweep is ONE prompt, so the other 2 were dropped" });
  assert.deepEqual(scheduleNote({ ...base, timed: true, offline: true, steps: 2 }),
    { kind: "receipt", text: "Not sent yet · 2 turns. It is saved to the backlog when the link is back.", open: "backlog" });
  assert.deepEqual(scheduleNote({ ...base, timed: true, where: " in app" }),
    { kind: "receipt", text: "It starts by itself in app: when its window opens. It is in the backlog.", open: "backlog" });
  assert.deepEqual(scheduleNote({ ...base, offline: true }), { kind: "toast", text: "not sent yet — the schedule is saved when the link is back" });
  assert.deepEqual(scheduleNote(base),
    { kind: "receipt", text: "It starts by itself, once the first usage reading is in (about a minute).", open: "schedules" });
  const r = scheduleNote({ ...base, nextAt: Date.now() + 3600e3 });
  assert.equal(r.open, "schedules");
  assert.match(r.text, /^It starts by itself: .+\.$/);
});

test("chainDraftOf: minted id, the whole chain, lane by target, launch through the gate", () => {
  wired.length = 0;
  const launch = { model: "opus" };
  const repo = chainDraftOf({ target: { kind: "repo", cwd: "/a", resume: true, closeWhenDone: true, launch, budget: { maxUsd: 1 } }, when: AFTER },
    AFTER, ["one", "two"], "one", "i_given", wire);
  assert.equal(repo.cwd, "/a");
  assert.equal(repo.lane, "/a");
  assert.deepEqual(repo.draft, {
    id: "i_given", cwd: "/a", payload: { kind: "prompt", steps: ["one", "two"] }, target: { kind: "repo" },
    trigger: AFTER, serial: true, auto: true, pinned: undefined, resume: true, closeWhenDone: true,
    flagWhenDone: undefined, budget: { maxUsd: 1 }, launch: { model: "opus", gated: true }, label: "one",
  });
  assert.deepEqual(wired, [launch]);
  const sess = chainDraftOf({ target: { kind: "session", sessionId: "s1", cwd: "/b" }, when: AFTER }, AFTER, ["x"], "x", "i2", wire);
  assert.equal(sess.lane, "s1", "a session chain rides the session's lane");
  assert.equal(sess.cwd, "/b");
  assert.deepEqual(sess.draft.target, { kind: "session", sessionId: "s1" });
  assert.equal(sess.draft.pinned, true);
  assert.equal(sess.draft.serial, undefined);
  assert.equal("launch" in sess.draft, false);
  const sweep = chainDraftOf({ target: { kind: "repos", dirs: ["/c", "/d"] }, when: AFTER }, AFTER, ["x"], "x", "i3", wire);
  assert.equal(sweep.cwd, "/c");
  assert.deepEqual(sweep.draft.target, { kind: "repos", dirs: ["/c", "/d"] });
  assert.equal(chainDraftOf({ target: { kind: "repos", dirs: [] }, when: AFTER }, AFTER, ["x"], "x", "i4", wire).cwd, "");
});

test("the arms' receipts, word for word", () => {
  assert.equal(sweepChainRefusal(2), "a sweep is ONE prompt — the other 1 step would be dropped, so nothing was sent");
  assert.equal(sweepChainRefusal(4), "a sweep is ONE prompt — the other 3 steps would be dropped, so nothing was sent");
  assert.equal(chainToast(false, 1, "migrate"), "It starts by itself — after “migrate” finishes");
  assert.equal(chainToast(true, 3, undefined), "Not sent yet · 3 turns — it reaches the desktop when the link is back, then waits for the item before it");
  assert.equal(sessionSendToast(false, false, 1), "sent");
  assert.equal(sessionSendToast(false, true, 3), "on the desktop — it starts by itself when this session is free · 2 more after it");
  assert.equal(sessionSendToast(true, true, 2), "not sent yet — it reaches the desktop when the link is back · 1 more after it", "offline wins over idle");
  assert.equal(repoIdleToast(false, 2), "It starts by itself · 2 turns · a new session when this repo is free");
  assert.equal(repoIdleToast(true, 1), "Not sent yet · it reaches the desktop when the link is back");
  assert.equal(sweepNowToast(false, 3, 2), "a sweep is ONE prompt — the other 2 steps were dropped", "dropped steps are said even online");
  assert.equal(sweepNowToast(true, 1, 2), "not sent yet — the sweep runs when the link is back");
  assert.equal(sweepNowToast(false, 1, 1), "fanning out to 1 repo");
  assert.equal(sweepQueuedToast(false, 2, 2), "In the backlog of 2 repos · 2 turns each — one at a time in each");
  assert.equal(sweepQueuedToast(true, 1, 1), "Not sent yet · 1 repo when the link is back");
});
