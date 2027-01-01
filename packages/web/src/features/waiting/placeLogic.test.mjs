/**
 * Where the Backlog screen is: what opens on what, what one Back takes away, what a reload comes back to.
 *
 *     node --test packages/web/src/features/waiting/placeLogic.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { LIST_PLACE, aimedPage, hashOf, openedPlace, pageOf, patched, placeOfHash, pushed, topOf, withoutPage } from "./placeLogic.ts";

const open = (...pages) => pages.reduce((p, page) => pushed(p, page), LIST_PLACE);

test("list, group and item are one step each, and a step takes what lies over it along", () => {
  const p = open(pageOf(1, "tap"), pageOf(2, "item", { item: "intent:a" }));
  assert.deepEqual(p.pages.map((x) => x.at), ["list", "tap", "item"]);
  assert.equal(topOf(withoutPage(p, 2)).at, "tap");
  assert.equal(topOf(withoutPage(p, 1)).at, "list");
  assert.equal(withoutPage(p, 0), p, "the page the screen was opened on has no step");
  assert.equal(withoutPage(p, 99), p);
});

test("a search goes along from the list to a group; the list keeps its own, the group's is not the list's", () => {
  const list = patched(LIST_PLACE, { q: "map", find: true });
  const group = pushed(list, pageOf(1, "tap"));
  assert.deepEqual([topOf(group).q, topOf(group).find], ["map", true]);
  const other = patched(group, { q: "beds" });
  assert.equal(topOf(withoutPage(other, 1)).q, "map");
  assert.equal(topOf(pushed(group, pageOf(2, "item", { item: "x" }))).q, "");
});

test("a door: an item wins over a cut, a cut over a group, nothing is the whole list", () => {
  assert.equal(aimedPage({ item: "a", keys: ["b"], group: "tap" }, 1).at, "item");
  assert.deepEqual(aimedPage({ keys: ["b"], label: "From here", group: "tap" }, 1).cut, { keys: ["b"], label: "From here" });
  assert.equal(aimedPage({ group: "unsent" }, 1).at, "unsent");
  assert.equal(aimedPage({ repo: "/r" }, 1), null);
});

test("the address keeps the group and the repo; an item or a cut falls back to the group under it", () => {
  assert.deepEqual(hashOf(LIST_PLACE), {});
  const p = { ...open(pageOf(1, "finished"), pageOf(2, "item", { item: "x" })), repo: "/dev/a" };
  assert.deepEqual(hashOf(p), { page: "finished", repo: "/dev/a" });
  const back = placeOfHash(hashOf(p), 7);
  assert.deepEqual([back.repo, back.pages.map((x) => [x.id, x.at])], ["/dev/a", [[0, "list"], [7, "finished"]]]);
});

test("the old tabs land where their items are now, and a word nobody knows on the list", () => {
  const at = (page) => placeOfHash({ page }, 1).pages.map((x) => x.at);
  assert.deepEqual(at("queued"), ["list", "unsent"]);
  assert.deepEqual(at("scheduled"), ["list", "self"]);
  for (const old of ["activity", "backlog", "nonsense", undefined]) assert.deepEqual(at(old), ["list"], String(old));
});

test("each opening is a page of its own, the whole list too: a covered one and a new one never share a scroll", () => {
  const first = openedPlace({}, 4), second = openedPlace({ repo: "/r" }, 5);
  assert.deepEqual([first, second].map((p) => [p.repo, p.pages.map((x) => [x.id, x.at])]), [[null, [[4, "list"]]], ["/r", [[5, "list"]]]]);
  assert.deepEqual(openedPlace({ group: "tap" }, 6).pages.map((x) => [x.id, x.at]), [[6, "tap"]]);
});
