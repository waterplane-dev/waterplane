import { test } from "node:test";
import assert from "node:assert/strict";
import { launchModesOf, launchModesProblems, launchModeRefusal, PERMISSION_MODE_NAMES } from "../dist/index.js";

test("absent launchModes inherits permissionModes", () => {
  const caps = { permissionModes: ["default", "plan"] };
  assert.deepEqual(launchModesOf(caps), ["default", "plan"]);
  assert.deepEqual(launchModesOf({ ...caps, launchModes: ["default"] }), ["default"]);
  assert.deepEqual(launchModesProblems(caps.permissionModes, undefined), []);
  assert.equal(launchModeRefusal("X", "plan", caps), null);
  assert.equal(launchModeRefusal("X", undefined, { ...caps, launchModes: ["default"] }), null);
});

test("problems are sentences: empty, not a list, unknown, outside permissionModes", () => {
  assert.match(launchModesProblems(["default"], [])[0], /empty/);
  assert.match(launchModesProblems(["default"], "x")[0], /must be a list/);
  assert.match(launchModesProblems(["default"], ["nope"])[0], /not a known permission mode/);
  assert.match(launchModesProblems(["default"], ["plan"])[0], /not in caps\.permissionModes/);
  assert.deepEqual(launchModesProblems(["default", "plan"], ["plan"]), []);
});

test("a mode listed twice is refused, naming it once (review minor 6: the picker drew two rows)", () => {
  const p = launchModesProblems(["default", "plan"], ["default", "plan", "default", "default"]);
  assert.equal(p.length, 1);
  assert.match(p[0], /names "default" more than once; list each mode once/);
  assert.deepEqual(launchModesProblems(["default", "plan"], ["default", "plan"]), []);
});

test("refusal names the set, and says when the mode is live-only", () => {
  const caps = { permissionModes: ["default", "plan"], launchModes: ["default"] };
  assert.match(launchModeRefusal("Codex", "plan", caps), /cannot start in "plan" mode \(it can switch to it once running\); it starts in: default/);
  assert.doesNotMatch(launchModeRefusal("Codex", "auto", caps), /switch to it/);
  assert.ok(PERMISSION_MODE_NAMES.includes("bypassPermissions"));
});

import { spendUnitProblems } from "../dist/index.js";

test("spendUnitProblems: absent or a plain name passes; anything else is refused in words", () => {
  assert.deepEqual(spendUnitProblems(undefined), []);
  assert.deepEqual(spendUnitProblems("AI credits"), []);
  for (const bad of ["", "  ", 3, " AI credits", "x".repeat(33)]) assert.equal(spendUnitProblems(bad).length, 1, String(bad));
});

import { cleanModeWords } from "../dist/index.js";

test("cleanModeWords: only known modes, one short clean line each, else absent", () => {
  assert.deepEqual(cleanModeWords({ default: { title: " Build\n", desc: "Edits\u0007 files" }, nope: { title: "x", desc: "y" }, plan: { title: "", desc: "y" } }),
    { default: { title: "Build", desc: "Edits files" } });
  assert.equal(cleanModeWords({ plan: { title: "x".repeat(99), desc: "y".repeat(999) } }).plan.desc.length, 160);
  for (const bad of [undefined, null, "Build", {}, { plan: null }, { plan: { title: 3, desc: "y" } }]) assert.equal(cleanModeWords(bad), undefined);
});
