/** The CLI's wait between two tries, as the owner's phone showed it on 2026-12-31 (claude 2.1.358). */
import test from "node:test";
import assert from "node:assert/strict";
import { retryWaiting } from "../dist/index.js";

const RULE = "─".repeat(50);
const screen = (row, body = "") => `❯ Mac was rebooted\n${body}\n\n${row}\n\n${RULE}\n❯ \n${RULE}\n  ⏵⏵ auto mode on · esc to interrupt · ← 3 agents\n`;
const ROW = "✻ API error · retrying… · attempt 1/10";

test("the row above the composer is the CLI still at it", () => {
  assert.equal(retryWaiting(screen(ROW)), true);
  assert.equal(retryWaiting(screen("* API error · retrying… · attempt 10/10")), true);
});

test("anything else is not", () => {
  assert.equal(retryWaiting(screen("")), false, "nothing there");
  assert.equal(retryWaiting(screen("⏺ API error · retrying… · attempt 1/10")), false, "an answer that quotes it");
  assert.equal(retryWaiting(screen("⏺ It gave up.", ROW)), false, "an old row further up");
  assert.equal(retryWaiting(screen("✻ Crafted for 12s")), false);
  assert.equal(retryWaiting(ROW), false, "no composer in sight");
  assert.equal(retryWaiting(""), false);
});
