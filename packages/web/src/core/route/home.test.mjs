/** The top-left button's tap (R-tabs-023): what it counts, when it moves the route, and what it asks first. */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(spec, ctx, next) {
    const stub = {
      "../../Confirm": "export const askConfirm=(o)=>globalThis.asked(o)", "../../outbox": "export const loadSheetDraft=()=>''",
      "../../sendIntent": "export const SEND_DRAFT='send'", "./leaveTyped": null,
    }[spec];
    if (stub === null) return next("./leaveTyped.ts", ctx);
    return stub ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true } : next(spec, ctx);
  },
});
const { HOME_ASK, answerHome, goHome, homeAsked } = await import("./home.ts");
const { noteBoxes } = await import("./leaveTyped.ts");
const boxes = (...b) => { globalThis.document = { querySelectorAll: () => b, querySelector: () => null }; };

test("R-tabs-023: a tap leaves the session and the sheet; on the start page already it is only counted", () => {
  boxes(); globalThis.asked = () => assert.fail("asked for nothing");
  let there = false, moved = 0;
  const off = answerHome(() => there, () => { moved++; });
  const n = homeAsked.get();
  goHome();
  assert.equal(homeAsked.get(), n + 1); assert.equal(moved, 1);
  there = true; goHome();
  assert.equal(homeAsked.get(), n + 2, "the page itself hears it: it scrolls to its top");
  assert.equal(moved, 1);
  off();
});

test("R-tabs-023: unsaved writing in a sheet is asked about first, and staying counts nothing", async () => {
  const box = { value: "", readOnly: false };
  boxes(box); noteBoxes([box]); box.value = "a long prompt";
  const n = homeAsked.get();
  for (const yes of [false, true]) {
    globalThis.asked = async (o) => { assert.equal(o, HOME_ASK); return yes; };
    goHome(); await null; await null;
    assert.equal(homeAsked.get(), n + (yes ? 1 : 0));
  }
});
