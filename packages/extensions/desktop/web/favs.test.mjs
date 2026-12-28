import { test } from "node:test";
import assert from "node:assert/strict";
import { FAV_MAX, addFav, chordLabel, cleanFavs, cleanKey, favEvent, favLabel, lastChord, removeFav } from "./favs.ts";
import { keyWords } from "./keys.ts";
import { cleanDesktopInput } from "../shared/wire.mts";

test("a written key becomes the helper's key: one character, a named key in any case, an alias", () => {
  assert.equal(cleanKey("5"), "5");
  assert.equal(cleanKey("S"), "s");
  assert.equal(cleanKey(" "), "Space");
  assert.equal(cleanKey("f5"), "F5");
  assert.equal(cleanKey("esc"), "Escape");
  assert.equal(cleanKey("Tab"), "Tab");
  assert.equal(cleanKey("hello"), null);
  assert.equal(cleanKey(""), null);
});

test("adding a shortcut: ordered modifiers, an optional name, no doubles, a cap — refusals are sentences", () => {
  let list = addFav([], ["shift", "cmd"], "5", " shot ");
  assert.deepEqual(list, [{ mods: ["cmd", "shift"], key: "5", name: "shot" }]);
  assert.equal(chordLabel(list[0]), "⌘⇧5");
  assert.equal(favLabel(list[0]), "shot ⌘⇧5");
  assert.match(addFav(list, ["cmd", "shift"], "5"), /already saved/);
  assert.match(addFav(list, ["cmd"], "nope"), /not a key/);
  assert.match(addFav(list, ["cmd"], ""), /Write the key/);
  list = addFav(list, ["ctrl"], "esc");
  assert.equal(favLabel(list[1]), "⌃Esc");
  assert.deepEqual(removeFav(list, 0).map((f) => f.key), ["Escape"]);
  let full = [];
  for (let i = 0; i < FAV_MAX; i++) full = addFav(full, ["cmd"], String.fromCharCode(97 + i));
  assert.match(addFav(full, ["cmd"], "9"), /remove one first/);
});

test("the stored list is cleaned: junk dropped, doubles dropped, and every shortcut sends an event the host accepts", () => {
  const list = cleanFavs([{ mods: ["shift", "cmd", "bogus"], key: "5" }, { mods: ["cmd", "shift"], key: "5" }, { key: "nope" }, 3, null, { key: "F5" }]);
  assert.deepEqual(list, [{ mods: ["cmd", "shift"], key: "5" }, { mods: [], key: "F5" }]);
  assert.deepEqual(cleanFavs("x"), []);
  for (const f of list) assert.ok(cleanDesktopInput(favEvent(f)));
});

test("the last chord sent is the last key with a modifier, never plain text or a bare key", () => {
  assert.deepEqual(lastChord([{ k: "key", key: "5", mods: ["cmd", "shift"] }, { k: "text", s: "x" }, { k: "key", key: "Return", mods: [] }]), { key: "5", mods: ["cmd", "shift"] });
  assert.equal(lastChord([{ k: "text", s: "hi" }]), null);
});

test("a chord is written as the watched desktop's own keyboard and menus write it (R-desktop-031)", () => {
  const cut = { mods: ["cmd", "shift"], key: "s" }, reset = { mods: ["alt", "ctrl"], key: "Delete" };
  assert.equal(chordLabel(cut, keyWords("linux")), "Super+Shift+S");
  assert.equal(chordLabel(reset, keyWords("linux")), "Ctrl+Alt+Del");
  assert.equal(chordLabel(cut, keyWords("windows")), "Win+Shift+S");
  assert.equal(chordLabel({ mods: [], key: "Return" }, keyWords("linux")), "Enter", "no modifier, no plus");
  for (const os of ["mac", undefined]) assert.equal(chordLabel(cut, keyWords(os)), "⌘⇧S", "an older host does not say: as it always was");
  const list = addFav([], ["shift", "ctrl"], "t", "", keyWords("linux"));
  assert.deepEqual(list, [{ mods: ["ctrl", "shift"], key: "t" }], "what is stored and sent does not depend on the words");
  assert.match(addFav(list, ["ctrl", "shift"], "t", "", keyWords("linux")), /^Ctrl\+Shift\+T is already saved/);
});
