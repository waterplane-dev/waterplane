/**
 * What an item's page says beside its words: each fact only when it applies, and never one that stands elsewhere on
 * the same page; and which verbs stand in the footer, which inside More.
 *
 *     node --test packages/web/src/features/waiting/facts.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { atEndOf, atEndWords, footCant, footOf, detailWords, itemOn, moreFacts, moreWords, placeTitle, ranWords, restOf, topDoor, topLine, wordsOf } from "./facts.ts";
import { HOUR, MIN, NOW, at, blocked, build, entry, failed, launch, one, rule, said, session, sweep, work } from "../../waiting/waitingHarness.mjs";

const sessions = [session()];

test("the top line of a refused message gives the desktop's whole reason, on the page and the sheet", () => {
  const reason = "the desk's input box already holds text somebody typed there, so send it or clear it first";
  const it = said(entry({ status: "failed", failState: "refused", reason, failedAt: NOW - HOUR }));
  for (const surface of ["page", "sheet"]) assert.equal(topLine(it, surface), `The desktop said no: ${reason}.`);
});
const world = (over = {}) => ({ now: NOW, surface: "page", ruleName: () => null, itemTitle: () => null, ...over });
const facts = (it, over) => moreFacts(it, world(over));
const ids = (it, over) => facts(it, over).map((f) => f.id);
const text = (it, id, over) => facts(it, over).find((f) => f.id === id)?.text;
const T = { kind: "at", rule: { kind: "once", at: NOW + HOUR } };
const foot = (it, s = "page") => footOf(it, s).map((v) => v.id);
test("in the sheet, what the footer lost without the desktop has its reason in the footer, once", () => {
  const it = one(work({ manual: true }), { online: false }), cant = footCant(it, "sheet");
  assert.equal(cant?.id, "remove");
  assert.match(cant.blocked, /not connected/);
  assert.ok(!restOf(it, "sheet").some((v) => v.id === "remove"), "and not inside More a second time");
  assert.equal(footCant(one(work({ manual: true })), "sheet"), null);
});
const rest = (it, s = "page") => restOf(it, s).map((v) => v.id);
/** No word the plan took off the screen. */
const BANNED = /\b(queued?|row|slot|rung|assess\w*|archived|dismissed|held|clock|gate|intent|fired?|fires)\b/i;

test("the line on top: why it does not go, one sentence, and nothing when only its time or the tap is missing", () => {
  const top = (i, over, s = "sheet") => topLine(one(i, over), s);
  assert.equal(top(work({ manual: true })), null, "the sheet's When says it waits for the tap");
  assert.equal(top(work({ trigger: T, nextAt: NOW + HOUR })), null, "and its time");
  assert.equal(top(work()), null);
  assert.equal(top(blocked("noSlot")), "It starts when a place is free.");
  assert.equal(top(blocked("sessionGone")), "Its session was closed.");
  assert.equal(top(blocked("budget"), { budgetUntil: at(11, 17) }), "The account is over the usage budget until tomorrow 17:00.");
  for (const auto of [null, false]) assert.equal(top(blocked("gate"), { auto }), "Starting by itself is switched off.");
  assert.equal(top(work({ trigger: T, nextAt: NOW + HOUR }), { auto: false }), "Starting by itself is switched off.", "its page keeps the reason the list says once");
  const no = entry({ mode: "op", op: { t: "intent.run", id: "w" }, status: "failed", failState: "refused", reason: "no room", failedAt: NOW });
  assert.equal(top(blocked("noSlot", { id: "w" }), { outbox: [no] }), "The desktop said no: no room.");
  assert.equal(top(rule({ nextAt: null, blockReason: "gate" }, { paused: true })), "It is paused.");
  assert.equal(top(rule()), null);
  assert.equal(top(failed("the session exited before the task finished"), {}, "page"), "Its session ended before it was done, 3 h ago.");
  assert.equal(top(build({ trigger: T, nextAt: NOW + HOUR }), {}, "page"), "It starts today 15:00.");
  assert.equal(topLine(said(entry()), "sheet"), "Goes out next.");
});

test("its way out: answer, sign in, the session in the way, a full set of sessions, the item before it", () => {
  const door = (i, over) => topDoor(one(i, over))?.go;
  assert.deepEqual(door(blocked("awaitingAnswer", { blockSessionId: "deploy-1" }), { sessions }), { to: "verb", id: "answer" });
  assert.deepEqual(door(blocked("auth", { blockSessionId: "deploy-1" }), { sessions }), { to: "verb", id: "signin" });
  assert.deepEqual(door(blocked("sessionBudget", { blockSessionId: "deploy-1" }), { sessions }), { to: "verb", id: "open" });
  assert.deepEqual(door(blocked("noSlot")), { to: "places" });
  assert.deepEqual(door(work({ trigger: { kind: "after", id: "x1", title: "Build the charts" } })), { to: "item", id: "x1" });
  assert.equal(door(blocked("limit")), undefined, "a wait nobody can shorten has no button");
  assert.equal(door(work({ manual: true })), undefined);
});

test("every fact in the order it is read, each only when it applies", () => {
  const i = failed("a failure nobody mapped, with more to it than the seventy characters that the line on the list has room for", {
    origin: "agent", attempts: 3, requeueCount: 2, requeues: [{ at: at(9, 8), by: "hand", result: { at: 0, ok: false, detail: "the host restarted while it ran" } }],
  });
  const backlog = new Map([[i.id, { id: i.id, text: "x", status: "failed", checkStatus: "partial", checkNote: "two of three", checkedAt: NOW - HOUR, checkDetail: "long", validateStatus: "unclear", validateSteps: [{ label: "Write the test", prompt: "p" }] }]]);
  const it = one(i, { backlog });
  assert.deepEqual(ids(it), ["from", "error", "tries", "earlier", "check", "result", "next"]);
  assert.match(text(it, "from"), /^An agent posted it, added 7 Mar 14:00$/);
  assert.equal(text(it, "check"), "Partly done: two of three, 1 h ago");
  assert.equal(text(it, "result"), "It could not tell");
  assert.deepEqual(facts(it).at(-1).steps, ["Write the test"]);
  assert.match(facts(it).find((f) => f.id === "earlier").long, /^9 Mar 08:00: the host restarted/);
  assert.deepEqual(ids(one(work({ manual: true })), { surface: "sheet" }), ["from"]);
  assert.equal(moreWords(it, world()), "by an agent, what went wrong");
});

test("never a fact twice: what the line on top says is not said again", () => {
  assert.ok(!ids(one(failed("its repo is on fire"))).includes("error"), "the line is that very sentence");
  assert.ok(!ids(one(failed("the session exited before the task finished"))).includes("error"), "the line says it in plainer words");
  assert.equal(text(one(rule({ result: { at: NOW - HOUR, ok: false, detail: "the host restarted while it ran" } })), "last"), "It did not work 1 h ago: The host restarted while it ran.");
  assert.deepEqual(ids(one(build({ manual: true }))), [], "‘added 3 days ago’ is the line on top");
  assert.ok(!ids(one(build({ state: "failed", settledAt: NOW, result: { at: NOW, ok: false, detail: "build failed (exit 1)\nlong output" } }))).includes("error"), "a build's output stands under its words");
});

test("where it came from, with a way there when there is one", () => {
  const from = (over, w) => facts(one(work({ manual: true, ...over })), { surface: "sheet", ...w }).find((f) => f.id === "from");
  assert.deepEqual(from({ origin: "schedule:r1" }, { ruleName: () => "Nightly" }).door.go, { to: "rule", id: "r1", name: "Nightly" });
  assert.deepEqual(from({ origin: "schedule:r1" }, { itemTitle: () => "Write the post" }).door.go, { to: "item", id: "r1" });
  assert.match(from({ origin: "schedule:r1" }).text, /not there any more/);
  assert.match(from({ origin: "proposed:find-flaky" }).text, /^The script ‘find-flaky’ suggested it/);
  assert.match(from({ origin: "peer:mini" }).text, /^Sent here from mini/);
  assert.match(from({ origin: `pad:${at(9, 8)}` }).text, /^The Pad, /);
  assert.match(from({ rescued: { why: "Typed for a session that never opened.", at: NOW } }).text, /^Words that were saved for you, added/);
  assert.equal(from({}).label, "Added", "nobody is named when nobody is known");
});

test("every reason for a wait has its sentence, in the words of the screen", () => {
  const all = ["gate", "budget", "sessionBudget", "sessionGone", "awaitingAnswer", "auth", "limit", "net", "filesMissing", "serial", "sessionBusy", "hostBusy", "noSlot", "localModel"];
  for (const r of all) {
    const why = text(one(blocked(r)), "why", { surface: "sheet" });
    assert.ok(why, r);
    assert.doesNotMatch(why, BANNED, r);
  }
  assert.equal(text(one(blocked("noSlot")), "why", { places: { max: 3, busy: 3 } }), "This desktop lets 3 automatic sessions work at a time, and 3 are at work.");
  assert.match(text(one(blocked("budget")), "why", { budget: "$41 spent this week, over the $40 budget" }), /^\$41 spent/);
  assert.equal(text(one(blocked("fromTomorrow", { blockDetail: "the moon is wrong" })), "why"), "The moon is wrong.", "a newer desktop's reason in its own words");
  assert.match(text(one(work({ trigger: { kind: "after", id: "x", title: "Charts", onlyIfOk: true } })), "why"), /only if ‘Charts’ went well/);
  assert.equal(text(one(work({ trigger: T, nextAt: NOW + HOUR })), "why"), undefined);
});

test("the footer: at most three, the main one last, and none that cannot run now", () => {
  const running = one(work({ state: "running", startedAt: NOW - HOUR, sessionId: "deploy-1" }), { sessions });
  assert.deepEqual(foot(running), ["done", "open"]);
  assert.deepEqual(foot(one(failed("x"))), ["putAway", "edit", "again"]);
  assert.deepEqual(foot(one(work({ state: "done", settledAt: NOW, sessionId: "deploy-1" }), { sessions })), ["edit", "open", "redo"]);
  assert.deepEqual(foot(one(work({ manual: true })), "sheet"), ["remove", "start"]);
  assert.deepEqual(foot(one(rule()), "sheet"), ["remove", "pause", "start"]);
  assert.deepEqual(foot(one(rule({ nextAt: null, blockReason: "gate" }, { paused: true })), "sheet"), ["remove", "resume", "start"]);
  assert.deepEqual(foot(one(blocked("sessionGone")), "sheet"), ["remove"], "another session is picked under To");
  assert.deepEqual(foot(one(sweep(["running"]))), ["followUp"]);
  assert.deepEqual(foot(one(rule({ payload: { kind: "build", cmd: "x", name: "APK" } }))), ["edit", "pause", "start"]);
  const made = [{ repoId: "r", name: "a.apk", relPath: "a", size: 1 }];
  assert.deepEqual(foot(one(build({ state: "done", settledAt: NOW, result: { at: NOW, ok: true, detail: "", artifacts: made } }))), ["openBuild", "download"]);
  assert.deepEqual(foot(one(failed("x"), { online: false })), ["edit", "again"], "away: only what is kept for later");
  for (const s of ["page", "sheet"]) for (const i of [work(), work({ manual: true }), failed("x"), rule(), build(), launch()]) {
    const it = one(i), f = foot(it, s), r = rest(it, s);
    assert.ok(f.length <= 3);
    assert.deepEqual(f.filter((v) => r.includes(v)), [], "a verb stands once");
  }
});

test("More in the sheet leaves out what the sheet's own lines do", () => {
  const r = rest(one(work({ manual: true, trigger: T, nextAt: NOW + HOUR })), "sheet");
  for (const id of ["edit", "inTurn", "dropTime", "retarget"]) assert.ok(!r.includes(id), id);
  assert.ok(r.includes("done") && r.includes("putAway"));
});

test("the page's own lines", () => {
  assert.equal(placeTitle(said(entry())), "Not sent yet");
  assert.equal(ranWords(one(work({ state: "done", startedAt: NOW - HOUR - 5 * MIN, settledAt: NOW })), NOW), "12:55, for 1 h 5 min");
  assert.equal(ranWords(one(work()), NOW), null);
  assert.equal(ranWords(one(sweep(["done", "running"])), NOW), null, "one of its repos is still at work");
  assert.equal(detailWords(one(work({ label: "Beds", estimate: "~$3 · 20 min", value: "high" }))), "Beds, ~$3 · 20 min, high value");
  assert.equal(detailWords(one(work({ label: "Sort the beds" }))), null, "the words begin with it");
  assert.deepEqual(wordsOf(one(work({ payload: { kind: "prompt", steps: ["one", "two"] } }))), ["one", "two"]);
  assert.deepEqual(wordsOf(one(build())), []);
});

test("an open page follows its item: words taken by the desktop keep their page under their id", () => {
  const sent = said(entry({ ackId: "w1" })), took = one(work({ id: "w1", state: "running", startedAt: NOW }));
  assert.notEqual(sent.key, took.key);
  assert.equal(itemOn([took], sent.key, undefined), null);
  assert.equal(itemOn([took], sent.key, sent.id), took);
  assert.equal(placeTitle(took), "Running");
});

test("R-queue-028 the rescue's reason is the line on top of the item's page, once", () => {
  const it = one(work({ manual: true, rescued: { why: "the session never opened", at: NOW - HOUR } }));
  for (const surface of ["sheet", "page"]) assert.equal(topLine(it, surface), "The session never opened.");
  assert.equal(text(it, "from").startsWith("Words that were saved for you, added"), true);
});

test("R-automation-035 the page does not say the agent twice", () => {
  const it = one(work({ manual: true, origin: "agent", value: "high" }));
  assert.equal(topLine(it, "page"), "High value.");
  assert.match(text(it, "from"), /^An agent posted it/);
});

test("R-connection-025 a stalled item's page keeps the desktop's note about its next try", () => {
  const it = one(work({ state: "running", sessionId: "deploy-1", startedAt: NOW - HOUR }), { sessions: [session({ netRetry: { state: "gaveup", attempt: 8, max: 8 } })] });
  assert.equal(text(it, "net", { netNote: () => "next try in 23m" }), "next try in 23m");
});

test("a rule says when it last ran, how it went, and opens what it made", () => {
  const ran = one(rule({ result: { at: NOW - HOUR, ok: true, detail: "queued an item", late: true, childId: "c1" } }));
  const last = (w) => facts(ran, { surface: "sheet", ...w }).find((f) => f.id === "last");
  assert.match(last({ itemTitle: () => "the item" }).text, /^It worked 1 h ago \(ran late\): Queued an item\./);
  assert.deepEqual(last({ itemTitle: () => "the item" }).door.go, { to: "item", id: "c1" });
  assert.equal(last({ itemTitle: () => null }).door, undefined, "gone: no door to nothing");
});

test("an opening that waits for its files says until when", () => {
  assert.equal(text(one(launch()), "files"), "map.png. It waits for it until today 15:00.");
  const late = launch({ trigger: { kind: "files", needs: ["a/map.png"], deadlineAt: NOW - MIN } });
  assert.equal(text(one(late), "files"), "map.png", "a time that has passed is no promise");
});

test("a running one says what happens with its session once it is done", () => {
  const run = (over) => one(work({ state: "running", startedAt: NOW - HOUR, sessionId: "deploy-1", ...over }), { sessions });
  const say = (over, byDefault = false) => atEndWords(atEndOf(run(over), byDefault));
  assert.equal(say({}), "its session stays open");
  assert.equal(say({}, true), "its session closes");
  assert.equal(say({ closeWhenDone: false }, true), "its session stays open", "its own answer wins over the setting");
  assert.equal(say({ closeWhenDone: true, flagWhenDone: true }), "its session closes, with the follow-up flag");
  assert.equal(atEndOf(run({ target: { kind: "session", sessionId: "deploy-1" } }), true), null, "a session it did not open is not its to close");
  assert.equal(atEndOf(one(work()), true), null);
});
