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

const weekly = { kind: "weekly", hour: 9, minute: 0, days: [1], offsetMin: 0 };
const intent = (over = {}) => ({
  id: "i_1", cwd: "/r/app", state: "queued", title: "", label: "",
  payload: { kind: "prompt", steps: ["one", "two", "three"] },
  target: { kind: "repo" }, trigger: { kind: "at", rule: weekly, graceMin: 30 },
  ...over,
});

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
  assert.equal(s.origin, "Editing a schedule");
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

test("seedFromIntent: only a TYPED name is carried; wait-until-free needs serial AND holdForHost; no clock ⇒ no when", () => {
  assert.equal(seedFromIntent(intent({ label: "nightly" })).when.name, "nightly");
  // The host's derived title (the text's head) is not a decision anybody made.
  assert.equal(seedFromIntent(intent({ title: "one" })).when.name, undefined);
  assert.equal(seedFromIntent(intent({ serial: true, holdForHost: true })).when.waitUntilFree, true);
  assert.equal(seedFromIntent(intent({ holdForHost: true })).when.waitUntilFree, undefined);
  assert.equal(seedFromIntent(intent({ trigger: { kind: "now" } })).when, undefined);
  assert.equal(seedFromIntent(intent({ trigger: { kind: "at", rule: weekly } })).when.graceMin, DEFAULT_GRACE_MIN);
});

test("seedFromIntent: a row with no prompt payload still seeds one (empty) turn", () => {
  assert.deepEqual(seedFromIntent(intent({ payload: { kind: "build", buildId: "b" } })).prompts, [""]);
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
