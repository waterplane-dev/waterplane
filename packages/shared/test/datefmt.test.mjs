/** A person's date pattern (`src/datefmt.ts`): tokens, the year dropped this year, a bad pattern falls back to the device's. */
import test from "node:test";
import assert from "node:assert/strict";
import { chartDayText, cleanDateFmt, clockText, dateText, dayText, dayTimeText, fillDate, whenText, withoutYear } from "../dist/index.js";

const NOW = new Date(2026, 10, 26, 17, 0).getTime();
const T = new Date(2026, 1, 6, 9, 5).getTime();
const LAST_YEAR = new Date(2025, 11, 31, 23, 59).getTime();

test("tokens fill, longest first, case-insensitive", () => {
  assert.equal(fillDate(T, "yyyy.mm.dd"), "2026.02.06");
  assert.equal(fillDate(T, "YYYY-MM-DD"), "2026-02-06");
  assert.equal(fillDate(T, "d mmm yy"), "6 Feb 26");
  assert.equal(fillDate(T, "m/d/yyyy"), "2/6/2026");
});

test("the year leaves with one separator, and only this year", () => {
  assert.equal(withoutYear("yyyy.mm.dd"), "mm.dd");
  assert.equal(withoutYear("dd.mm.yyyy"), "dd.mm");
  assert.equal(withoutYear("d mmm yyyy"), "d mmm");
  assert.equal(dayText(T, "yyyy.mm.dd", NOW), "02.06");
  assert.equal(dayText(LAST_YEAR, "yyyy.mm.dd", NOW), "2025.12.31");
  assert.equal(dateText(T, "yyyy.mm.dd"), "2026.02.06");
  assert.equal(dayTimeText(T, "yyyy.mm.dd", NOW), "02.06 09:05");
});

test("a stored pattern without a day and a month, too long or not a string is the device's", () => {
  assert.equal(cleanDateFmt("yyyy.mm.dd"), "yyyy.mm.dd");
  assert.equal(cleanDateFmt("yyyy"), "");
  assert.equal(cleanDateFmt(42), "");
  assert.equal(cleanDateFmt("x".repeat(40) + "dd mm"), "");
  assert.notEqual(dateText(T, ""), "", "the device's own still writes something");
  assert.equal(dateText(NaN, "yyyy.mm.dd"), "");
});

test("a past moment is as short as it can be said without doubt", () => {
  const at = (days, h = 0) => NOW - days * 86_400_000 - h * 3_600_000;
  const clock = clockText;
  assert.equal(whenText(NOW, NOW), clock(NOW));
  assert.equal(whenText(at(3), NOW), `${new Date(at(3)).toLocaleDateString([], { weekday: "short" })} ${clock(at(3))}`);
  assert.doesNotMatch(whenText(at(7), NOW), /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d/, "a weekday seven days back reads as this week's");
});

test("a chart names a near day without its year on both sides of New Year, and a far one with it", () => {
  const jan1 = new Date(2027, 0, 1, 0, 30).getTime(), at = (y, m, d) => new Date(y, m - 1, d).getTime();
  assert.equal(chartDayText(at(2026, 12, 26), "yyyy.mm.dd", jan1), "12.26");
  assert.equal(chartDayText(at(2027, 1, 7), "yyyy.mm.dd", at(2026, 12, 31)), "01.07");
  assert.equal(chartDayText(at(2026, 1, 1), "yyyy.mm.dd", jan1), "2026.01.01", "the same day a year ago would share its name");
  assert.equal(chartDayText(at(2025, 12, 26), "yyyy.mm.dd", jan1), "2025.12.26");
});
