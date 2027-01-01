/**
 * Unsaved changes to an item come back with it: after a reload nothing but what is on disk is left.
 *
 *     node --test packages/web/src/core/send/parkedEdit.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

const disk = new Map();
globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => { disk.set(k, String(v)); }, removeItem: (k) => { disk.delete(k); }, key: (i) => [...disk.keys()][i] ?? null, get length() { return disk.size; } };

const { dropParkedEdit, parkEdit, restoreEdit } = await import("./parkedEdit.ts");
const { seedFromIntent } = await import("./sendSeeds.ts");

beforeEach(() => disk.clear());

const row = (over = {}) => ({ id: "i_1", cwd: "/r/app", state: "queued", payload: { kind: "prompt", steps: ["Sort the beds"] }, target: { kind: "repo" }, trigger: { kind: "idle" }, createdAt: 1, ...over });
/** The sheet's answers as it opens on `seed`. */
const opened = (seed) => ({ prompts: seed.prompts, target: seed.target, when: seed.when, sequential: false, details: { name: "", category: "", estimate: "", value: "" } });

test("changed words, details and time come back on the same item, and only there", () => {
  const seed = seedFromIntent(row()), was = opened(seed);
  parkEdit(seed.edit, { ...was, prompts: ["Sort the beds by date"], when: { kind: "held" }, details: { ...was.details, name: "Beds", estimate: "~$40", value: "high" } });
  const back = restoreEdit(seedFromIntent(row()));
  assert.deepEqual(back.prompts, ["Sort the beds by date"]);
  assert.deepEqual([back.resume.when, back.resume.details], [{ kind: "held" }, { name: "Beds", category: "", estimate: "~$40", value: "high" }]);
  assert.equal(restoreEdit(seedFromIntent(row({ id: "i_2" }))), null);
});

test("what was not changed is the item's own as it is now, so a save does not undo a change made elsewhere", () => {
  const seed = seedFromIntent(row()), was = opened(seed);
  parkEdit(seed.edit, { ...was, details: { ...was.details, name: "Beds" } });
  const back = restoreEdit(seedFromIntent(row({ payload: { kind: "prompt", steps: ["Rewritten at the desk"] }, manual: true, estimate: "2 h" })));
  assert.deepEqual(back.prompts, ["Rewritten at the desk"]);
  assert.deepEqual(back.resume.when, { kind: "held" });
  assert.deepEqual([back.resume.details.name, back.resume.details.estimate], ["Beds", "2 h"]);
});

test("undone, saved or left: nothing is kept", () => {
  const seed = seedFromIntent(row()), was = opened(seed), changed = { ...was, prompts: ["x"] };
  parkEdit(seed.edit, changed);
  parkEdit(seed.edit, was);
  assert.equal(restoreEdit(seed), null);
  parkEdit(seed.edit, changed);
  dropParkedEdit(seed.edit);
  assert.equal(restoreEdit(seed), null);
});
