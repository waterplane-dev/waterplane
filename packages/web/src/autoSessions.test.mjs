/**
 * Automatic sessions as the phone words them — `autoSessions.ts`.
 *
 *     node --test packages/web/src/autoSessions.test.mjs
 *
 * Two rules worth a test: ABSENT is inherit and never "keep open" (the global
 * is said beside it), and the "close one to make room" count is exactly the
 * list it opens — the host's snapshot intersected with the live sessions.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  autoSlotSessions, closeChoiceDraft, closeChoiceLabel, closeChoiceOf, closeEffectWords, slotSessionState,
} from "./autoSessions.ts";

const facts = (max, ids) => ({ max, open: ids.map((id, n) => ({ id, closeWhenDone: n === 0 })) });
const sess = (id, extra = {}) => ({ id, cwd: "/r", title: `backlog · r · ${id}`, remoteControl: true, running: true, createdAt: 1, ...extra });

test("absent is inherit, false is keep, true is close", () => {
  assert.equal(closeChoiceOf(undefined), "inherit");
  assert.equal(closeChoiceOf(null), "inherit");
  assert.equal(closeChoiceOf(false), "keep");
  assert.equal(closeChoiceOf(true), "close");
});

test("the wire: inherit sends nothing", () => {
  assert.equal(closeChoiceDraft("inherit"), undefined);
  assert.equal(closeChoiceDraft("keep"), false);
  assert.equal(closeChoiceDraft("close"), true);
});

test("the inherit chip says what the global does today", () => {
  assert.equal(closeChoiceLabel("inherit", false), "as set globally (currently: like any other session)");
  assert.equal(closeChoiceLabel("inherit", true), "as set globally (currently: close when done)");
  assert.equal(closeChoiceLabel("keep", true), "keep open");
  assert.equal(closeChoiceLabel("close", false), "close when done");
});

test("the effective sentence follows the global only when the row inherits", () => {
  assert.match(closeEffectWords(undefined, false), /like any other .* as set globally\.$/);
  assert.match(closeEffectWords(undefined, true), /closes itself .* as set globally\.$/);
  assert.match(closeEffectWords(false, true), /stays open .* this item's own choice\.$/);
  assert.match(closeEffectWords(true, false), /closes itself .*Recently closed.* this item's own choice\.$/);
});

test("the list is the snapshot intersected with LIVE sessions, in the host's order", () => {
  const live = [sess("c"), sess("a"), sess("gone-later", { running: false }), sess("other")];
  const got = autoSlotSessions(facts(4, ["a", "b", "c", "gone-later"]), live);
  assert.deepEqual(got.map((x) => x.s.id), ["a", "c"], "b closed since the snapshot; an exited one is not open");
  assert.equal(got[0].closeWhenDone, true);
  assert.equal(got[1].closeWhenDone, false);
  assert.deepEqual(autoSlotSessions(null, live), []);
});

test("only WORKING sessions hold a slot: idle ones are neither counted nor offered (R-automation-042)", () => {
  const f = { max: 2, open: [{ id: "a", closeWhenDone: false, busy: false }, { id: "b", closeWhenDone: false, busy: true }, { id: "c", closeWhenDone: false, busy: false }] };
  assert.deepEqual(autoSlotSessions(f, [sess("a"), sess("b"), sess("c")]).map((x) => x.s.id), ["b"],
    "closing an idle one frees nothing, so it is not offered");
});

test("a slot session's state line", () => {
  assert.equal(slotSessionState(sess("a", { turnActive: true }), false), "working");
  assert.equal(slotSessionState(sess("a"), true), "idle · closes itself when done");
});
