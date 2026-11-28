/**
 * Ctrl/⌘+Return's line on the shortcut card (`composeShortcut.ts`): live only
 * with the caret in the compose box, words in it, and no dialog up.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { composeKeyAction, composeSendLive } from "./composeShortcut.ts";

const el = (sel, value) => ({ matches: (s) => s === "textarea[data-compose]:not(.pipe)" && sel, value });

test("composeSendLive", () => {
  assert.equal(composeSendLive(el(true, "hi"), false), true);
  assert.equal(composeSendLive(el(true, "   "), false), false);
  assert.equal(composeSendLive(el(true, "hi"), true), false);
  assert.equal(composeSendLive(el(false, "hi"), false), false);
  assert.equal(composeSendLive(null, false), false);
});

const k = (o = {}) => ({ key: "Enter", metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, keyCode: 13, isComposing: false, ...o });

test("composeKeyAction: Cmd/Ctrl+Return sends whatever enterSends says", () => {
  for (const enterSends of [true, false]) {
    assert.equal(composeKeyAction(k({ metaKey: true }), enterSends), "mod");
    assert.equal(composeKeyAction(k({ ctrlKey: true }), enterSends), "mod");
  }
  assert.equal(composeKeyAction(k({ metaKey: true, shiftKey: true }), true), null);
  assert.equal(composeKeyAction(k({ ctrlKey: true, altKey: true }), true), null);
});

test("composeKeyAction: a plain Return sends only with enterSends on", () => {
  assert.equal(composeKeyAction(k(), true), "enter");
  assert.equal(composeKeyAction(k(), false), null);
  assert.equal(composeKeyAction(k({ shiftKey: true }), true), null);
  assert.equal(composeKeyAction(k({ altKey: true }), true), null);
  assert.equal(composeKeyAction(k({ key: "a" }), true), null);
});

test("composeKeyAction: an IME composition Return never submits", () => {
  assert.equal(composeKeyAction(k({ isComposing: true }), true), null);
  assert.equal(composeKeyAction(k({ keyCode: 229 }), true), null);
  assert.equal(composeKeyAction(k({ metaKey: true, isComposing: true }), true), null);
});
