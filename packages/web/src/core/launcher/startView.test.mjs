// R-tabs-027: which of the start page's two views is up. home.ts (which startView.ts answers) imports extensionless.
import test from "node:test";
import assert from "node:assert/strict";
import "../../../../../scripts/lib-tsload.mjs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) };
const { startViewOf, cleanStartView, chooseStartView, sessionsScroll } = await import("./startView.ts");
const { homeAsked } = await import("../route/home.ts");
const { LS } = await import("../../storage.ts");
const at = (o) => startViewOf({ used: null, wide: false, focus: false, cue: false, ...o });

test("R-tabs-027 a phone opens on Sessions, a wide window on Cockpit, and what was used last wins over both", () => {
  assert.equal(at({}), "sessions");
  assert.equal(at({ wide: true }), "advanced");
  assert.equal(at({ used: "advanced" }), "advanced");
  assert.equal(at({ used: "sessions", wide: true }), "sessions");
});

test("R-tabs-027 one repo asked for is shown on Cockpit, whatever was used last, and the demo's first note is on its button", () => {
  assert.equal(at({ used: "sessions", focus: true }), "advanced");
  assert.equal(at({ cue: true }), "advanced");
  assert.equal(at({ cue: true, used: "sessions" }), "sessions");
});

test("R-tabs-027 anything else on disk is no choice", () => {
  for (const v of [null, "", "repos", "Sessions"]) assert.equal(cleanStartView(v), null);
});

test("R-tabs-023 R-tabs-027 the logo leads to Sessions at its top, and that is kept for the next start", () => {
  chooseStartView("advanced");
  assert.equal(store.get(LS.startView), "advanced");
  sessionsScroll.top = 400;
  homeAsked.set(homeAsked.get() + 1);
  assert.equal(store.get(LS.startView), "sessions");
  assert.equal(sessionsScroll.top, 0);
});
