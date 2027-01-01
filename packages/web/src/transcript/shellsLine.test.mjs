// The background shells in the strip's few words (R-toolbar-014): they share a line with the floating buttons.
import test from "node:test";
import assert from "node:assert/strict";
import "../../../../scripts/lib-tsload.mjs";

const { shellsLine } = await import("./shellsLine.ts");
const now = Date.now();
const sh = (o = {}) => ({ pid: 1, command: "npm test", startedAt: now - 4 * 60_000, workers: 1, cpuMovedAt: now, outputAt: now, ...o });

test("a lone running shell is its count and its age, no word for running", () => {
  assert.equal(shellsLine([sh()], now), "1 shell · 4m");
  assert.equal(shellsLine([sh({ serverLike: true })], now), "1 shell · 4m");
});

test("a shell that can never end says so; the session's own foreground command is not counted", () => {
  assert.equal(shellsLine([sh({ selfMatch: true })], now), "1 shell · never ends");
  assert.equal(shellsLine([sh(), sh({ pid: 2, foreground: true })], now), "1 shell · 4m");
});

test("several shells are counted", () => {
  assert.match(shellsLine([sh(), sh({ pid: 2 })], now), /^2 shells/);
});
