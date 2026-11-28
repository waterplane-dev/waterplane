/** A person's date pattern (`src/datefmt.ts`): tokens, the year dropped this year, a bad pattern falls back to the device's. */
import test from "node:test";
import assert from "node:assert/strict";
import { cleanDateFmt, dateText, dayText, dayTimeText, fillDate, withoutYear } from "../dist/index.js";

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
