/**
 * `sendSeeds.ts` — what the Send sheet opens on when a row already exists.
 * The failures pinned here lose words or a decision: a seed carrying one turn
 * of a three-turn chain deletes the other two on save, a seed without
 * `scheduleId` saves a SECOND copy, and a dropped launch/budget clears it.
 *
 *     node --test packages/web/src/core/send/sendSeeds.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_GRACE_MIN } from "@waterplane/shared";
import { retimeSeedWhen, seedFromIntent, seedFromSchedule, sendTargetFor } from "./sendSeeds.ts";
import { editLabel, ruleBlocker, EDIT_OFFLINE, EDIT_RULE_TIME } from "../../sendIntent.ts";

const weekly = { kind: "weekly", hour: 9, minute: 0, days: [1], offsetMin: 0 };
const intent = (over = {}) => ({
  id: "i_1", cwd: "/r/app", state: "queued", title: "", label: "",
  payload: { kind: "prompt", steps: ["one", "two", "three"] },
  target: { kind: "repo" }, trigger: { kind: "at", rule: weekly, graceMin: 30 },
  ...over,
});
/** One that waits in the backlog. */
const item = (over = {}) => intent({ trigger: { kind: "idle" }, createdAt: 1, ...over });

test("sendTargetFor: a live session wins, a dead one falls back to its repo, nothing to nothing", () => {
  const sessions = [{ id: "s1", cwd: "/r/app", running: true }, { id: "s2", cwd: "/r/old", running: false }];
  assert.deepEqual(sendTargetFor(sessions, "s1", "/elsewhere"), { kind: "session", sessionId: "s1", cwd: "/r/app" });
  assert.deepEqual(sendTargetFor(sessions, "s2", "/r/old"), { kind: "repo", cwd: "/r/old" }, "a session id is per-boot: never offered once it stopped");
  assert.deepEqual(sendTargetFor(sessions, "gone", "/r/x"), { kind: "repo", cwd: "/r/x" });
  assert.equal(sendTargetFor(sessions, undefined, undefined), undefined);
});

test("seedFromIntent: the WHOLE chain, the row's id (an upsert, never a copy), its clock", () => {
  const s = seedFromIntent(intent());
  assert.deepEqual(s.prompts, ["one", "two", "three"]);
  assert.equal(s.scheduleId, "i_1");
  assert.equal(s.cwdHint, "/r/app");
  assert.equal(s.origin, undefined, "the sheet's title says Edit");
  assert.deepEqual(s.edit, { kind: "rule", id: "i_1", was: { prompts: s.prompts, target: s.target, when: s.when } });
  assert.deepEqual(s.when, { kind: "at", rule: weekly, graceMin: 30, name: undefined, waitUntilFree: undefined });
  assert.deepEqual(s.target, { kind: "repo", cwd: "/r/app" });
});

test("seedFromIntent: the row's own answers come back with it (close/flag/budget/launch)", () => {
  const budget = { maxUsd: 2 };
  const launch = { model: "opus" };
  const s = seedFromIntent(intent({ closeWhenDone: false, flagWhenDone: true, budget, launch }));
  assert.deepEqual(s.target, { kind: "repo", cwd: "/r/app", closeWhenDone: false, flagWhenDone: true, budget, launch });
  const sweep = seedFromIntent(intent({ target: { kind: "repos", dirs: ["/a", "/b"] }, budget, launch, flagWhenDone: true }));
  assert.deepEqual(sweep.target, { kind: "repos", dirs: ["/a", "/b"], budget, launch, flagWhenDone: true });
});

test("seedFromIntent: only a TYPED name is carried; wait-until-free needs serial AND holdForHost", () => {
  assert.equal(seedFromIntent(intent({ label: "nightly" })).when.name, "nightly");
  // The host's derived title (the text's head) is not a decision anybody made.
  assert.equal(seedFromIntent(intent({ title: "one" })).when.name, undefined);
  assert.equal(seedFromIntent(intent({ serial: true, holdForHost: true })).when.waitUntilFree, true);
  assert.equal(seedFromIntent(intent({ holdForHost: true })).when.waitUntilFree, undefined);
  assert.equal(seedFromIntent(intent({ trigger: { kind: "at", rule: weekly } })).when.graceMin, DEFAULT_GRACE_MIN);
});

test("R-queue-035 an item opens on what it really waits for, so a save of its words can't start it", () => {
  const whenIs = (over) => seedFromIntent(item(over)).when;
  assert.deepEqual(whenIs({}), { kind: "idle" });
  assert.deepEqual(whenIs({ trigger: { kind: "now" } }), { kind: "now" });
  assert.deepEqual(whenIs({ trigger: { kind: "after", id: "i_0", title: "the first", onlyIfOk: true } }), { kind: "after", id: "i_0", title: "the first", onlyIfOk: true });
  assert.deepEqual(whenIs({ manual: true }), { kind: "held" }, "held: nothing starts it, whatever its trigger says");
  const at = Date.now() + 3_600_000, once = { kind: "at", rule: { kind: "once", at }, graceMin: 30 };
  assert.equal(whenIs({ trigger: once }).rule.at, at);
  for (const trigger of [{ kind: "idle" }, { kind: "now" }, once, { kind: "budget", window: "weekly" }]) {
    const s = seedFromIntent(item({ trigger }));
    assert.equal(s.edit.row.id, "i_1"); assert.equal(s.scheduleId, "i_1"); assert.equal(s.origin, undefined, "its title says Edit");
  }
});

test("R-queue-035 an item that waits opens as itself with every turn and its real aim; one that ended, as a new one that says so", () => {
  const s = seedFromIntent(item({ target: { kind: "session", sessionId: "s9" } }), { openWhen: true });
  assert.deepEqual([s.prompts, s.target, s.edit.openWhen], [["one", "two", "three"], { kind: "session", sessionId: "s9", cwd: "/r/app" }, true]);
  for (const state of ["done", "failed", "canceled"]) {
    const n = seedFromIntent(item({ state, manual: true }));
    assert.deepEqual([n.edit, n.scheduleId, n.when], [undefined, undefined, { kind: "idle" }], state);
    assert.match(n.origin, /new item/, state);
    assert.deepEqual(n.prompts, ["one", "two", "three"]);
  }
  const late = seedFromIntent(item({ state: "failed", trigger: { kind: "at", rule: { kind: "once", at: 1 }, graceMin: 30 } }));
  assert.equal(late.edit.openWhen, true, "its time passed: a new one brings the same item back");
  assert.match(late.origin, /did not run/);
});

test("seedFromIntent: a row with no prompt payload still seeds one (empty) turn", () => {
  assert.deepEqual(seedFromIntent(intent({ payload: { kind: "build", buildId: "b" } })).prompts, [""]);
});

test("a rule opens as itself: one for a session stays one, and one that builds has no words to open", () => {
  const s = seedFromIntent(intent({ target: { kind: "session", sessionId: "s9" } }));
  assert.deepEqual([s.target, s.edit.was.target], [{ kind: "session", sessionId: "s9", cwd: "/r/app" }, { kind: "session", sessionId: "s9", cwd: "/r/app" }]);
  assert.equal(s.boxKeeps, true, "closed unchanged, the rule still has the words");
  assert.equal(seedFromIntent(intent({ payload: { kind: "build", buildId: "b" } })).edit, undefined);
  assert.equal(seedFromSchedule({ id: "s_3", rule: weekly, graceMin: 30, name: "", action: { kind: "build", repoDir: "/r/app", buildId: "b", text: "" } }).edit, undefined);
});

test("a rule's save waits for the desktop like any message; taking its repeat away needs the desktop now", () => {
  const row = intent(), s = seedFromIntent(row), why = (over, live, online) => ruleBlocker({ prompts: s.prompts, target: s.target, when: s.when, sequential: false, ...over }, live, null, online);
  assert.equal(why({ prompts: ["other"] }, row, false), null);
  assert.equal(why({ when: { kind: "idle" } }, row, true), null);
  assert.equal(why({ when: { kind: "idle" } }, row, false), EDIT_OFFLINE);
  assert.equal(why({ when: { kind: "idle" } }, null, true), EDIT_RULE_TIME, "sent anyway, the rule would run beside it");
  const label = (when) => editLabel({ prompts: ["x"], target: s.target, when, sequential: false }, s.edit, null);
  assert.deepEqual([label(s.when), label({ ...s.when, name: "morning" }), label({ kind: "idle" })], ["Save", "Save", "Save for when it's free"]);
});

test("seedFromSchedule: the chain, the entry id, the action's answers", () => {
  const launch = { model: "sonnet" };
  const e = {
    id: "s_1", rule: weekly, name: "", waitUntilFree: true,
    action: { kind: "backlog", repoDir: "/r/app", text: "one", steps: ["one", "two"], closeWhenDone: true, flagWhenDone: true, launch },
  };
  const s = seedFromSchedule(e);
  assert.deepEqual(s.prompts, ["one", "two"]);
  assert.equal(s.scheduleId, "s_1");
  assert.equal(s.cwdHint, "/r/app");
  assert.deepEqual(s.target, { kind: "repo", cwd: "/r/app", closeWhenDone: true, flagWhenDone: true, launch });
  assert.equal(s.when.graceMin, DEFAULT_GRACE_MIN);
  assert.equal(s.when.waitUntilFree, true);
});

test("seedFromSchedule: a sweep is aimed at its dirs and hinted at the first", () => {
  const s = seedFromSchedule({ id: "s_2", rule: weekly, graceMin: 60, name: "", action: { kind: "fanout", dirs: ["/a", "/b"], text: "sweep" } });
  assert.deepEqual(s.target, { kind: "repos", dirs: ["/a", "/b"] });
  assert.equal(s.cwdHint, "/a");
  assert.deepEqual(s.prompts, ["sweep"]);
  assert.equal(s.when.graceMin, 60);
});

test("retimeSeedWhen: the first row's own clock, else an hour out", () => {
  const first = intent({ holdForHost: true });
  assert.deepEqual(retimeSeedWhen(first), { kind: "at", rule: weekly, graceMin: 30, waitUntilFree: true });
  assert.deepEqual(retimeSeedWhen(intent()), { kind: "at", rule: weekly, graceMin: 30 });
  const t0 = Date.now();
  const w = retimeSeedWhen(undefined);
  assert.equal(w.kind, "at");
  assert.equal(w.rule.kind, "once");
  assert.ok(w.rule.at >= t0 + 3600e3 && w.rule.at <= Date.now() + 3600e3);
});
