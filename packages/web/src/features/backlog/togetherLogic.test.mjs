/**
 * The page of the items that start together (`togetherLogic.ts`), R-automation-081.
 *
 * Pinned, each silent when broken:
 *   • the number in the head, the items on the page and the ids a check is sent with are one list, off the live backlog;
 *   • an item that was re-timed, started or removed leaves the page; a group moved as a whole stays on it;
 *   • `earlier` / `later` are offered only where the trade really changes what starts first;
 *   • the check is in exactly one state, and an older undecided check or a full budget is said in words.
 *
 *     node --test packages/web/src/features/backlog/togetherLogic.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHECK_ASKED, CHECK_ASKED_HELD, CHECK_ASKED_WAITS, TOGETHER_ALONE, TOGETHER_LINE_UP, TOGETHER_OFFLINE, atOnce, checkHeldWords, checkView, foundParts, heldBySwitch, movesOf, oneByOne,
  ownStart, startOrder, togetherAtOnce, togetherAutoOff, togetherCheck, togetherNow, togetherTitle, togetherWhen,
} from "./togetherLogic.ts";
import { slotAskFor, slotChecks } from "../../slotCheck.ts";

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const RESET = new Date(2026, 11, 31, 20, 0).getTime();
const NOW = RESET - 5 * HOUR;
const REPO = "/r/app";

const win = (id, order, extra = {}, offsetMin = 0) => ({
  id, text: `do ${id}`, status: "queued", repoDir: REPO, createdAt: order, order,
  at: { rule: { kind: "window", window: "weekly", edge: offsetMin < 0 ? "before" : "after", offsetMin, oneShot: true }, graceMin: 60, nextAt: RESET + offsetMin * MIN },
  ...extra,
});
const once = (id, order, at, extra = {}) => ({
  id, text: `do ${id}`, status: "queued", repoDir: REPO, createdAt: order, order, at: { rule: { kind: "once", at }, graceMin: 60, nextAt: at }, ...extra,
});
const aimOn = (items, added = null) => ({ check: slotChecks(items, REPO)[0], added });
const ids = (rows) => rows.map((r) => r.id);
/** Every item takes its turn in the repo. */
const line = () => ({ auto: true, serial: true });

// ── the group ────────────────────────────────────────────────────────────────

test("the head's number, the items and the ids a check is sent with are one list, off the list as it is now", () => {
  const items = [win("a", 1), win("b", 2), win("new", 3), once("lone", 4, RESET + DAY), win("else", 5, { repoDir: "/r/other" })];
  const ask = slotAskFor(items, REPO, "new", false);
  const aim = { check: ask.check, added: ask.id };
  const g = togetherNow(items, aim);
  assert.deepEqual(ids(g.items), ["a", "b", "new"]);
  assert.equal(togetherTitle(g.items.length), "3 start together");
  assert.deepEqual(togetherCheck(aim, g.slot).ids, ["a", "b", "new"]);
  assert.match(togetherWhen(aim, g.slot, NOW), /^Thu .*20:00, at the weekly reset · in\u00a05h$/);
  // One more lands on the same reset while the page is open: it is counted and listed at once.
  assert.deepEqual(ids(togetherNow([...items, win("late", 6)], aim).items), ["a", "b", "new", "late"]);
});

test("an item that was re-timed, started or removed leaves the page; with one left nothing else starts with it", () => {
  const items = [win("a", 1), win("b", 2), win("c", 3)];
  const aim = aimOn(items);
  assert.deepEqual(ids(togetherNow([items[0], once("b", 2, RESET + DAY), items[2]], aim).items), ["a", "c"]);
  assert.deepEqual(ids(togetherNow([items[0], { ...items[1], status: "running" }, items[2]], aim).items), ["a", "c"]);
  const one = togetherNow([items[0]], aim);
  assert.deepEqual(ids(one.items), ["a"]);
  assert.equal(togetherTitle(1), "Starts alone");
  assert.equal(togetherTitle(0), "Nothing waits here");
  assert.match(TOGETHER_ALONE, /^Nothing else starts with it/);
  // None left, and one of them alone somewhere else is not this group.
  assert.deepEqual(togetherNow([once("a", 1, RESET + DAY)], aim), { slot: null, items: [] });
  assert.match(togetherWhen(aim, null, NOW), /20:00, at the weekly reset/, "the moment it was opened on is still named");
});

test("the group moved as a whole stays on the page, at its new time", () => {
  const items = [win("a", 1), win("b", 2)];
  const aim = aimOn(items);
  const g = togetherNow([once("a", 1, RESET + DAY), once("b", 2, RESET + DAY)], aim);
  assert.deepEqual(ids(g.items), ["a", "b"]);
  assert.equal(g.slot.at, RESET + DAY);
  assert.doesNotMatch(togetherWhen(aim, g.slot, NOW), /reset/);
  // Another group that came to stand at the old moment is not this one.
  assert.deepEqual(togetherNow([win("x", 1), win("y", 2)], aim).items, []);
});

// ── the order ────────────────────────────────────────────────────────────────

test("they start in list order, also when they come due a few minutes apart; an earlier clock goes first", () => {
  assert.deepEqual(ids(startOrder([win("b", 2), win("a", 1)])), ["a", "b"]);
  // The first one due starts; while it runs the other two come due, and then list order decides.
  assert.deepEqual(ids(startOrder([once("x", 3, RESET), once("y", 2, RESET + 2 * MIN), once("z", 1, RESET + 3 * MIN)])), ["x", "z", "y"]);
  assert.deepEqual(ids(startOrder([win("reset", 1), win("before", 2, {}, -60)])), ["before", "reset"]);
  // One that waits for a tap is started by no clock, so it is not in the group at all, nor in its number.
  const items = [win("tap", 1, { manual: true }), win("a", 2), win("b", 3)];
  assert.deepEqual(ids(togetherNow(items, aimOn(items.slice(1))).items), ["a", "b"]);
});

test("earlier and later are offered only where they change what starts first", () => {
  const items = startOrder([win("a", 1), win("b", 2), win("c", 3)]);
  assert.deepEqual(movesOf(items, 0, line), { later: "b" });
  assert.deepEqual(movesOf(items, 1, line), { earlier: "a", later: "c" });
  assert.deepEqual(movesOf(items, 2, line), { earlier: "b" });
  // An hour apart: no trade of places makes the later clock start first.
  const apart = startOrder([win("reset", 1), win("before", 2, {}, -60)]);
  assert.deepEqual([movesOf(apart, 0, line), movesOf(apart, 1, line)], [{}, {}]);
  // Aimed at a session of its own: another line, so its place among these means nothing.
  const lanes = startOrder([win("a", 1), win("s", 2, { targetSessionId: "s1" })]);
  assert.deepEqual([movesOf(lanes, 0, line), movesOf(lanes, 1, line)], [{}, {}]);
  assert.equal(oneByOne(lanes, line), false);
  assert.equal(oneByOne(items, line), true);
});

test("R-automation-081 items that do not wait for each other are never said to start one after another", () => {
  const items = startOrder([win("a", 1), win("b", 2), win("c", 3)]);
  // A plain timed send carries no `serial`: at 20:00 all of them start, in one folder.
  const none = () => ({ auto: true }), some = (id) => ({ auto: true, serial: id !== "b" });
  assert.deepEqual(ids(atOnce(items, none)), ["a", "b", "c"]);
  assert.equal(oneByOne(items, none), false);
  assert.deepEqual(movesOf(items, 1, none), {}, "a move would change nothing");
  assert.match(togetherAtOnce(3, 3), /^They do not wait/);
  assert.deepEqual(ids(atOnce(items, some)), ["b"]);
  assert.equal(oneByOne(items, some), false);
  assert.match(togetherAtOnce(1, 3), /^1 of these does not wait/);
  assert.deepEqual(atOnce(items, line), []);
  // One alone in the repo has nobody to wait for; a record that is not here yet claims neither.
  assert.deepEqual(atOnce(startOrder([win("a", 1), win("s", 2, { targetSessionId: "s1" })]), none), []);
  assert.deepEqual([atOnce(items, () => undefined), oneByOne(items, () => undefined)], [[], false]);
});

test("the switch in the backlog holds only what no person let go", () => {
  const items = [win("a", 1), win("b", 2)];
  assert.equal(heldBySwitch(items, () => ({ auto: true })), 2);
  assert.equal(heldBySwitch(items, (id) => ({ auto: true, pinned: id === "a" })), 1);
  assert.match(togetherAutoOff(2, 2), /none of these starts by itself\.$/);
  assert.match(togetherAutoOff(1, 2), /1 of these does not start by itself\.$/);
  assert.match(togetherAutoOff(1, 1), /it does not start by itself\.$/);
});

test("an item with a start of its own says it; the others do not repeat the head", () => {
  const items = [win("a", 1), win("before", 2, {}, -60)];
  const { slot } = togetherNow(items, aimOn(items));
  assert.equal(ownStart(items[0], slot, NOW), null);
  assert.match(ownStart(items[1], slot, NOW), /^starts Thu .*19:00$/);
});

// ── the check ────────────────────────────────────────────────────────────────

const LIST = [win("a", 1), win("b", 2), win("c", 3)];
const CHECK = slotChecks(LIST, REPO)[0];
const empty = { rows: [], merges: [], news: [], notes: [] };
const run = (o) => ({ runId: "as_1", repoDir: REPO, status: "done", startedAt: NOW - HOUR, finishedAt: NOW - 30 * MIN, proposal: empty, ...o });
const mine = (o) => run({ scope: CHECK.scope, scopedIds: ["c", "b", "a"], ...o });
const FULL = { blocked: true, state: "over", which: "weekly", pct: 95, max: 95, resumeAt: RESET };
const view = (o = {}) => checkView({
  run: null, check: CHECK, order: ["a", "b", "c"], intents: [], sent: false, online: true, budget: null, startsAt: RESET, now: NOW, ...o,
});
const OLD = run({
  startedAt: NOW - 41 * DAY - HOUR, finishedAt: NOW - 41 * DAY,
  proposal: { ...empty, rows: Array.from({ length: 19 }, (_, i) => ({ id: `old${i}`, verdict: "wanted", evidence: "" })) },
});

test("never checked: the button, and nothing else", () => {
  assert.deepEqual(view(), { state: { kind: "ready", last: null }, older: null });
});

test("a full budget says why and from when, and that this is when these start", () => {
  const v = view({ budget: FULL });
  assert.equal(v.state.kind, "held");
  assert.match(v.state.text, /^The usage budget holds the check: 95% of the weekly window is used, and your budget stops at 95%\. It can run from Thu .*20:00, which is when these start\.$/);
  assert.doesNotMatch(checkHeldWords({ ...FULL, resumeAt: RESET - 2 * HOUR }, RESET, NOW), /when these start/);
  assert.doesNotMatch(checkHeldWords({ ...FULL, resumeAt: null }, RESET, NOW), /It can run/, "an unknown instant is not guessed");
  assert.match(checkHeldWords({ ...FULL, unit: "usd", pct: 12, max: 10 }, RESET, NOW), /\$12(\.00)? is spent this weekly window, and your budget is \$10/);
});

test("an undecided check of other items keeps the button and is asked about once, in numbers", () => {
  const v = view({ run: OLD });
  assert.equal(v.state.kind, "ready");
  assert.equal(v.older.text, "A check of 19 other items from 41 days ago is still undecided.");
  assert.match(v.older.lines[0], /19 other items 41 days ago, and nobody decided it\. Nothing of it was applied\./);
  assert.match(v.older.lines[1], /the 3 that start together/);
  // The owner's own screen: the old one AND a full budget. Both are said; there is no button to ask with.
  const both = view({ run: OLD, budget: FULL });
  assert.equal(both.state.kind, "held");
  assert.ok(both.older);
  // Some of them are here: said, not called other items.
  assert.match(view({ run: run({ scope: CHECK.scope, scopedIds: ["a", "b"], proposal: { ...empty, conflicts: [{ cid: "c", ids: ["a", "b"], why: "x" }] } }) }).older.text, /2 items, 2 of them here/);
  // A group's check that found nothing holds no decision, so it is not in the way.
  assert.equal(view({ run: run({ scope: CHECK.scope, scopedIds: ["a", "b"] }) }).older, null);
});

test("a check that is going: this group's has a door to it, another's says this one can start after it", () => {
  const own = view({ run: mine({ status: "running", startedAt: NOW - 3 * MIN }) });
  assert.deepEqual(own, { state: { kind: "running", text: "Claude is checking them. It started 3 min ago.", door: "watch it" }, older: null });
  const other = view({ run: run({ status: "running", startedAt: NOW - 3 * MIN, scopedIds: ["x", "y"], proposal: undefined }) }).state;
  assert.equal(other.kind, "other");
  assert.match(other.text, /checking 2 other items\. It started 3 min ago, and the check of these can start after it\./);
  assert.match(view({ run: run({ status: "running", proposal: undefined }) }).state.text, /checking this repo's backlog/);
});

test("asked for and not started yet: said, and the button is gone", () => {
  const waits = (o) => [{ id: "as_2", cwd: REPO, state: "queued", payload: { kind: "assess", ids: ["a", "b", "c"], scope: CHECK.scope }, ...o }];
  assert.deepEqual(view({ sent: true }).state, { kind: "asked", text: CHECK_ASKED });
  assert.deepEqual(view({ intents: waits() }).state, { kind: "asked", text: CHECK_ASKED });
  assert.deepEqual(view({ intents: waits({ state: "blocked", blockReason: "budget" }) }).state, { kind: "asked", text: CHECK_ASKED_HELD });
  assert.deepEqual(view({ intents: waits({ state: "blocked", blockReason: "slots" }) }).state, { kind: "asked", text: CHECK_ASKED_WAITS });
  assert.equal(view({ sent: true, run: OLD }).older, null, "the older check is no choice any more");
  assert.equal(view({ sent: true, online: false }).state.kind, "offline", "a tap whose answer the link lost is not a check that is coming");
  assert.equal(view({ intents: waits({ payload: { kind: "assess" } }) }).state.kind, "other");
  assert.equal(view({ intents: waits({ state: "done" }) }).state.kind, "ready");
  assert.equal(view({ intents: waits({ cwd: "/r/other" }) }).state.kind, "ready");
  // The run on file is that very row: the run's own state is the answer.
  assert.equal(view({ run: mine({ runId: "as_2" }), intents: waits({ state: "running" }) }).state.kind, "found");
});

test("finished: one computed sentence and one door; decided or failed: the button again, and what became of the last one", () => {
  const p = { ...empty, conflicts: [{ cid: "c", ids: ["a", "b"], why: "x" }], splits: [{ sid: "s", id: "c", texts: ["1", "2"], rationale: "" }] };
  const f = view({ run: mine({ proposal: p }) }).state;
  assert.deepEqual(f, { kind: "found", decide: true, door: "see it and decide", text: "Checked 30 min ago. Claude found 1 contradiction and 1 item that is two jobs." });
  assert.equal(view({ run: mine({}) }).state.text, "Checked 30 min ago. Claude found nothing to change.");
  // Reading it needs no budget.
  assert.equal(view({ run: mine({ proposal: p }), budget: FULL }).state.kind, "found");
  const done = view({ run: mine({ status: "applied", appliedAt: NOW - 5 * MIN }) });
  assert.deepEqual(done.state, { kind: "ready", last: { text: "You decided a check of these 5 min ago.", door: "see it" } });
  assert.equal(view({ run: mine({ status: "failed" }) }).state.last.text, "The last check of these did not finish.");
  assert.equal(view({ run: mine({ status: "failed" }), budget: FULL }).state.last.door, "see why", "also while the budget holds the next one");
  assert.deepEqual(view({ online: false, run: OLD }), { state: { kind: "offline" }, older: null });
});

test("what was found is counted off the proposal, and another order counts only when it is one", () => {
  const wanted = (...order) => order.map((id, i) => ({ id, verdict: "wanted", evidence: "", rank: i + 1 }));
  assert.deepEqual(foundParts({ ...empty, rows: wanted("a", "b", "c") }, ["a", "b", "c"]), []);
  assert.deepEqual(foundParts({ ...empty, rows: wanted("b", "a", "c") }, ["a", "b", "c"]), ["a better order"]);
  assert.deepEqual(foundParts({
    rows: [{ id: "a", verdict: "done", evidence: "x" }], merges: [{ gid: "g", ids: ["b", "c"], prompt: "", rationale: "" }], news: [{ prompt: "n" }], notes: [],
  }, ["a", "b", "c"]), ["1 item that is not needed any more", "2 items that belong together", "1 item that is missing"]);
  assert.deepEqual(foundParts(null, []), []);
});

test("no new sentence uses a dash as punctuation, or the words this page does not use", () => {
  const all = [view().state, view({ budget: FULL }).state, view({ run: OLD }).older, view({ run: mine({}) }).state, view({ sent: true }).state, TOGETHER_OFFLINE, togetherAutoOff(1, 1), togetherAutoOff(3, 3), togetherAutoOff(2, 3), togetherAtOnce(2, 3), TOGETHER_LINE_UP];
  for (const s of all) {
    const text = JSON.stringify(s);
    assert.doesNotMatch(text, / [-–—] |queued|assessment|\brows?\b|\bslot\b/i, text);
  }
});

