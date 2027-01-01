/**
 * What may be done to a backlog item and how it is said (`backlogFilter.ts`).
 *
 *     node --test packages/web/src/backlogFilter.test.mjs
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assessableInCut, holderOffer, isFailedRow, queuedChipHeld, realLabel, refireOffered, retimeEligible, retimeQueuedToast, retimeToast, runAgainState, scheduleRuleLabel,
} from "./backlogFilter.ts";

const item = (over = {}) => ({ id: "i", repoDir: "/r", text: "sort the beds by sowing date", status: "queued", createdAt: 1, ...over });
const at = { rule: { kind: "once", at: 1, offsetMin: 0 }, graceMin: 120, nextAt: 5 };

test("a label that is only the start of the text is no name", () => {
  const text = "For this and all other things that need a second look";
  assert.equal(realLabel(item({ text, label: text.slice(0, 40) })), null);
  assert.equal(realLabel(item({ text, label: "second look" })), "second look");
  assert.equal(realLabel(item({ text })), null);
});

// A cancelled one stays `failed` on the wire for older phones. Read raw, an agent's replaced draft was a red failure
// beside the run that did happen, with buttons the desktop refuses.
test("called off is settled, never failed (R-queue-017)", () => {
  const gone = item({ id: "w", status: "failed", calledOff: "agent" }), off = item({ id: "o", status: "failed", calledOff: "other" }), failed = item({ id: "f", status: "failed" });
  assert.deepEqual([gone, off, failed].map(isFailedRow), [false, false, true]);
  assert.deepEqual([gone, off, failed].map((it) => runAgainState(it, new Set())), ["none", "none", "offered"]);
  assert.deepEqual([gone, off, failed].map(refireOffered), [false, true, true], "the agent posted the version meant to run; a person may mean it");
  assert.equal(retimeEligible({ ...gone, at }), false);
  assert.deepEqual(assessableInCut([gone, off, failed]), ["f"]);
});

test("`go through these` counts what can get a verdict: not running, not finished, not put away", () => {
  const cut = [item({ id: "a" }), item({ id: "b", status: "failed" }), item({ id: "c", status: "done" }), item({ id: "d", status: "running" }), item({ id: "e", archived: true })];
  assert.deepEqual(assessableInCut(cut), ["a", "b"]);
});

test("run it again: failed, without a time, not put away, and its session still there (R-queue-003)", () => {
  const live = new Set(["open"]), f = { status: "failed" };
  const want = [[f, "offered"], [{ ...f, targetSessionId: "open" }, "offered"], [{ ...f, targetSessionId: "ended" }, "held-closed"], [{ ...f, at }, "none"], [{ ...f, archived: true }, "none"], [{ status: "queued" }, "none"], [{ status: "done" }, "none"]];
  for (const [over, state] of want) assert.equal(runAgainState(item(over), live), state, JSON.stringify(over));
});

test("another time: not for what runs, is over or is put away; a failed one only when it had a time", () => {
  const want = [[{}, true], [{ at }, true], [{ status: "running" }, false], [{ status: "done" }, false], [{ archived: true }, false], [{ status: "failed" }, false], [{ status: "failed", at }, true]];
  for (const [over, ok] of want) assert.equal(retimeEligible(item(over)), ok, JSON.stringify(over));
});

test("the receipt of a new time; without one it says where they went and what holds them", () => {
  assert.equal(retimeToast(2, "tomorrow 02:00"), "re-timed 2 — the same rows, now tomorrow 02:00");
  assert.equal(retimeQueuedToast(4, "next in line", ["garmin-monorepo"], "19:00"),
    "re-timed 4 — now next in line. No set time: they go when something frees up in garmin-monorepo — waits for the budget until 19:00.");
  assert.equal(retimeQueuedToast(1, "next in line", ["a", "b"], null),
    "re-timed — now next in line. No set time: it goes when something frees up in each repo.");
});

test("the repo chip says the budget only when it holds some", () => {
  assert.deepEqual([0, 4, 3].map((held) => queuedChipHeld(4, held)), ["", " · budget", " · 3 budget"]);
});

test("a rule is named, never described", () => assert.equal(scheduleRuleLabel("weekly sweep"), "the schedule “weekly sweep”"));

test("holderOffer: open the session a serial row waits behind, 'answer in' when it asks", () => {
  const row = { status: "queued", holderSessionId: "s1" };
  const s = (over = {}) => ({ id: "s1", running: true, title: "myrepo", ...over });
  assert.equal(holderOffer(row, [s({ tabTitle: "ios shell" })]).label, "open 'ios shell'");
  assert.equal(holderOffer(row, [s({ tabTitle: "ios shell", asking: { text: "go on?" } })]).label, "answer in 'ios shell'");
  assert.equal(holderOffer(row, [s({ tabTitle: "x", awaitingInput: true })]).label, "answer in 'x'");
  assert.equal(holderOffer(row, [s({ tabTitle: "x", prompt: { kind: "permission" } })]).label, "answer in 'x'");
  assert.equal(holderOffer(row, [s({ tabTitle: "x", prompt: { kind: "trust" } })]).label, "open 'x'", "a trust prompt is auto-accepted, not a question");
  // No derived name: the first prompt, never the bare repo title five sessions share.
  assert.equal(holderOffer(row, [s({ firstPrompt: "port the shell to capacitor\nand more" })]).label, "open 'port the shell to capacitor'");
  assert.equal(holderOffer(row, [s()]).label, "open 'myrepo'");
  assert.equal(holderOffer(row, [s()]).sessionId, "s1");
  // Nothing to open ⇒ no verb at all, never a dimmed one.
  assert.equal(holderOffer({ status: "queued" }, [s()]), null, "an older host sends no id");
  assert.equal(holderOffer(row, [s({ running: false })]), null, "the session is gone");
  // The holder's work is a row STALLED on the API: the offer is THAT ROW (an ids cut).
  const stalled = s({ tabTitle: "x", netRetry: { state: "gaveup", attempt: 8, max: 8, nextAt: null, error: "e", at: 1, dismissed: true } });
  const items = [{ id: "r1", status: "running", sessionId: "s1" }];
  const o = holderOffer(row, [stalled], items);
  assert.equal(o.label, "show the stalled item");
  assert.equal(o.itemId, "r1");
  assert.equal(holderOffer(row, [s({ tabTitle: "x" })], items).label, "open 'x'", "not stalled ⇒ the session, as before");
  assert.equal(holderOffer(row, []), null);
  assert.equal(holderOffer({ ...row, status: "running" }, [s()]), null, "only a waiting row waits behind anything");
});
