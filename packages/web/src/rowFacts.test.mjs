/** The opt-in row facts (`rowFacts.ts`): each degrades to absent, never to a guess. */
import test from "node:test";
import assert from "node:assert/strict";
import { HOME_PICKS, HOME_PICKS_DEFAULT, parseRowPicks, ROW_FACTS, ROW_PICKS, rowPicksFrom, TAB_PICKS_DEFAULT, rowFactsOf, span, whenText } from "./rowFacts.ts";

const NOW = new Date(2026, 10, 26, 16, 40).getTime();
const H = 3600e3;

test("nothing picked draws nothing; picks come back in one fixed order", () => {
  const s = { createdAt: NOW - 3 * H, running: true, lastTurnAt: NOW - H, model: "opus", contextLeft: 42 };
  assert.deepEqual(rowFactsOf(s, [], NOW), []);
  assert.deepEqual(rowFactsOf(s, ["context", "opened", "idleFor"], NOW).map((f) => f.key), ["opened", "idleFor", "context"]);
  assert.deepEqual(rowFactsOf(s, ROW_FACTS, NOW).map((f) => f.text), ["opened 13:40", "open 3h", "idle 1h", "opus", "42% left"]);
});

test("idle for is read off lastTurnAt only, and absent while working, exited or unmeasured", () => {
  const base = { createdAt: NOW - 3 * H, running: true };
  assert.deepEqual(rowFactsOf(base, ["idleFor"], NOW), [], "no lastTurnAt: absent, not 0");
  assert.deepEqual(rowFactsOf({ ...base, lastTurnAt: NOW - H, turnActive: true }, ["idleFor"], NOW), []);
  assert.deepEqual(rowFactsOf({ ...base, lastTurnAt: NOW - H, running: false }, ["idleFor", "openFor"], NOW), []);
  assert.deepEqual(rowFactsOf({ running: true }, ["context", "model", "opened"], NOW), []);
});

test("an instant reads as a clock today, else the person's date pattern and the time", () => {
  assert.equal(whenText(new Date(2026, 10, 26, 9, 5).getTime(), NOW), "09:05");
  assert.equal(whenText(new Date(2026, 10, 24, 9, 5).getTime(), NOW, "yyyy.mm.dd"), "11.24 09:05");
  assert.equal(whenText(new Date(2025, 10, 3, 9, 5).getTime(), NOW, "yyyy.mm.dd"), "2025.11.03 09:05");
  assert.equal(span(90e3), "1m");
  assert.equal(span(50 * H), "2d");
});

test("a stored pick: junk dropped, a list outside the offered set trimmed, not-a-list is null", () => {
  assert.equal(parseRowPicks("openFor"), null);
  assert.deepEqual(parseRowPicks(["idleFor", "bogus", "opened"]), ["opened", "idleFor"]);
  assert.deepEqual(parseRowPicks(["model", "idleFor"], HOME_PICKS), ["idleFor"]);
  assert.deepEqual(parseRowPicks([]), []);
});

test("how it was opened and the parts are picks like any other (R-tabs-032)", () => {
  const s = { origin: { kind: "backlog" }, createdAt: NOW - 3 * H, running: true };
  assert.deepEqual(rowFactsOf(s, [], NOW), [], "switched off it is not said");
  assert.deepEqual(rowFactsOf(s, ["curves", "openFor", "origin", "prompts"], NOW).map((f) => f.key), ["origin", "openFor"], "a part is no fact on the line");
  assert.deepEqual(rowFactsOf({ createdAt: NOW }, ["origin"], NOW), [], "the default way is never said");
});

test("a list from before the parts were a choice keeps what was always drawn (R-tabs-032)", () => {
  const home = (now, old) => rowPicksFrom(now, old, HOME_PICKS, HOME_PICKS_DEFAULT);
  assert.deepEqual(home(null, null), [...HOME_PICKS_DEFAULT]);
  assert.deepEqual(home(null, ["idleFor"]), ["origin", "idleFor", "prompts", "flag", "curves"], "their facts, not the default's clock");
  assert.deepEqual(home(null, []), ["origin", "prompts", "flag", "curves"]);
  assert.deepEqual(home([], ["idleFor"]), [], "a new list wins, also an empty one");
  assert.deepEqual(rowPicksFrom(null, ["model"], ROW_PICKS, TAB_PICKS_DEFAULT), ["origin", "model"]);
});
