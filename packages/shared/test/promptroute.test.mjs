// The times a suggestion may carry, and how much of long words is read (`shared/promptroute.ts`, R-prompts-011).
import test from "node:test";
import assert from "node:assert/strict";
import {
  PROMPT_ROUTE_TEXT_CHARS, cleanLocalTime, promptRouteWords, routeAtMs,
} from "../dist/index.js";

test("R-prompts-011: routeAtMs reads the phone's zone, and never a past or a far time", () => {
  const now = Date.UTC(2026, 11, 28, 20, 0);
  assert.equal(routeAtMs("2026-12-28T23:00", now, "Europe/Berlin"), Date.UTC(2026, 11, 28, 22, 0));
  assert.equal(routeAtMs("2026-12-28T23:00", now, "America/New_York"), Date.UTC(2026, 11, 29, 4, 0));
  assert.equal(routeAtMs("2026-12-28T20:59", now, "Europe/Berlin"), undefined, "past there");
  assert.equal(routeAtMs("2027-02-25T20:00", now, "Etc/UTC"), Date.UTC(2027, 1, 25, 20, 0));
  assert.equal(routeAtMs("2027-02-27T20:00", now, "Etc/UTC"), undefined, "more than 60 days");
  assert.equal(routeAtMs("soon", now, "Etc/UTC"), undefined);
  assert.equal(routeAtMs(undefined, now), undefined);
  assert.equal(cleanLocalTime("2026-12-28T23:00:59"), "2026-12-28T23:00");
});

test("promptRouteWords: long words keep their start and their end", () => {
  assert.equal(promptRouteWords("  hi  "), "hi");
  const w = promptRouteWords(`start ${"x".repeat(20_000)} tonight`);
  assert.equal(w.length, PROMPT_ROUTE_TEXT_CHARS);
  assert.ok(w.startsWith("start ") && w.endsWith(" tonight"));
});
