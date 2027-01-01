/** node --test packages/web/src/waiting/times.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import { dayText, setDatePattern } from "@waterplane/shared";
import { ago, since, when, whenAt } from "./times.ts";
import { DAY, HOUR, MIN, NOW, at } from "./waitingHarness.mjs";

test("a time ahead: today, tomorrow, the weekday inside a week, then the date", () => {
  assert.equal(when(at(10, 17), NOW), "today 17:00");
  assert.equal(when(at(11, 9), NOW), "tomorrow 09:00");
  assert.equal(when(at(15, 9), NOW), "Mon 09:00");
  assert.equal(when(at(16, 23, 59), NOW), "Tue 23:59", "six days on is still inside the week");
  assert.equal(when(at(17, 9), NOW), "17 Mar", "the same weekday again would be ambiguous");
  assert.equal(when(new Date(2028, 0, 5, 9).getTime(), NOW), "5 Jan 2028", "a year only when it is not this one");
});

test("tomorrow is the calendar's, not 24 hours on", () => {
  const late = at(10, 23, 50);
  assert.equal(when(late + 20 * MIN, late), "tomorrow 00:10");
});

test("since: the clock today, the day before that", () => {
  assert.equal(since(at(10, 9, 5), NOW), "09:05");
  assert.equal(since(at(8, 9, 5), NOW), "8 Mar 09:05");
});

test("the day is written in the order the person chose, and the clock stays", () => {
  setDatePattern("yyyy.mm.dd");
  try {
    assert.equal(when(at(17, 9), NOW), dayText(at(17, 9), "yyyy.mm.dd", NOW));
    assert.equal(since(at(8, 9, 5), NOW), `${dayText(at(8, 9, 5), "yyyy.mm.dd", NOW)} 09:05`);
    assert.equal(when(at(11, 9), NOW), "tomorrow 09:00", "a day that has a name keeps it");
  } finally { setDatePattern(""); }
});

test("an age", () => {
  assert.equal(ago(NOW - 20_000, NOW), "just now");
  assert.equal(ago(NOW + 5000, NOW), "just now", "a desktop clock slightly ahead never makes a negative age");
  assert.equal(ago(NOW - 12 * MIN, NOW), "12 min ago");
  assert.equal(ago(NOW - 23.9 * HOUR, NOW), "23 h ago");
  assert.equal(ago(NOW - DAY, NOW), "1 day ago");
  assert.equal(ago(NOW - 9.5 * DAY, NOW), "9 days ago");
});

test("a time somebody sets keeps its clock, however far off", () => {
  assert.equal(whenAt(at(11, 2), NOW), when(at(11, 2), NOW), "within a week it is the list's own");
  assert.match(whenAt(NOW + 20 * DAY, NOW), /^30 Mar 1[45]:00$/);
});
