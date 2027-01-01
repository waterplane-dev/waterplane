import { test } from "node:test";
import assert from "node:assert/strict";
import { cacheReading, zeroTotals } from "@waterplane/shared";
import { cacheLine, carriedNote, turnParts } from "./turnWords.ts";

const T = { ...zeroTotals(), turns: 10, cacheRead: 2_150_000, cacheWrite: 60_000, input: 10_000, output: 20_000 };

test("R-usage-025: what a turn carried is one figure, on the tile, in the line and in the fold", () => {
  assert.equal(carriedNote(T), "each carried 222k");
  assert.match(cacheLine(T), /A turn carried 222k of context\.$/);
  assert.match(cacheReading(T, "corpus").contextNote, /^The mean turn carried 222k /);
  assert.equal(turnParts(T), "With its answer a turn comes to 224k tokens: 222k sent in and 2k written. Output is what the model wrote.");
  assert.equal(carriedNote(zeroTotals()), undefined);
  assert.equal(turnParts(zeroTotals()), null);
});
