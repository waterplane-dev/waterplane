/**
 * Several items at once: the number on every button is the items its tap acts on, what is left over is said, and two or
 * more never start together.
 *
 *     node --test packages/web/src/features/waiting/pickLogic.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { HOUR, MIN, NOW, TRAIL, blocked, build, failed, launch, list, rule, work } from "../../waiting/waitingHarness.mjs";
import { canPick, pickFoot } from "./pickLogic.ts";
import { BUSY_ASK } from "../../waiting/verbs.ts";

const T = { kind: "at", rule: { kind: "once", at: NOW + HOUR } };
const backlogOf = (is) => new Map(is.map((i) => [i.id, { id: i.id, text: "x", status: i.state === "failed" ? "failed" : "queued", repoDir: i.cwd, ...(i.trigger?.kind === "at" ? { at: i.trigger.rule, nextAt: i.nextAt } : {}) }]));
const items = (is, over) => list({ intents: is, backlog: backlogOf(is.filter((i) => !i.id.startsWith("launch") && !i.id.startsWith("build"))), auto: true, ...over }).items;
const foot = (at, is, o = {}) => pickFoot(at, items(is, { online: o.online ?? true, auto: o.auto === undefined ? true : o.auto }), { online: true, auto: true, ...o });
const keys = (f) => f.acts.map((a) => [a.label, a.items.length]);
const said = (f) => f.says.join(" ");
const tap = (o) => work({ manual: true, ...o });
const missed = (id) => failed("missed — the desktop was busy", { id, trigger: { kind: "at", rule: { kind: "once", at: NOW - HOUR } } });

test("where there is something to pick", () => {
  assert.deepEqual(["tap", "self", "notrun", "finished", "running", "repeats", "unsent"].map((g) => canPick(g, 2)), [true, true, true, true, false, false, false]);
  assert.equal(canPick("tap", 1), false, "one item has its page");
  assert.deepEqual(pickFoot("tap", [], { online: true, auto: true }), { says: ["Tap the ones you mean."], acts: [] });
});

test("one starts now, two or more take their turn and say so", () => {
  const one = foot("tap", [tap()]);
  assert.deepEqual(keys(one), [["remove 1", 1], ["set a time", 1], ["start now", 1]]);
  assert.deepEqual([said(one), one.acts.at(-1).id, one.acts.at(-1).verb], ["", "one", "start"]);
  const three = foot("tap", [tap(), tap(), tap({ cwd: TRAIL })]);
  assert.deepEqual(keys(three), [["remove 3", 3], ["set a time", 3], ["start 3", 3]]);
  assert.equal(three.acts.at(-1).id, "line", "never a start at once");
  assert.equal(said(three), "They start one after another in each repo, not all at once.");
  assert.match(three.acts[0].confirm, /^remove 3/);
});

test("what a verb cannot act on is said, and not counted", () => {
  const f = foot("tap", [tap(), tap(), build({ id: "build1", manual: true })]);
  const label = Object.fromEntries(f.acts.map((a) => [a.id, [a.label, a.items.length]]));
  assert.deepEqual(label.line, ["start 2", 2]);
  assert.deepEqual(label.time, ["set a time for 2", 2]);
  assert.match(said(f), /1 can only be started alone\./);
  assert.match(said(f), /1 cannot get a time\./);
  for (const a of f.acts) { const n = /\d+/.exec(a.label); if (n) assert.equal(Number(n[0]), a.items.length, a.label); }
});

test("switched off: no start for several is offered, and why stands there; one still starts", () => {
  const f = foot("tap", [tap(), tap()], { auto: false });
  assert.ok(!f.acts.some((a) => a.id === "line"));
  assert.match(said(f), /switched off/);
  assert.equal(foot("tap", [tap()], { auto: false }).acts.at(-1).id, "one");
});

test("starts by itself: what has a time goes in line without it, the rest does that already", () => {
  const timed = (id) => blocked("notYet", { id, trigger: T, nextAt: NOW + HOUR });
  const f = foot("self", [timed("a"), timed("b"), work()]);
  assert.deepEqual(f.acts.at(-1).label, "start 2");
  assert.match(said(f), /no longer at their time\. 1 starts that way already\./);
  const free = foot("self", [work(), work()]);
  assert.ok(!free.acts.some((a) => a.main));
  assert.match(said(free), /^They start by themselves already/);
});

test("did not run: put away, try again one after another, and without a time for the missed ones", () => {
  const f = foot("notrun", [failed("x"), failed("x"), missed("m")]);
  assert.deepEqual(keys(f), [["put away 3", 3], ["take the time off 1", 1], ["try 3 again", 3]]);
  assert.match(said(f), /one after another in each repo/);
  const one = foot("notrun", [failed("x")]);
  assert.deepEqual([one.acts.at(-1).label, one.acts.at(-1).id, one.acts.at(-1).verb], ["try again", "one", "again"]);
  const maybe = failed("Instruction sent but not confirmed on screen", { sessionId: "deploy-1" });
  assert.ok(!foot("notrun", [maybe]).acts.some((a) => a.main), "one that may have run is never run again from here");
});

test("finished: remove, and bring back only what was put away", () => {
  const done = () => work({ state: "done", settledAt: NOW - MIN }), away = failed("x", { archived: true });
  assert.deepEqual(keys(foot("finished", [done(), done()])), [["remove 2", 2]]);
  const f = foot("finished", [done(), away]);
  assert.deepEqual(keys(f), [["remove 2", 2], ["bring back 1", 1]]);
  assert.match(said(f), /Only one of them was put away and can be brought back\./);
});

test("without the desktop only what is kept for it is offered, and the rest is said", () => {
  const f = foot("tap", [tap(), tap()], { online: false });
  assert.deepEqual(keys(f), [["start 2", 2]]);
  assert.match(said(f), /not connected, so nothing else can be done/);
  const none = foot("finished", [work({ state: "done", settledAt: NOW })], { online: false });
  assert.deepEqual([none.acts, none.says], [[], ["The desktop is not connected, so nothing can be done here now."]]);
});

test("every sentence is one a person would say", () => {
  const groups = { tap: [tap(), launch({ id: "launch1", manual: true }), build({ id: "build1", manual: true })], self: [work(), launch({ id: "launch2" })], notrun: [failed("x"), missed("m"), build({ id: "build2", state: "failed", settledAt: NOW })], finished: [work({ state: "done", settledAt: NOW }), rule({ state: "done", settledAt: NOW })] };
  for (const [g, is] of Object.entries(groups)) for (const online of [true, false]) for (const auto of [true, false, null]) for (let n = 1; n <= is.length; n++) {
    const f = foot(g, is.slice(0, n), { online, auto }), all = [...f.says, ...f.acts.map((a) => a.label), ...f.acts.map((a) => a.confirm ?? "")].join(" ");
    assert.doesNotMatch(all, /\b(queued?|row|slot|archived?|dismissed|held|clock|gate|intent|fired?|assess)\b|undefined|NaN/i);
    assert.ok(f.says.length + f.acts.length > 0);
    for (const a of f.acts) assert.ok(a.items.length > 0);
  }
});

test("one ticked item beside a busy checkout is asked about first, as its row asks", () => {
  const sessions = [{ id: "s", cwd: work().cwd, running: true, turnActive: true }];
  const one = (over) => pickFoot("tap", items([tap()], over), { online: true, auto: true }).acts.at(-1);
  assert.equal(one({}).ask, undefined);
  assert.equal(one({ sessions }).ask, BUSY_ASK);
});

test("switched off: what failed still goes back in line, and the sentence says it then waits for a tap", () => {
  const f = foot("notrun", [failed("x"), failed("y")], { auto: false });
  assert.deepEqual(f.acts.at(-1).items.length, 2);
  assert.deepEqual([f.acts.at(-1).id, f.acts.at(-1).label], ["line", "try 2 again"]);
  assert.equal(said(f), "They go back in line and then wait for your tap: starting by itself is switched off.");
  assert.match(said(foot("notrun", [failed("x"), build({ id: "build1", state: "failed", settledAt: NOW })], { auto: false })), /^One of them goes back in line and then waits for your tap/);
});
