/**
 * `retimePlan.ts` — one new WHEN for many existing rows. Pinned: exactly ONE
 * `intent.update` per ticked id (never two, never a missed row), only the
 * trigger moves, and the slot ask is expected once, for the first row, and only
 * when the move carries a clock.
 *
 *     node --test packages/web/src/core/send/retimePlan.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { retimePlan, retimeTrigger } from "./retimePlan.ts";

const weekly = { kind: "weekly", hour: 9, minute: 0, days: [1], offsetMin: 0 };
const row = (id, cwd, over = {}) => ({ id, cwd, state: "queued", payload: { kind: "prompt", steps: ["x"] }, target: { kind: "repo" }, trigger: { kind: "now" }, ...over });
const repos = { "/r/app": { repoName: "app" } };
const ctx = (over = {}) => ({
  intents: [row("a", "/r/app"), row("b", "/r/app"), row("c", "/r/lib")],
  usage: null, budget: null, repoForCwd: (cwd) => repos[cwd] ?? null,
  ...over,
});

test("one intent.update per id, carrying only the trigger (and the hold's two gates beside a clock)", () => {
  const at = { kind: "at", rule: weekly, graceMin: 30, waitUntilFree: true };
  const p = retimePlan(["a", "b"], at, ctx());
  assert.deepEqual(p.frames, [
    { t: "intent.update", id: "a", patch: { trigger: { kind: "at", rule: weekly, graceMin: 30 }, holdForHost: true, serial: true } },
    { t: "intent.update", id: "b", patch: { trigger: { kind: "at", rule: weekly, graceMin: 30 }, holdForHost: true, serial: true } },
  ]);
  const now = retimePlan(["a"], { kind: "now" }, ctx());
  assert.deepEqual(now.frames, [{ t: "intent.update", id: "a", patch: { trigger: { kind: "now" } } }], "no holdForHost without a clock");
});

test("retimeTrigger: at / after / the two live instructions", () => {
  assert.deepEqual(retimeTrigger({ kind: "after", id: "z", onlyIfOk: true, title: "t" }), { kind: "after", id: "z", onlyIfOk: true, title: "t" });
  assert.deepEqual(retimeTrigger({ kind: "idle" }), { kind: "idle" });
  assert.deepEqual(retimeTrigger({ kind: "at", rule: weekly, graceMin: 5, name: "n" }), { kind: "at", rule: weekly, graceMin: 5 });
});

test("the slot ask: the first row, only for a clock, and not for an unknown row", () => {
  assert.deepEqual(retimePlan(["b", "a"], { kind: "at", rule: weekly, graceMin: 30 }, ctx()).slotAsk, { id: "b", cwd: "/r/app" });
  assert.equal(retimePlan(["a"], { kind: "now" }, ctx()).slotAsk, null);
  assert.equal(retimePlan(["missing"], { kind: "at", rule: weekly, graceMin: 30 }, ctx()).slotAsk, null);
  assert.equal(retimePlan([], { kind: "at", rule: weekly, graceMin: 30 }, ctx()).slotAsk, null);
});

test("the receipt: a clock re-times; no clock says where the rows went, by repo name or folder", () => {
  assert.match(retimePlan(["a", "b"], { kind: "at", rule: weekly, graceMin: 30 }, ctx()).toast, /^re-timed 2 — the same rows, now /);
  const one = retimePlan(["a", "b"], { kind: "now" }, ctx()).toast;
  assert.match(one, /^re-timed 2 — now next in line\. No set time: they go when something frees up in app\.$/, "two rows in one repo name it once");
  const two = retimePlan(["a", "c"], { kind: "now" }, ctx()).toast;
  assert.match(two, /frees up in each repo\.$/, "an unknown repo falls back to its folder name, still counted");
});

test("the held clause only when the budget holds one of THESE rows", () => {
  const held = row("h", "/r/app", { blockReason: "budget" });
  const blocked = { verdict: { blocked: true, resumeAt: null } };
  const c = ctx({ intents: [held, row("a", "/r/app")], budget: blocked });
  assert.match(retimePlan(["h"], { kind: "now" }, c).toast, /— waits for the budget until it clears\.$/);
  assert.doesNotMatch(retimePlan(["a"], { kind: "now" }, c).toast, /waits for the budget/, "a row the budget is not holding is not waiting for it");
  assert.doesNotMatch(retimePlan(["h"], { kind: "now" }, ctx({ intents: [held], budget: { verdict: { blocked: false } } })).toast, /budget/);
});
