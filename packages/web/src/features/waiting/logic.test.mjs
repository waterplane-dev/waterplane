/**
 * What a page of the Backlog shows: search, chips, order, time headings, the picker's numbers, the sentences of the bands.
 *
 *     node --test packages/web/src/features/waiting/logic.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { DAY, GARDEN, HOUR, MIN, NOW, TRAIL, at, blocked, build, entry, failed, list, rule, said, session, work } from "../../waiting/waitingHarness.mjs";
import { OPEN_GROUPS, groupOf, openOf } from "../../waiting/index.ts";
import { autoOffWords, backloggable, chipped, chipsOf, goesOn, repoChoices, rowSign, searched, sectionsOf, shownOf, sorted, sortsOf, tappedOn, togetherIn, triable, unsentWords, untimedWork, weekEntries } from "./logic.ts";

const name = (cwd) => cwd.split("/").pop();
const tap = (over) => work({ manual: true, ...over });
const items = (intents, over) => list({ intents, auto: true, ...over }).items;
const ids = (xs) => xs.map((x) => x.id);

test("search: every word, in the text, the repo or the kind, never in how long ago it was", () => {
  const all = items([tap({ id: "a", label: "Sort the beds" }), tap({ id: "b", cwd: TRAIL, label: "Draw the map" }), build({ id: "c" }), failed("Return was swallowed", { id: "d", label: "Old" }), work({ id: "e", state: "done", label: "Done", settledAt: NOW - 2 * DAY })]);
  const find = (q) => ids(searched(all, q, name)).sort();
  assert.deepEqual(find("  MAP draw "), ["b"], "in any order");
  assert.deepEqual(find("map beds nowhere"), []);
  assert.deepEqual(find("trail"), ["b"]);
  assert.deepEqual(find("build"), ["c"]);
  assert.deepEqual(find("never sent"), ["d"]);
  assert.deepEqual(find("days ago"), []);
  assert.equal(searched(all, "   ", name), all);
});

test("value chips: their numbers are the items a tap leaves, and add up to the group", () => {
  const all = groupOf(items([tap({ value: "high" }), tap({ value: "high" }), tap({ value: "low" }), tap()]), "tap");
  const chips = chipsOf("tap", all);
  assert.deepEqual(chips.map((c) => [c.label, c.n]), [["high value", 2], ["low", 1], ["no value set", 1]]);
  for (const c of chips) assert.equal(chipped("tap", all, c.id).length, c.n);
  assert.equal(chips.reduce((n, c) => n + c.n, 0), all.length);
  assert.equal(chipped("tap", all, null), all);
  assert.deepEqual(chipsOf("tap", all.slice(3)), [], "one chip would tell nothing apart");
});

test("outcome chips on Finished", () => {
  const all = groupOf(items([work({ state: "done", settledAt: NOW }), work({ state: "done", settledAt: NOW }), work({ state: "canceled", settledAt: NOW })]), "finished");
  assert.deepEqual(chipsOf("finished", all).map((c) => [c.label, c.n]), [["done", 2], ["called off", 1]]);
  assert.deepEqual(chipsOf("running", all), []);
});

test("orders: value and cost only where something has one, and what has none goes last", () => {
  const many = (over) => items(Array.from({ length: 6 }, (_, i) => tap({ id: `m${i}`, createdAt: NOW - i * HOUR, ...(over[i] ?? {}) })));
  const plain = many({});
  assert.deepEqual(sortsOf("tap", plain), ["newest", "oldest"]);
  assert.deepEqual(sortsOf("tap", plain.slice(0, 3)), [], "few are seen at a glance");
  assert.deepEqual(sortsOf("repeats", plain), []);
  const rated = many({ 1: { value: "low", estimate: "~$40" }, 2: { value: "high", estimate: "~$10" }, 3: { value: "high", estimate: "~$2" } });
  assert.deepEqual(sortsOf("tap", rated), ["newest", "oldest", "value", "cheapest"]);
  assert.deepEqual(ids(sorted(rated, "value")).slice(0, 3), ["m3", "m2", "m1"]);
  assert.deepEqual(ids(sorted(rated, "cheapest")).slice(0, 3), ["m3", "m2", "m1"]);
  assert.deepEqual(ids(sorted(rated, "oldest")), ["m5", "m4", "m3", "m2", "m1", "m0"]);
  assert.equal(sorted(rated, "newest"), rated);
});

test("Starts by itself: its repo, then something else, then each time once; the line is not said twice", () => {
  const timed = (id, t) => work({ id, label: id, trigger: { kind: "at", rule: { kind: "once", at: t } }, nextAt: t, state: "blocked", blockReason: "notYet" });
  const all = groupOf(items([timed("late", at(11, 9)), timed("soon", at(10, 18)), timed("soon2", at(10, 18)), work({ id: "free" }), blocked("afterPending", { id: "other", trigger: { kind: "after", id: "free" } })]), "self");
  const s = sectionsOf(all, NOW, name);
  assert.deepEqual(s.map((x) => [x.head, ids(x.items), x.said]), [
    ["As soon as its repo is free", ["free"], true], ["When something else is ready", ["other"], false],
    ["Today 18:00", ["soon", "soon2"], true], ["Tomorrow 09:00", ["late"], true],
  ]);
});

test("the picker: each repo's number is what its tap shows, and all of them what is open", () => {
  const all = items([tap(), tap(), tap({ cwd: TRAIL }), rule(), work({ cwd: TRAIL, state: "done", settledAt: NOW }), work({ cwd: "/dev/old", state: "done", settledAt: NOW })]);
  const open = repoChoices(all, null, null, name, () => undefined);
  assert.deepEqual(open.map((c) => [c.name, c.n]), [["todo-garden", 3], ["trail-log", 1], ["old", 0]]);
  for (const c of open) assert.equal(OPEN_GROUPS.reduce((n, g) => n + groupOf(all, g, c.cwd).length, 0), c.n);
  assert.equal(openOf(all).length, 4);
  assert.deepEqual(repoChoices(all, "finished", null, name, () => undefined).map((c) => [c.name, c.n]), [["old", 1], ["trail-log", 1]]);
  assert.deepEqual(repoChoices(all, "repeats", TRAIL, name, () => undefined).map((c) => [c.name, c.n]), [["todo-garden", 1], ["trail-log", 0]], "the picked one stays");
});

test("the picker with a repo hidden: its own page counts its items, All repos only what that list shows", () => {
  const { items: shown, aside } = list({ intents: [tap(), tap(), tap({ cwd: TRAIL }), tap({ cwd: TRAIL }), tap({ cwd: TRAIL })], auto: true, cwdVisible: (cwd) => cwd !== TRAIL });
  const named = (picked) => repoChoices(shown, null, picked, name, () => undefined, aside).map((c) => [c.name, c.n]);
  assert.deepEqual(named(null), [["todo-garden", 2]], "a hidden repo is not offered");
  assert.deepEqual(named(GARDEN), [["todo-garden", 2]]);
  assert.deepEqual(named(TRAIL), [["trail-log", 3], ["todo-garden", 2]], "the one being looked at is");
  assert.equal(tappedOn(shown, aside, null, null).length, 2);
  assert.equal(tappedOn(shown, aside, null, TRAIL).length, 3);
  assert.equal(tappedOn(shown, aside, "tap", TRAIL).length, 3);
});

test("two checkouts of one repo are told apart by their branch, and only those", () => {
  const all = items([tap({ id: "a", cwd: "/d/app" }), tap({ id: "b", cwd: "/d/app-fix" }), tap({ id: "c", cwd: TRAIL })]);
  const named = (cwd) => (cwd.startsWith("/d/app") ? "app" : name(cwd)), mark = (cwd) => (cwd === "/d/app" ? undefined : "fix");
  assert.deepEqual(repoChoices(all, null, null, named, mark).map((c) => c.name).sort(), ["app", "app · fix", "trail-log"]);
});

test("not sent yet, in one sentence: what the desktop refused, then that it did not answer, then when it goes", () => {
  const unsent = (es, over) => list({ outbox: es, sessions: [session({ cwd: GARDEN })], ...over }).unsent;
  const old = { ts: NOW - 5 * MIN };
  assert.equal(unsentWords(unsent([entry(old)], { online: false }), false), "It goes out when the desktop is back.");
  assert.equal(unsentWords(unsent([entry(old), entry(old)], { online: false }), false), "They go out when the desktop is back.");
  assert.equal(unsentWords(unsent([entry({ ...old, status: "failed", failure: "noack" })]), true), "The desktop did not answer.");
  // One refusal is not the reason of the others, and it does not take away when they go.
  const no = (reason) => entry({ ...old, status: "failed", failState: "refused", reason });
  assert.equal(unsentWords(unsent([no("no room")]), true), "The desktop said no: no room.");
  assert.equal(unsentWords(unsent([no("no room"), entry(old), entry(old)]), true), "1 of them: the desktop said no: no room.");
  assert.equal(unsentWords(unsent([no("no room"), entry(old), entry(old)], { online: false }), false), "1 of them: the desktop said no: no room. The others go out when the desktop is back.");
  assert.equal(unsentWords(unsent([no("no room"), no("no such repo")]), true), "The desktop said no to 2 of them.");
});

test("a heading says what a search or a chip hides", () => {
  assert.deepEqual([shownOf(7, 7), shownOf(1, 7), shownOf(0, 4)], ["7", "1 of 7", "0 of 4"]);
});

test("a row is drawn again for what it shows, not for every tick", () => {
  const one = (now) => list({ now, intents: [tap({ id: "x", createdAt: NOW - 3 * DAY })] }).items[0];
  assert.equal(rowSign(one(NOW)), rowSign(one(NOW + 10_000)));
  assert.notEqual(rowSign(one(NOW)), rowSign(one(NOW + 2 * DAY)));
});

test("what starts together stands under the first of its times, once", () => {
  const timed = (id, t) => work({ id, trigger: { kind: "at", rule: { kind: "once", at: t } }, nextAt: t, state: "blocked", blockReason: "notYet" });
  const ten = at(10, 20), all = items([work({ id: "free" }), timed("a", ten), timed("b", ten), timed("c", ten + 3 * MIN), timed("d", at(10, 23))]);
  const s = sectionsOf(all, NOW, name);
  const check = (ids) => ({ repoDir: GARDEN, ids, scope: { kind: "slot", key: ids.join() }, kind: "at", at: ten });
  const got = togetherIn(s, [check(["a", "b", "c"]), check(["x", "y"])]);
  assert.deepEqual([...got].map(([k, v]) => [s.find((x) => x.key === k).items[0].id, v.map((c) => c.ids.length)]), [["a", [3]]]);
});

test("the week picture: everything with a time, and nothing else", () => {
  const all = items([work({ id: "free" }), work({ id: "a", trigger: { kind: "at", rule: { kind: "once", at: NOW + HOUR } }, nextAt: NOW + HOUR }), rule({ id: "r" })]);
  assert.deepEqual(weekEntries(all).map((e) => e.id).sort(), ["a", "r"]);
  const a = weekEntries(all).find((e) => e.id === "a");
  assert.deepEqual([a.name, a.nextAt, a.enabled, a.rule.kind], ["Sort the beds by sowing date", NOW + HOUR, true, "once"]);
});

test("try again: only what the desktop would take again", () => {
  const un = (o) => list({ outbox: [entry(o)] }).unsent[0];
  assert.equal(triable(un({})), false, "it has not failed");
  assert.equal(triable(un({ status: "failed", failState: "other", reason: "gave up", failedAt: NOW - HOUR })), true);
  assert.equal(triable(un({ status: "failed", failState: "refused", reason: "that repo is gone", failedAt: NOW - HOUR })), false);
});

test("a row is drawn again when its button starts to ask first", () => {
  const one = (sessions) => list({ intents: [tap({ id: "x" })], sessions }).items[0];
  assert.notEqual(rowSign(one([])), rowSign(one([session({ turnActive: true })])));
});

test("change the order takes every item without a time: an agent's stays under its repo, a budget-held one too", () => {
  const all = items([work({ id: "mine" }), work({ id: "agent", origin: "agent" }), blocked("budget", { id: "held" })]);
  const s = sectionsOf(all, NOW, name);
  assert.deepEqual(s.map((x) => [x.key, x.said, x.items.map((i) => i.id).sort()]), [["repo", false, ["agent", "mine"]], ["else", false, ["held"]]]);
  assert.deepEqual(untimedWork(all).map((i) => i.id).sort(), ["agent", "held", "mine"]);
});

test("the switched-off band names what goes on: only what the switch does not hold", () => {
  const swept = rule({ auto: undefined, target: { kind: "repos", dirs: ["/a", "/b"] } });
  const at = (is) => list({ intents: is, auto: false }).items.filter((it) => it.group === "repeats");
  assert.deepEqual(at([swept]).map(goesOn), [true]);
  assert.deepEqual(at([rule()]).map(goesOn), [false], "the switch holds it");
  assert.deepEqual(at([rule({ auto: undefined }, { paused: true })]).map(goesOn), [false]);
  const say = (...a) => { const w = autoOffWords(...a); return w.head + w.rest; };
  assert.equal(say(0, 0), "Nothing starts by itself: switched off");
  assert.equal(say(0, 1), "Starting by itself is switched off. 1 that repeats goes on.");
  assert.equal(say(2, 2), "Starting by itself is switched off, except for what is listed below. 2 that repeat go on.");
});

test("into the backlog: words that failed or whose session is closed, never what may have run", () => {
  const failed = { status: "failed", failState: "other", failedAt: NOW - HOUR };
  const can = (e, over) => { const it = said(entry(e), over); return !!it && backloggable(it); };
  assert.equal(can(failed), true);
  assert.equal(can({ ...failed, failState: "refused" }), true);
  assert.equal(can({}, { sessions: [], goneLanes: new Set(["deploy-1"]) }), true, "its session is closed");
  assert.equal(can({}), false, "it still goes out by itself");
  for (const o of [{ failState: "unconfirmed" }, { failState: "unsubmitted" }, { relayedAt: NOW - HOUR }, { mode: "upload", upload: { relPath: "x.png", name: "x.png" } },
    { answer: { fingerprint: "f", question: "q", label: "2" } }, { kind: "command" }]) assert.equal(can({ ...failed, ...o }), false, JSON.stringify(o));
});
