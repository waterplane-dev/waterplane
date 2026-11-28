/**
 * The decisions a compose-bar Send passes through (`composeGates.ts`) — the
 * edges where a prompt would run twice, run on the wrong holder, or never.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { hardBudgetAsks, idleBacklogRow, inputKind, restartDueFor, sendHolder, unreadLanding } from "./composeGates.ts";

test("inputKind: a leading slash after whitespace is a command", () => {
  assert.equal(inputKind("/usage"), "command");
  assert.equal(inputKind("  /compact now"), "command");
  assert.equal(inputKind("fix a/b"), "prompt");
  assert.equal(inputKind(""), "prompt");
});

test("sendHolder: only when-free on a live session, and never a local command, goes to the desktop", () => {
  assert.equal(sendHolder("idle", false, false), "desktop");
  assert.equal(sendHolder("idle", true, false), "phone", "a pending session has no id to pin to");
  assert.equal(sendHolder("idle", false, true), "phone", "a local command never settles a pinned item");
  assert.equal(sendHolder("now", false, false), "phone");
});

const HARD = { budget: { cfg: { hard: true }, verdict: { state: "over" } } };
const SOFT = { budget: { cfg: { hard: false }, verdict: { state: "over" } } };
const UNDER = { budget: { cfg: { hard: true }, verdict: { state: "ok" } } };

test("hardBudgetAsks: a hard budget past its cap asks; never for soft budgets, an aim elsewhere, when-free, a local command, or once answered", () => {
  const base = { asked: false, how: "now", where: "this", text: "go" };
  assert.equal(hardBudgetAsks({ ...base, active: HARD }), true);
  assert.equal(hardBudgetAsks({ ...base, active: UNDER }), false, "under its cap: nothing to ask");
  assert.equal(hardBudgetAsks({ ...base, active: SOFT }), false);
  assert.equal(hardBudgetAsks({ ...base, active: {} }), false);
  assert.equal(hardBudgetAsks({ ...base, active: HARD, asked: true }), false);
  assert.equal(hardBudgetAsks({ ...base, active: HARD, how: "idle" }), false);
  assert.equal(hardBudgetAsks({ ...base, active: HARD, where: "new" }), false);
  assert.equal(hardBudgetAsks({ ...base, active: HARD, text: "/usage" }), false);
});

test("restartDueFor: due only for a plain Send to this live session when a newer CLI is installed", () => {
  const base = { asked: false, how: "now", where: "this", pending: false, text: "go", running: "2.1.0", installed: "2.2.0" };
  assert.deepEqual(restartDueFor(base), { running: "2.1.0", installed: "2.2.0" });
  assert.equal(restartDueFor({ ...base, asked: true }), null);
  assert.equal(restartDueFor({ ...base, how: "idle" }), null);
  assert.equal(restartDueFor({ ...base, where: "other" }), null);
  assert.equal(restartDueFor({ ...base, pending: true }), null);
  assert.equal(restartDueFor({ ...base, text: "/usage" }), null);
  assert.equal(restartDueFor({ ...base, installed: "2.1.0" }), null);
  assert.equal(restartDueFor({ ...base, running: undefined }), null);
});

test("idleBacklogRow: one row pinned to this session, firing itself; pastBudget only when waived", () => {
  const s = { id: "s1", cwd: "/r/a" };
  assert.deepEqual(idleBacklogRow("  do the thing  ", s, false),
    { text: "do the thing", repoDir: "/r/a", label: "do the thing", targetSessionId: "s1", autoFire: true });
  const long = "x".repeat(60);
  const row = idleBacklogRow(long, s, true);
  assert.equal(row.label.length, 40);
  assert.equal(row.text, long);
  assert.equal(row.pastBudget, true);
  assert.equal("pastBudget" in idleBacklogRow("a", s, false), false);
});

test("unreadLanding: still waiting does nothing", () => {
  assert.equal(unreadLanding({ sid: "s1", base: "", landed: null }, "s1", "x"), null);
});

test("unreadLanding: walked away or nothing on screen — not sent", () => {
  assert.deepEqual(unreadLanding({ sid: "s1", base: "", landed: true }, "s2", "words"), { toast: "left" });
  assert.deepEqual(unreadLanding({ sid: "s1", base: "", landed: true }, null, "words"), { toast: "left" });
});

test("unreadLanding: a recording that did not come back sends nothing", () => {
  assert.deepEqual(unreadLanding({ sid: "s1", base: "hi", landed: false }, "s1", "hi"), { toast: "lost" });
});

test("unreadLanding: the dictated words came — sent, and counted as the dictation's", () => {
  assert.deepEqual(unreadLanding({ sid: "s1", base: "hi", landed: true }, "s1", "hi and more"), { send: true, counted: true });
});

test("unreadLanding: nothing came back into the box — not sent", () => {
  assert.deepEqual(unreadLanding({ sid: "s1", base: "hi ", landed: true }, "s1", " hi"), { toast: "empty" });
});

test("unreadLanding: typed-only goes only while the words are still out", () => {
  assert.deepEqual(unreadLanding({ sid: "s1", base: "hi", landed: true, typedOnly: true }, "s1", "hi"), { send: true, counted: false });
  assert.deepEqual(unreadLanding({ sid: "s1", base: "hi", landed: true, typedOnly: true }, "s1", "hi said"), { toast: "landed" });
});
