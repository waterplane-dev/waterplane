/**
 * Every phrase a line can say, and that none of them uses a word this screen gave up.
 *
 *     node --test packages/web/src/waiting/line.test.mjs
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cadence } from "./cadence.ts";
import {  } from "./line.ts";
import { pageVerbs, rowVerb } from "./verbs.ts";
import { whyNot } from "./whyNot.ts";
import { DAY, HOUR, MIN, NOW, at, blocked, build, entry, failed, launch, list, one, rule, said, session, sweep, work } from "./waitingHarness.mjs";

const seen = [];
const line = (i, over) => { const l = one(i, over).line; seen.push(l); return l; };
const words = (e, over) => { const l = said(entry(e), over).line; seen.push(l); return l; };

test("did not run: why, then the age", () => {
  const why = (d) => line(failed(d));
  assert.equal(why("Typed into the composer, but every Return was swallowed — the instruction is sitting there unsent."), "typed in, but never sent, 3 h ago");
  assert.equal(why("Instruction sent but not confirmed on screen — a prompt may be capturing input."), "may have run already, look in its session, 3 h ago");
  assert.equal(why("missed — more than 60 min past its time, so it was not run late"), "its time passed while the desktop was busy, 3 h ago");
  assert.equal(why("missed — more than 60 min since the item it waited for finished"), "its turn passed while the desktop was busy, 3 h ago");
  assert.equal(why("no turn-end signal arrived and the session has been silent for an hour"), "started, then no sign of life for an hour, 3 h ago");
  assert.equal(why("the session exited before the task finished (a crash, or /quit)"), "its session ended before it was done, 3 h ago");
  assert.equal(why("build failed (exit 77)"), "the build failed, 3 h ago");
  assert.equal(why("the host restarted while this build was running"), "the desktop restarted in the middle of it, 3 h ago");
  assert.equal(why("map.png never arrived — the words are still here; re-attach it and send again"), "its files never arrived, 3 h ago");
  assert.equal(why("the item it waited for failed, and this one was set to run only if that one succeeded"), "the item it waited for failed, 3 h ago");
  assert.equal(why("the item it waited for was called off — nothing is going to release this"), "the item it waited for was called off, 3 h ago");
  assert.equal(why("the item this waited for is gone (“x”) — nothing is going to release it"), "the item it waited for is gone, 3 h ago");
  assert.equal(why("the item this waited for (“x”) is a repeating rule, so it never finishes"), "it waited for something that repeats, 3 h ago");
  assert.equal(why("these items are waiting on each other in a circle, so none of them can ever start"), "it waited for an item that waits for it, 3 h ago");
  assert.equal(why("Session never became ready for input. Open the session"), "its session never got ready for it, 3 h ago");
  assert.equal(why("that instant has passed and this was a one-off"), "its time had already passed, 3 h ago");
  assert.equal(why("none of those repos is still there"), "its repos are gone, 3 h ago");
});

test("an unknown failure is shown as it came, cut, and a missing one is not made up", () => {
  assert.equal(whyNot("disk is full."), "disk is full");
  const long = whyNot("the worktree could not be made because the branch is already checked out in another folder of this desktop");
  assert.ok(long.length <= 70 && long.endsWith("…") && long.startsWith("the worktree could not be made"), long);
  assert.equal(whyNot(undefined), "it failed, and nothing says why");
});

test("waits for your tap: the reason, else the worth, else the age", () => {
  const sessions = [session()];
  assert.equal(line(blocked("sessionGone")), "its session was closed");
  assert.equal(line(blocked("awaitingAnswer", { blockSessionId: "deploy-1" }), { sessions }), "‘deploy’ waits for your answer");
  assert.equal(line(blocked("awaitingAnswer")), "its session waits for your answer", "no name is invented");
  assert.equal(line(blocked("auth", { target: { kind: "session", sessionId: "deploy-1" } }), { sessions }), "‘deploy’ is signed out");
  assert.equal(line(blocked("sessionBudget")), "its session's budget is used up");
  assert.equal(line(work({ manual: true, origin: "proposed:find-flaky", value: "high" })), "suggested by find-flaky");
  assert.equal(line(blocked("gate"), { auto: null }), "starting by itself is switched off", "not heard from the switch: the row is the only one to say it");
  assert.equal(line(blocked("gate"), { auto: false }), "added 3 days ago", "the band above says it once for all");
  assert.equal(line(work(), { auto: false }), "added 3 days ago");
  assert.equal(line(work({ trigger: { kind: "at", rule: { kind: "once", at: at(10, 20) } }, nextAt: at(10, 20) }), { auto: false }), "set for today 20:00, will not start then");
  assert.equal(line(work({ manual: true, value: "high", estimate: "~$60-90 · 3 h" })), "high value, ~$60-90");
  assert.equal(line(work({ manual: true, estimate: "under 2 h" })), "under 2 h");
  assert.equal(line(work({ manual: true, value: "low" })), "low value");
  assert.equal(line(work({ manual: true })), "added 3 days ago");
  assert.equal(line(work({ manual: true, origin: "agent" })), "added by an agent 3 days ago");
  assert.equal(line(work({ manual: true, origin: "peer:pc" })), "added from pc 3 days ago");
  assert.equal(line(build({ trigger: { kind: "at", rule: { kind: "once", at: at(12, 9) }, paused: true }, nextAt: null, state: "blocked", blockReason: "gate" })), "paused");
});

test("starts by itself: when, or what for", () => {
  const sessions = [session({ limit: { blocked: true, blockedSince: NOW, resetAt: at(10, 17), nextAttemptAt: null, attempts: 0, weekly: false } })];
  const here = { target: { kind: "session", sessionId: "deploy-1" } };
  assert.equal(line(blocked("notYet", { trigger: { kind: "at", rule: { kind: "once", at: at(10, 17) } }, nextAt: at(10, 17) })), "today 17:00");
  assert.equal(line(blocked("serial")), "when todo-garden is free");
  assert.equal(line(work()), "when todo-garden is free");
  assert.equal(line(work(here), { sessions: [session()] }), "when ‘deploy’ is free");
  assert.equal(line(blocked("sessionBusy", here), { sessions: [session()] }), "when ‘deploy’ is free");
  assert.equal(line(blocked("notYet", { trigger: { kind: "after", id: "x", title: "Build the charts" } })), "after ‘Build the charts’");
  assert.equal(line(blocked("limit", here), { sessions }), "when the usage limit resets, today 17:00");
  assert.equal(line(blocked("limit")), "when the usage limit resets");
  assert.equal(line(blocked("budget"), { budgetUntil: at(11, 17) }), "over the usage budget until tomorrow 17:00");
  assert.equal(line(blocked("budget"), { budgetUntil: NOW - MIN }), "over the usage budget", "a time that has passed is not promised");
  assert.equal(line(launch()), "when its files have arrived");
  assert.equal(line(blocked("localModel")), "when the local model is free");
  assert.equal(line(blocked("net", here), { sessions: [session()] }), "when the connection of ‘deploy’ is back");
  assert.equal(line(blocked("hostBusy")), "when nothing else is running");
  assert.equal(line(blocked("noSlot")), "when a place is free");
  assert.equal(line(blocked("offline")), "when the desktop is back");
  assert.equal(line(work({ trigger: { kind: "budget" } })), "when the usage budget allows it");
  assert.equal(line(build()), "as soon as it can");
  assert.equal(line(blocked("notYet", { trigger: { kind: "at", rule: { kind: "once", at: NOW - HOUR, hours: { from: 540, to: 1020 } } }, nextAt: NOW - HOUR })), "between 09:00 and 17:00");
});

test("repeats: the next time and how often, or paused", () => {
  assert.equal(line(rule()), "next Mon 09:00, every week");
  assert.equal(line(rule({ nextAt: null, blockReason: "gate" }, { paused: true })), "paused");
  assert.equal(line(rule({ nextAt: NOW - MIN, blockReason: "budget" })), "over the usage budget, every week");
  assert.equal(line(rule({ nextAt: null }, { rule: { kind: "window", window: "weekly", edge: "before" } })), "waits for the first usage reading, before every weekly reset");
  assert.equal(line(rule({ blockReason: "gate", nextAt: null })), "starting by itself is switched off, every week");
});

test("how often", () => {
  const days = (...d) => cadence({ kind: "weekly", days: d, hour: 9, minute: 0 });
  assert.deepEqual([days(), days(0, 1, 2, 3, 4, 5, 6), days(3), days(1, 2, 3, 4, 5), days(1, 4), days(5, 1, 3)],
    ["every day", "every day", "every week", "every weekday", "every Mon and Thu", "every Mon, Wed and Fri"]);
  assert.equal(cadence({ kind: "window", window: "session", edge: "after" }), "at every 5-hour reset");
  assert.equal(cadence({ kind: "window", window: "session", periodId: "month", edge: "after" }), "at every budget reset");
});

test("running: since when, or what it waits for", () => {
  const w = work({ state: "running", startedAt: at(10, 12, 5), sessionId: "deploy-1" });
  const on = (s) => line(w, { sessions: [session(s)] });
  assert.equal(on({}), "since 12:05");
  assert.equal(line({ ...w, startedAt: at(9, 12, 5) }), "since 9 Mar 12:05");
  assert.equal(line(work({ state: "starting" })), "starting now");
  assert.equal(on({ awaitingInput: true }), "waits for your answer");
  assert.equal(on({ netRetry: { state: "gaveup", at: NOW - HOUR, attempt: 8, error: "x" } }), "connection lost, all tries used");
  assert.equal(on({ idle: true, agents: [{ id: "a" }] }), "waits for its background work");
  assert.equal(on({ idle: true, shells: true }), "waits for its background work");
  assert.equal(on({ signedOut: true }), "‘deploy’ is signed out");
  assert.equal(on({ limit: { blocked: true, blockedSince: NOW, resetAt: at(10, 17), nextAttemptAt: null, attempts: 0, weekly: false } }), "waits for the usage limit, until today 17:00");
  assert.equal(on({ limit: { blocked: true, spend: true, blockedSince: NOW, resetAt: null, nextAttemptAt: null, attempts: 0, weekly: false } }), "‘deploy’ is out of credit");
});

test("finished: how it ended, then the age", () => {
  assert.equal(line(work({ state: "done", settledAt: NOW - 2 * DAY })), "done 2 days ago");
  assert.equal(line(work({ state: "canceled", settledAt: NOW - HOUR })), "called off 1 h ago");
  assert.equal(line(failed("x", { settledAt: NOW - 9 * DAY })), "did not run 9 days ago");
  assert.equal(line(work({ archived: true })), "put away before it ran, added 3 days ago");
});

test("sweeps", () => {
  assert.equal(line(sweep(["failed", "failed", "done", "done", "done"])), "2 of 5 repos failed, 1 h ago");
  assert.equal(line(sweep(["done", "running", "queued"])), "1 of 3 repos finished");
  assert.equal(line(sweep(["done", "done"])), "done 1 h ago");
});

test("a tap this phone has not handed over yet says so", () => {
  const w = work({ manual: true }), f = failed("x");
  const op = (o, over) => ({ online: false, outbox: [entry({ mode: "op", sessionId: "x", op: o, ...over })] });
  const run = { t: "intent.run", id: w.id };
  assert.equal(line(w, op(run)), "starts when the desktop is back");
  assert.equal(line(f, op({ t: "intent.requeue", id: f.id, failedAt: f.settledAt })), "goes back in line when the desktop is back");
  assert.equal(line(w, op({ t: "intent.update", id: w.id, patch: { manual: false } })), "starts by itself once the desktop is back");
  assert.equal(line(w, op({ t: "intent.update", id: w.id, patch: { trigger: { kind: "idle" } } })), "your change goes out when the desktop is back");
  assert.equal(line(w, { ...op(run), online: true }), "added 3 days ago", "on its way: the button says it");
  const no = { status: "failed", failState: "refused", reason: "that repo is gone", failedAt: NOW - 5 * MIN };
  assert.equal(line(w, op(run, no)), "the desktop said no: that repo is gone");
  assert.equal(line(w, op(run, { ...no, failState: "other", reason: "gave up" })), "your tap did not reach the desktop");
  assert.equal(line(f, op({ t: "intent.requeue", id: f.id, failedAt: f.settledAt }, no)), "the desktop said no: that repo is gone, 5 min ago");
});

test("words on this phone", () => {
  const e = entry();
  const because = (r, over) => { const l = said(e, { queueBlocked: new Map([[e.ackId, r]]), ...over }).line; seen.push(l); return l; };
  assert.equal(words({}, { online: false }), "goes out when the desktop is back");
  assert.equal(words({}), "goes out next");
  assert.equal(words({}, { goneLanes: new Set(["deploy-1"]) }), "its session was closed");
  assert.equal(because("held"), "when ‘deploy’ is free");
  assert.equal(because("held", { sessions: [session({ awaitingInput: true })] }), "‘deploy’ waits for your answer");
  assert.equal(because("serial"), "when todo-garden is free");
  assert.equal(because("budget"), "over the usage budget");
  assert.equal(because("sessionBudget"), "its session's budget is used up");
  assert.equal(because("uploadFailed"), "the picture it names was not sent");
  assert.equal(words({ retryAt: at(10, 14, 5) }), "trying again at 14:05");
  assert.equal(words({ status: "pending", sentAt: NOW - MIN }), "on its way");
  assert.equal(words({ status: "failed", failState: "other", failedAt: NOW - HOUR }), "could not be sent, 1 h ago");
  assert.equal(words({ status: "failed", failState: "refused", reason: "that repo is gone", failedAt: NOW - HOUR }), "the desktop said no: that repo is gone");
  assert.equal(words({ status: "failed", failState: "unconfirmed", failedAt: NOW - HOUR }), "may have run already, look in its session");
  assert.equal(words({ status: "failed", failState: "unconfirmed", failedAt: NOW - 9000 }), "typed in, the desktop is checking that it runs");
  assert.equal(words({ status: "failed", failState: "unsubmitted", failedAt: NOW - HOUR }), "typed in, but never sent, 1 h ago");
});

test("another desktop, and the week", () => {
  const peer = (state, over = {}) => { const l = list({ peerJobs: [{ peer: "pc", jobId: "j", state, since: at(10, 12), cwd: "/x", ...over }] }).items[0].line; seen.push(l); return l; };
  assert.equal(peer("running"), "on pc since 12:00");
  assert.equal(peer("queued"), "on pc, when it is free");
  assert.equal(peer("limit"), "on pc, when the usage limit resets");
  assert.equal(peer("unreachable"), "‘pc’ cannot be reached, so its end is not known");
  assert.equal(peer("refused", { detail: "no such repo there" }), "on pc: no such repo there, 2 h ago");
  assert.equal(peer("done", { endedAt: NOW - HOUR }), "done 1 h ago on pc");
  const pace = (over) => { const l = list({ pace: { available: true, pickedThisWeek: true, running: [], plan: { startAt: at(11, 9) }, prefs: { repos: [], recurring: true, weekOf: null }, ...over } }).items[0].line; seen.push(l); return l; };
  assert.equal(pace({}), "next tomorrow 09:00, every week");
  assert.equal(pace({ plan: null, prefs: { repos: [], recurring: false, weekOf: null } }), "this week only");
  assert.equal(pace({ running: [{ repoDir: "/x", posted: 1, live: null }] }), "at work in 1 repo");
});

/** SPEC section 2: words that must not be on the screen. */
const GONE = /\b(queued?|rows?|slots?|rungs?|assess\w*|archived?|dismiss\w*|held|clock|gate|intents?|fire[ds]?|host)\b/i;
after(() => {
  assert.ok(seen.length > 80);
  for (const l of seen) {
    assert.doesNotMatch(l, GONE);
    assert.ok(l.length <= 80, `too long for one line: ${l}`);
    assert.ok(!/undefined|null|NaN/.test(l), l);
  }
});

test("a repeating rule switched off does not promise its next time", () => {
  const it = one(rule({ auto: true, blockReason: "gate" }), { auto: false });
  assert.match(it.line, /^starting by itself is switched off, /);
});

test("a repeating rule that is due and held by its session says what holds it, on the row, the page and a button", () => {
  const due = (blockReason, over) => rule({ blockReason, target: { kind: "session", sessionId: "deploy-1", cwd: "/dev/todo-garden" }, nextAt: NOW - MIN }, over);
  const asks = one(due("awaitingAnswer"), { sessions: [session({ awaitingInput: true })] });
  assert.equal(asks.group, "repeats");
  assert.match(asks.line, /waits for your answer, every week$/);
  assert.deepEqual([rowVerb(asks).id, pageVerbs(asks).some((v) => v.id === "answer")], ["answer", true]);
  const out = one(due("auth"), { sessions: [session()] });
  assert.match(out.line, /is signed out, every week$/);
  assert.equal(rowVerb(out).id, "signin");
  const full = one(due("sessionBudget"), { sessions: [session()] });
  assert.equal(full.line, "its session's budget is used up, every week");
  assert.equal(rowVerb(full).id, "open");
  const gone = one(due("sessionGone"));
  assert.equal(gone.line, "its session was closed, every week");
  assert.equal(rowVerb(gone).id, "retarget");
});

test("a time outside the run hours is said as the time the hours open", () => {
  const hours = { from: 7 * 60, to: 22 * 60 };
  const daily = one(rule({ nextAt: at(11, 3) }, { rule: { kind: "weekly", days: [], hour: 3, minute: 0, hours } }));
  assert.equal(daily.line, "next tomorrow 07:00, when its hours open, every day");
  assert.equal(daily.nextAt, at(11, 7));
  const once = one(work({ trigger: { kind: "at", rule: { kind: "once", at: at(11, 3), hours } }, nextAt: at(11, 3) }));
  assert.equal(once.line, "tomorrow 07:00, when its hours open");
});

test("signed in again: a running item waits for a continue, and offers no sign-in", () => {
  const it = one(work({ state: "running", sessionId: "deploy-1", startedAt: NOW - HOUR }), { sessions: [session({ signInWait: { since: NOW - HOUR, signedInAt: NOW - MIN } })] });
  assert.equal(it.line, "signed in again — continue?");
  assert.equal(it.facts.signedOut, false);
  assert.equal(rowVerb(it), null);
});

test("the desktop's reason is cut on the row and whole beside it", () => {
  const reason = "the desk's input box already holds text somebody typed there, so send it or clear it first";
  const it = said(entry({ status: "failed", failState: "refused", reason, failedAt: NOW - HOUR }));
  assert.match(it.line, /…$/);
  assert.equal(it.full, `the desktop said no: ${reason}`);
});

test("a sweep between two repos says how far it is and what the next one waits for", () => {
  const line = (states, child) => { const l = list({ intents: sweep(states, {}, child) }).items[0].line; seen.push(l); return l; };
  assert.match(line(["done", "blocked", "blocked"], { blockReason: "noSlot" }), /^1 of 3 repos finished, next: /);
});

test("one chained behind an item put away names it", () => {
  const then = work({ id: "then", trigger: { kind: "after", id: "first", title: "Sort the beds" } });
  const l = list({ intents: [work({ id: "first", label: "Sort the beds", archived: true }), then] }).items.find((it) => it.id === "then").line;
  seen.push(l);
  assert.equal(l, "waits for ‘Sort the beds’, which was put away");
});
