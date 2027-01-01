import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bucketText, busiestDayTitle, busiestHourTitle, costliestTitle, longestTitle, weekTitle, clockTitle, dayName, launchesTitle, mostTitle, onDay, fromToTitle, perRequestTitle, risenTitle, runningPoints, runningTitle, spanWords, upWords, usageTitle, valueOnDay, wholeDaysWords,
} from "./chartWords.ts";

const NOW = new Date(2026, 11, 31, 20).getTime(); // a Thursday
const day = (d, v = 0, m = 11) => ({ t: new Date(2026, m, d).getTime(), v });

test("R-usage-025: a day has its date, as the axis under the chart does, and its weekday while it is this week's", () => {
  assert.equal(dayName(day(31).t, NOW), "today");
  assert.equal(onDay(day(30).t, NOW), "yesterday");
  assert.equal(onDay(day(29).t, NOW), "on Tue, Dec 29");
  assert.equal(dayName(day(26).t, NOW), "Sat, Dec 26");
  assert.match(dayName(day(24).t, NOW), /24/);
  assert.match(bucketText(day(24).t, false), /24/);
});

test("the running total says how much, in what span, and when half of it came", () => {
  const pts = [day(26, 10), day(29, 40), day(30, 50)];
  assert.equal(runningTitle(pts, true, "in the last 30 days", false, NOW), "Half of the money in the last 30 days came since yesterday");
  assert.equal(runningTitle([day(31, 5)], true, "in the last 30 days", false, NOW), "$5.00 in the last 30 days");
  assert.equal(runningTitle([day(31, 0)], true, "since Aug 28", false, NOW), null);
  assert.match(spanWords("all time", day(28, 0, 7).t, NOW), /^since .*28/);
});

test("the busiest day is named with its amount, and one day alone is said to be alone", () => {
  assert.equal(busiestDayTitle([day(29, 61.2), day(30, 3)], true, NOW), "Tue, Dec 29 was the busiest day: $61.20");
  assert.equal(busiestDayTitle([day(31, 61.2)], true, NOW), "$61.20 today, the only day with work in it");
});

test("what most of it was, by kind and by model", () => {
  assert.equal(mostTitle([{ name: "cache read", v: 96 }, { name: "output", v: 4 }], false), "Cache reads were 96% of the tokens");
  assert.equal(mostTitle([{ name: "opus-5-6", v: 84 }, { name: "sonnet-5-6", v: 16 }], true), "opus-5-6 cost 84% of the money");
  assert.equal(mostTitle([], true), null);
});

test("launches: most of them on a day only when it really is most", () => {
  assert.equal(launchesTitle([day(29, 20), day(30, 9)], null, NOW), "29 subagents started, most of them on Tue, Dec 29");
  assert.equal(launchesTitle([day(28, 9), day(29, 10), day(30, 9)], null, NOW), "28 subagents started, at most 10 in a day, on Tue, Dec 29");
  assert.equal(launchesTitle([day(29, 1)], null, NOW), "1 subagent started, on Tue, Dec 29");
  assert.equal(launchesTitle([], null, NOW), null);
});

test("a request's price against the week before, and a line that stopped earlier says to when", () => {
  assert.equal(perRequestTitle([day(24, 0.1), day(31, 0.115)], NOW), "A request cost $0.12 in the last 7 days, 15% more than the week before");
  assert.match(perRequestTitle([day(20, 0.1)], NOW), /^A request cost \$0\.10 in the 7 days to .*20$/);
  assert.equal(perRequestTitle([], NOW), null);
});

test("the clock's busiest hour", () => {
  const v = Array(24).fill(1); v[18] = 77;
  assert.equal(clockTitle(v, true), "The hour from 18:00 carries the most: 77% of the money");
});

test("the running line is level through a quiet stretch and never slopes across it", () => {
  const H = 3_600_000;
  assert.deepEqual(runningPoints([{ t: H, v: 2 }, { t: 5 * H, v: 3 }], (t) => t + H, 0, 8 * H),
    [[0, 0], [H, 0], [2 * H, 2], [5 * H, 2], [6 * H, 5], [8 * H, 5]]);
  assert.deepEqual(runningPoints([{ t: 0, v: 2 }], (t) => t + H, 0, H / 2), [[0, 0], [H / 2, 2]]);
});

test("a limit's curve: a projection only where there is one, and a finished week says what it reached", () => {
  const base = { out: null, back: 0, peak: 63, rise: 4, since: new Date(2026, 11, 31, 18).getTime() };
  assert.match(usageTitle(base, NOW), /^Up 4 points since \S+/);
  assert.match(usageTitle({ ...base, rise: 0 }, NOW), /^No change since/);
  assert.equal(usageTitle({ ...base, out: { kind: "lasts", pctAtReset: 27.6 } }, NOW), "At this rate about 28% is used by the reset");
  assert.match(usageTitle({ ...base, out: { kind: "full", at: day(31).t } }, NOW), /^At this rate it is full around/);
  assert.equal(usageTitle({ ...base, back: 1 }, NOW), "Last week reached 63%");
});

test("where the week went: the repo that took most, and the busiest day only where there are two", () => {
  const repos = [{ name: "shop", v: 79 }, { name: "game", v: 21 }];
  assert.equal(weekTitle(repos, [day(29, 60), day(30, 40)], "$100.00", "this week", NOW), "shop took 79% of the $100.00 this week. Tue, Dec 29 was the busiest day");
  assert.equal(weekTitle(repos, [day(30, 40)], "$100.00", "in the last 7 days", NOW), "shop took 79% of the $100.00 in the last 7 days");
  assert.equal(weekTitle([], [], "$0", "this week", NOW), null);
  assert.equal(longestTitle(repos, false), "shop took 79% of the tokens");
  assert.equal(costliestTitle([50, 30, 5], 100), "The 3 dearest conversations cost $85.00, 85% of the money");
  assert.equal(costliestTitle([], 100), null);
});

test("R-usage-025: \"half of it\" is said of a half; more than that is said as its share", () => {
  assert.equal(runningTitle([day(30, 10), day(31, 90)], true, "in the last 30 days", false, NOW), "90% of the money in the last 30 days came since today");
  assert.equal(runningTitle([day(29, 1), day(30, 1), day(31, 98)], true, "in the last 30 days", false, NOW), "98% of the money in the last 30 days came since today");
});

test("R-usage-025: a window whose edges cannot be cut to the hour is worded as whole days", () => {
  const when = wholeDaysWords(day(10).t, day(17).t, NOW);
  assert.match(when, /^on the whole days .*10.* to .*17$/);
  assert.match(wholeDaysWords(day(24).t, day(31).t, NOW), / to today$/);
  assert.match(runningTitle([day(10, 5), day(17, 6)], true, when, false, NOW, true), /^\$11\.00 on the whole days /);
  assert.match(launchesTitle([day(28, 9), day(29, 10), day(30, 9)], when, NOW), /^28 subagents started on the whole days .*, at most 10 in a day, on Tue, Dec 29$/);
});

test("the newest value says its day as a person would", () => {
  assert.equal(valueOnDay("$297.21", day(31).t, NOW), "$297.21 today");
  assert.equal(valueOnDay("$297.21", day(29).t, NOW), "$297.21 on Tue, Dec 29");
});

test("one hour alone is not the busiest of anything", () => {
  const h = (n, v) => ({ t: new Date(2026, 11, 31, n).getTime(), v });
  assert.equal(busiestHourTitle([h(18, 5)], true, NOW), "$5.00 in the hour from today 18:00, the only one with work in it");
  assert.equal(busiestHourTitle([h(17, 2), h(18, 5)], true, NOW), "Today 18:00 was the busiest hour: $5.00");
});

test("a tie is named as a tie", () => {
  assert.equal(busiestDayTitle([day(30, 5), day(31, 5)], true, NOW), "Yesterday and today were the busiest days: $5.00 each");
  assert.equal(busiestDayTitle([day(29, 5), day(30, 5), day(31, 5)], true, NOW), "3 days were equally busy, and no day more: $5.00 each");
  assert.equal(longestTitle([{ name: "a", v: 5 }, { name: "b", v: 5 }], true), "a and b took 50% of the money each");
  assert.equal(clockTitle(Array(24).fill(1), false), "24 of the 24 hours carry the most: 4% of the tokens each");
});

test("conversations somebody picked out are not called the dearest, and a share of all time's money says so", () => {
  assert.equal(costliestTitle([400, 356.53], 5000, { cut: true }), "These 2 conversations cost $756.53, 15% of the money");
  assert.equal(costliestTitle([40], 100, { cut: true }), "This conversation cost $40.00, 40% of the money");
  assert.equal(costliestTitle([6, 5, 4, 3, 2, 1], 100, { cut: true }), "The 5 dearest of these conversations cost $20.00, 20% of the money");
  assert.equal(costliestTitle([50, 30], 100, { everything: true }), "The 2 dearest conversations cost $80.00, 80% of all the money on record");
});

test("R-desktop-034: zoomed in, a headline speaks of the stretch on screen and not of the whole span", () => {
  const line = [[0, 0], [10, 0], [20, 40], [30, 100]], said = "14:00 to 15:00";
  assert.equal(risenTitle(line, { from: 10, to: 25 }, true, said), "About $70.00 from 14:00 to 15:00");
  assert.equal(risenTitle(line, { from: 0, to: 10 }, true, said), "Nothing from 14:00 to 15:00");
  const pts = [{ t: 1, v: 12 }, { t: 5, v: 20 }, { t: 9, v: 31 }], pct = (v) => `${v}%`;
  assert.equal(fromToTitle(pts, { from: 1, to: 6 }, pct, "used", "No reading", said), "From 12% to 20% used, 14:00 to 15:00");
  assert.equal(fromToTitle(pts, { from: 4, to: 6 }, pct, "used", "No reading", said), "20% used from 14:00 to 15:00");
  assert.equal(fromToTitle(pts, { from: 6, to: 8 }, pct, "used", "No reading", said), "No reading from 14:00 to 15:00");
});

test("R-usage-025: hours put together are named as the stretch they are", () => {
  const h = (d, n, v) => ({ t: new Date(2026, 11, d, n).getTime(), v });
  assert.equal(busiestHourTitle([h(26, 12, 9), h(26, 18, 4)], true, NOW, 6), "Sat, Dec 26 12:00 to 18:00 were the busiest 6 hours: $9.00");
  assert.match(bucketText(h(26, 18, 0).t, 6), /26, 18:00 to 00:00$/);
  assert.match(bucketText(h(26, 18, 0).t, 1), /26, 18:00 to 19:00$/);
});

test("what up means, and whether it is added up", () => {
  assert.equal(upWords(false, true), "tokens added up; lower is cheaper");
  assert.equal(upWords(true), "dollars at list prices; lower is cheaper");
});
