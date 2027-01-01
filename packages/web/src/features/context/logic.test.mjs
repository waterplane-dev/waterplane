import test from "node:test";
import assert from "node:assert/strict";

import { compactOverdue, compactOverdueWords, compactToast, contextFallbackToast, contextSubject, openLine, REPLAN_NOTE, replanBlockedToast, replanDoneToast } from "./logic.ts";

const a = { id: "a" }, b = { id: "b" };

test("the row's session wins over the attached one", () => {
  assert.equal(contextSubject("b", [a, b], a), b);
});

test("no id, or a stale one, is the attached session", () => {
  assert.equal(contextSubject(null, [a, b], a), a);
  assert.equal(contextSubject("gone", [a, b], a), a);
});

test("nothing to show is null, so the sheet falls through", () => {
  assert.equal(contextSubject("gone", [a], null), null);
  assert.equal(contextSubject(null, [], null), null);
});

test("R-toolbar-017: the sheet says how long the session is open and its share of the week; what nobody measured is left out", () => {
  const s = { createdAt: Date.now() - 13 * 3_600_000, running: true, contextSpark: { costUsd: 5 } };
  assert.equal(openLine(s, 50), "open 13h · its cost is ≈0.1% of week");
  assert.equal(openLine(s, null), "open 13h");
  assert.equal(openLine({ ...s, running: false }, 50), "its cost is ≈0.1% of week");
  assert.equal(openLine({}, 50), null);
});

test("the compact receipt says whether it went or waits", () => {
  assert.equal(compactToast(true, "myapp · fix"), "sent /compact to myapp · fix");
  assert.equal(compactToast(false, "x"), "/compact is not sent yet — it goes when the link is back");
});

test("re-plan: the offline sentence says neither the Esc nor the prompt went; the note says what is lost", () => {
  assert.match(replanBlockedToast("api"), /Esc did not reach api, and the re-plan prompt was not sent/);
  assert.match(replanDoneToast("api"), /Esc to api and the re-plan prompt goes next/);
  assert.match(REPLAN_NOTE, /not reported back is lost/);
  assert.match(REPLAN_NOTE, /background keeps going/);
});

test("a door that asked for another conversation says which one it opened", () => {
  assert.match(contextFallbackToast("myapp · fix"), /not listed — showing myapp · fix/);
  assert.match(contextFallbackToast(null), /none is attached/);
});

test("the carried section is drawn without samples, and the doors in the unmeasured branch (source pin)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("./ContextSheet.tsx", import.meta.url), "utf8");
  assert.match(src, /!samples\.length && doc && <CarriedSection/);
  const unmeasured = src.slice(src.indexOf("if (unmeasured) {"));
  assert.ok(unmeasured.slice(0, unmeasured.indexOf("</Hint>")).includes("{doorsRow}"));
  const setup = readFileSync(new URL("./actions.ts", import.meta.url), "utf8");
  // The door lands on the agents region, whose first card is the always-on list.
  assert.match(setup, /region: "agents"/);
});

// Numbers from the session that showed it (2026-12-24, Claude Code 2.1.358): nine compactions at
// ~367k, then none up to 881k.
const T0 = Date.parse("2026-12-24T12:00:00Z");
const at = (min, tok, model = 0) => ({ t: T0 + min * 60_000, tok, model });
const auto = (min, preTok, postTok = 50_000) => ({ t: T0 + min * 60_000, kind: "compact", trigger: "auto", preTok, postTok });
const manual = (min, preTok, postTok) => ({ ...auto(min, preTok, postTok), trigger: "manual" });
const setTo = (tokens) => ({ tokens, source: tokens == null ? "unset" : "project" });
const stuck = {
  samples: [at(0, 60_000), at(10, 366_000), at(12, 112_000), at(60, 379_000), at(70, 475_000), at(80, 613_000), at(90, 881_000)],
  events: [auto(11, 367_726)], autoCompactTok: 367_726, autoCompactSet: setTo(400_000),
};

test("R-token-stats-016: a conversation that stopped compacting is overdue, against where it last did", () => {
  assert.deepEqual(compactOverdue(stuck), { tok: 881_000, lineTok: 367_726, from: "measured" });
  // No setting in force: the measurement alone is enough.
  assert.equal(compactOverdue({ ...stuck, autoCompactSet: setTo(null) })?.from, "measured");
  assert.equal(compactOverdue({ ...stuck, autoCompactSet: undefined })?.from, "measured");
});

test("R-token-stats-016: a manual /compact that leaves the window high does not clear the card", () => {
  const events = [...stuck.events, manual(99, 787_869, 254_569)];
  const then = (...more) => compactOverdue({ ...stuck, events, samples: [...stuck.samples, ...more] });
  assert.equal(then(), null, "no request since the tap: the window now is not known");
  assert.equal(then(at(100, 468_711))?.tok, 468_711, "back at the first reading, not the third");
  assert.equal(then(at(100, 90_000)), null, "and gone when it worked");
  // Once it compacts by itself again, the count starts over.
  assert.equal(compactOverdue({ ...stuck, events: [...events, auto(110, 520_000)], autoCompactTok: 367_726, samples: [...stuck.samples, at(111, 450_000)] }), null);
});

test("R-token-stats-016: with no compaction to measure, the setting is the line", () => {
  const doc = { ...stuck, events: [], autoCompactTok: null };
  assert.deepEqual(compactOverdue(doc), { tok: 881_000, lineTok: 400_000, from: "setting" });
  assert.equal(compactOverdue({ ...doc, autoCompactSet: setTo(null) }), null, "neither known: absent, never a guess");
});

test("R-token-stats-016: an ordinary overshoot, a raised window and a new model are not overdue", () => {
  // One request may jump past the line before the compaction between two requests runs.
  assert.equal(compactOverdue({ ...stuck, samples: [at(10, 366_000), at(12, 112_000), at(60, 700_000)] }), null);
  // Several readings, but only a few percent over.
  assert.equal(compactOverdue({ ...stuck, samples: [at(10, 366_000), at(12, 112_000), at(60, 405_000), at(61, 410_000), at(62, 415_000)] }), null);
  // Readings from before the newest compaction do not count towards it.
  assert.equal(compactOverdue({ ...stuck, samples: [at(8, 500_000), at(9, 510_000), at(10, 520_000), at(60, 530_000)] }), null);
  // The window was raised since: the larger line wins.
  assert.equal(compactOverdue({ ...stuck, autoCompactSet: setTo(900_000) }), null);
  // Another model runs now, and where "auto" compacts differs by model.
  const moved = stuck.samples.map((s) => (s.t > T0 + 12 * 60_000 ? { ...s, model: 1 } : s));
  assert.equal(compactOverdue({ ...stuck, samples: moved, autoCompactSet: setTo(null) }), null);
  assert.equal(compactOverdue({ ...stuck, samples: [] }), null);
});

test("R-token-stats-016: the card names both sizes, and /compact only where it can be tapped", () => {
  const w = compactOverdueWords(compactOverdue(stuck), true);
  assert.equal(w.head, "auto-compact has stopped here");
  assert.match(w.note, /last ran at 368k and the window is now 881k\. Tap \/compact, and once more if/);
  assert.doesNotMatch(compactOverdueWords(compactOverdue(stuck), false).note, /\/compact/);
  assert.match(compactOverdueWords({ tok: 620_000, lineTok: 400_000, from: "setting" }, true).note, /setting is 400k and the window is now 620k/);
});
