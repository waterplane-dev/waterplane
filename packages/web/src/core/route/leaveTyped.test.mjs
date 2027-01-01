/** What counts as unsaved writing when something outside the app opens a screen (`leaveTyped.ts`). */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(spec, ctx, next) {
    const stub = { "../../Confirm": "export const askConfirm=(o)=>globalThis.asked(o)", "../../outbox": "export const loadSheetDraft=(k)=>globalThis.drafts[k]??''", "../../sendIntent": "export const SEND_DRAFT='send'" }[spec];
    return stub ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true } : next(spec, ctx);
  },
});
const { LEAVE_ASK, leaveTyped, noteBoxes, unsaved } = await import("./leaveTyped.ts");
const box = (value, more = {}) => ({ value, readOnly: false, ...more });

test("R-navigation-028: only writing that is new since the sheet was first touched, and that no draft holds, counts", () => {
  const a = box("run the tests");
  assert.equal(unsaved([a], []), false, "never touched: it is what the sheet opened with");
  noteBoxes([a]); assert.equal(unsaved([a], []), false);
  a.value = "run the tests twice"; noteBoxes([a]);
  assert.equal(unsaved([a], []), true, "a later touch does not make it the start");
  assert.equal(unsaved([a], ["first\frun the tests twice"]), false, "one step of a kept draft");
  assert.equal(unsaved([a], ["run the tests twice, and more"]), true, "another text is not this one");
  a.value = "  "; assert.equal(unsaved([a], []), false, "emptied");
  const r = box("x", { readOnly: true }); noteBoxes([r]); r.value = "y"; assert.equal(unsaved([r], []), false);
});

test("R-navigation-028: nothing written opens at once; else a yes opens and a no does not", async () => {
  const a = box(""), went = []; globalThis.drafts = {}; globalThis.document = { querySelectorAll: () => [a], querySelector: () => null };
  globalThis.asked = () => assert.fail("asked for nothing");
  noteBoxes([a]); leaveTyped(() => went.push("at once")); assert.deepEqual(went, ["at once"]);
  a.value = "a long prompt";
  for (const yes of [false, true]) {
    let q = null; globalThis.asked = async (o) => { q = o; return yes; };
    leaveTyped(() => went.push(String(yes))); assert.equal(q, LEAVE_ASK); await null; await null;
  }
  assert.deepEqual(went, ["at once", "true"]);
  globalThis.drafts = { send: "a long prompt" }; globalThis.asked = () => assert.fail("the send sheet keeps it");
  leaveTyped(() => went.push("kept")); assert.equal(went.at(-1), "kept");
  // The same words in an item's edit are asked about: there the draft would come back as a new message.
  let asked = 0; globalThis.document.querySelector = (q) => (q === ".sheet[data-unsaved]" ? {} : null); globalThis.asked = async () => { asked++; return false; };
  leaveTyped(() => went.push("dropped")); await null; await null; assert.equal(asked, 1); assert.equal(went.at(-1), "kept");
});
