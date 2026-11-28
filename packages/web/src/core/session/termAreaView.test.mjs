import test from "node:test";
import assert from "node:assert/strict";
import { queuedAnswersFor, turnBusy, termOverlayKind, setupHoldStep, replyBarShown, cliSuggestionShown } from "./termAreaView.ts";

test("queued answers match the fingerprint and skip failed rows", () => {
  const es = [
    { answer: { fingerprint: "a", label: "1" }, status: "pending" },
    { answer: { fingerprint: "b", label: "x" }, status: "pending" },
    { answer: { fingerprint: "a", label: "2" }, status: "failed" },
    { status: "pending" },
    { answer: { fingerprint: "a", label: "Submit" } },
  ];
  assert.deepEqual(queuedAnswersFor("a", es), [{ label: "1" }, { label: "Submit" }]);
  assert.deepEqual(queuedAnswersFor(null, es), []);
});

test("turnBusy: hooks are exact, else running and not idle", () => {
  assert.equal(turnBusy({ hooked: true, turnActive: true, running: false }), true);
  assert.equal(turnBusy({ hooked: true, running: true, idle: false }), false);
  assert.equal(turnBusy({ running: true, idle: false }), true);
  assert.equal(turnBusy({ running: true, idle: true }), false);
});

const base = { pending: false, running: true, linkOpen: true, connVisible: true, exitedRemembered: false, hasOutput: true };
test("overlay kind precedence: pending > ended > offline > empty", () => {
  assert.equal(termOverlayKind({ ...base, pending: true, running: false }).kind, "pending");
  assert.equal(termOverlayKind({ ...base, running: false, linkOpen: false }).kind, "ended");
  assert.equal(termOverlayKind({ ...base, linkOpen: false }).kind, "offline");
  assert.equal(termOverlayKind({ ...base, hasOutput: false }).kind, "empty");
  assert.equal(termOverlayKind(base).kind, null);
});
test("a remembered exit only speaks with the link down; the grace window hides offline", () => {
  assert.equal(termOverlayKind({ ...base, exitedRemembered: true }).kind, null);
  assert.equal(termOverlayKind({ ...base, exitedRemembered: true, linkOpen: false }).kind, "ended");
  const r = termOverlayKind({ ...base, linkOpen: false, connVisible: false });
  assert.equal(r.offline, false); assert.equal(r.kind, null);
  assert.equal(termOverlayKind({ ...base, hasOutput: false }).card, true);
});

test("setup hold announces once per session, and its end only into a usable reader", () => {
  const a = { id: "s", readMode: true, running: true, cliSetup: false };
  let r = setupHoldStep({ ...a, setupHold: true, heldFor: null });
  assert.deepEqual(r, { next: "s", toast: "hold" });
  r = setupHoldStep({ ...a, setupHold: true, heldFor: "s" });
  assert.deepEqual(r, { next: "s", toast: null });
  r = setupHoldStep({ ...a, setupHold: false, heldFor: "s" });
  assert.deepEqual(r, { next: null, toast: "done" });
  r = setupHoldStep({ ...a, setupHold: false, heldFor: "s", readMode: false });
  assert.deepEqual(r, { next: null, toast: null });
  r = setupHoldStep({ ...a, setupHold: false, heldFor: "other" });
  assert.deepEqual(r, { next: "other", toast: null });
  r = setupHoldStep({ ...a, setupHold: true, heldFor: "other" });
  assert.deepEqual(r, { next: "s", toast: "hold" });
});

test("reply bar and CLI suggestion never stack", () => {
  const s = { running: true, turnActive: false, cliSuggestion: "go", suggestion: { reply: "yes" } };
  assert.equal(replyBarShown(s, ""), true);
  assert.equal(replyBarShown(s, "yes"), false);
  assert.equal(cliSuggestionShown(s, "", ""), false);
  assert.equal(cliSuggestionShown(s, "", "yes"), true);
  assert.equal(cliSuggestionShown(s, "go", "yes"), false);
  assert.equal(cliSuggestionShown({ ...s, turnActive: true }, "", "yes"), false);
  assert.equal(cliSuggestionShown({ ...s, prompt: {} }, "", "yes"), false);
  assert.equal(replyBarShown({ suggestion: { reply: "" } }, "x"), true);
});
