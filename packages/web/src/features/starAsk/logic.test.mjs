import { test } from "node:test";
import assert from "node:assert/strict";
import { SETTING_ROWS } from "../../settingsIndex.ts";
import { NO_USE, STAR_DAYS, STAR_SENDS, countSend, isOwnPrompt, parseUse, starDue } from "./logic.ts";

const DAY = 86_400_000;
const T0 = 1_800_000_000_000;
const used = { since: T0, sends: STAR_SENDS };
const due = (over = {}) => starDue({ use: used, asked: false, demo: false, busy: false, now: T0 + STAR_DAYS * DAY, ...over });

test("R-ui-148: the star question waits for both enough prompts and enough days", () => {
  assert.equal(due(), true);
  assert.equal(due({ now: T0 + (STAR_DAYS - 1) * DAY }), false);
  assert.equal(due({ use: { since: T0, sends: STAR_SENDS - 1 } }), false);
  assert.equal(due({ use: NO_USE }), false);
});

test("R-ui-148: once answered it never comes back, and it stays out of the demo and behind another card", () => {
  assert.equal(due({ asked: true, now: T0 + 999 * DAY }), false);
  assert.equal(due({ demo: true }), false);
  assert.equal(due({ busy: true }), false);
});

test("only a prompt the person sent counts as use", () => {
  const own = { actor: "user", source: "compose", kind: "prompt", result: "ok" };
  assert.equal(isOwnPrompt(own), true);
  for (const over of [{ actor: "auto" }, { source: "backlog" }, { kind: "keys" }, { result: "failed" }, { result: "retry" }]) {
    assert.equal(isOwnPrompt({ ...own, ...over }), false, JSON.stringify(over));
  }
});

test("the count starts the clock on its first prompt and stops writing once it is full", () => {
  let u = countSend(NO_USE, T0);
  assert.deepEqual(u, { since: T0, sends: 1 });
  u = countSend(u, T0 + DAY);
  assert.deepEqual(u, { since: T0, sends: 2 });
  assert.equal(countSend(used, T0 + DAY), used);
});

test("a stored count that cannot be read starts again", () => {
  for (const bad of [null, 3, "x", {}, { since: 1 }, { since: "a", sends: 4 }, { since: T0, sends: NaN }]) assert.equal(parseUse(bad), NO_USE);
  assert.deepEqual(parseUse({ since: T0, sends: 9999 }), used);
});

test("the way back the card names is a row in Settings", () => {
  const row = SETTING_ROWS.find((r) => r.id === "star-github");
  assert.equal(row?.label, "star on GitHub");
});
