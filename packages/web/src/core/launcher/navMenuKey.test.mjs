/** R-input-023: Alt+K opens and shuts the launcher's menu — which presses count, and when. */
import test from "node:test";
import assert from "node:assert/strict";

import { installNavMenuKey, isNavMenuPress, navMenuKeyLabel } from "./navMenuKey.ts";
import { registeredShortcuts, shortcutsFor } from "../../shortcuts.ts";

const press = (o) => ({
  key: "k", code: "KeyK", altKey: true, ctrlKey: false, metaKey: false, shiftKey: false,
  isComposing: false, repeat: false, ...o,
});

test("R-input-023: Alt+K, and Option+K which types ˚", () => {
  assert.equal(isNavMenuPress(press({})), true);
  assert.equal(isNavMenuPress(press({ key: "K" })), true); // caps lock
  assert.equal(isNavMenuPress(press({ key: "˚" })), true);
});

test("a letter is believed as printed, on any layout", () => {
  assert.equal(isNavMenuPress(press({ key: "k", code: "KeyL" })), true);
  assert.equal(isNavMenuPress(press({ key: "g", code: "KeyK" })), false);
});

test("no other modifier, AltGr included, no composition, no auto-repeat", () => {
  for (const o of [{ altKey: false }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }, { repeat: true }]) {
    assert.equal(isNavMenuPress(press(o)), false, JSON.stringify(o));
  }
});

function rig() {
  const s = { dialog: null, open: false, toggles: 0, stopped: 0 };
  let handler = null;
  const win = {
    document: { querySelector: () => s.dialog },
    addEventListener: (_t, h, capture) => { assert.equal(capture, true); handler = h; },
    removeEventListener: () => { handler = null; },
  };
  const off = installNavMenuKey({ open: () => s.open, toggle: () => { s.toggles++; s.open = !s.open; } }, win);
  const hit = (o) => handler({ ...press(o), preventDefault() {}, stopPropagation() { s.stopped++; } });
  return { s, hit, off, gone: () => handler === null };
}
const rows = () => shortcutsFor(registeredShortcuts(), "alt", { mac: false, tab: true }).map((r) => `${r.key} ${r.what}`);

test("R-input-023: a press toggles both ways and never reaches the terminal", () => {
  const r = rig();
  assert.deepEqual(rows(), ["K menu"]);
  r.hit({});
  assert.deepEqual(rows(), ["K close the menu"]);
  r.hit({});
  assert.deepEqual([r.s.toggles, r.s.stopped, r.s.open], [2, 2, false]);
  r.hit({ repeat: true }); // swallowed, toggles nothing
  assert.deepEqual([r.s.toggles, r.s.stopped], [2, 3]);
  r.off();
  assert.equal(r.gone(), true);
  assert.deepEqual(rows(), []);
});

test("a dialog owns the keyboard: the press passes and the card leaves the row out", () => {
  const r = rig();
  r.s.dialog = {};
  r.hit({});
  assert.deepEqual([r.s.toggles, r.s.stopped], [0, 0]);
  assert.deepEqual(rows(), []);
  r.off();
});

test("the label", () => {
  assert.equal(navMenuKeyLabel(true), "⌥K");
  assert.equal(navMenuKeyLabel(false), "Alt+K");
});
