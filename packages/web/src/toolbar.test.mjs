/**
 * What the ☰ menu draws beside the header's buttons (`toolbar.ts`).
 *
 *     node --test packages/web/src/toolbar.test.mjs
 */
import "../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { inMenu, loadToolbarCfg, TOOLBAR_ITEMS } = await import("./toolbar.ts");
const { LS } = await import("./storage.ts");

test("R-toolbar-015: a line that is a header button is not in the menu, and unpinning brings it back", () => {
  const cfg = { hidden: ["build"], pinned: ["outline", "plugins", "bookmark"] };
  assert.equal(inMenu(cfg, "outline"), false);
  assert.equal(inMenu({ ...cfg, pinned: [] }, "outline"), true);
  assert.equal(inMenu(cfg, "build"), false, "hidden by hand stays hidden");
  assert.equal(inMenu(cfg, "sent"), true);
  // Their pins only open the menu line, which holds the switches and the note.
  assert.equal(inMenu(cfg, "plugins"), true);
  assert.equal(inMenu(cfg, "bookmark"), true);
});

test("R-toolbar-016: what another control on the session screen does is not a menu line", () => {
  const ids = TOOLBAR_ITEMS.map((t) => t.id);
  for (const gone of ["history", "image", "file", "model", "ctx", "cpu", "usage", "teleport", "remote", "tasks", "fork", "untracked"]) assert.ok(!ids.includes(gone), gone);
});

test("a saved pin on the old count line moves to Changes, in its place and once; pins on removed lines go", () => {
  store.set(LS.toolbar, JSON.stringify({ hidden: [], order: [], pinned: ["usage", "files", "untracked", "diff", "links:links"], readerPins: 1, scrollbackPin: 1, browsePin: 1, starPin: 1, followupPin: 1 }));
  assert.deepEqual(loadToolbarCfg().pinned, ["files", "diff", "links:links"]);
});
