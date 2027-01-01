import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import "../../../../../scripts/lib-tsload.mjs";

import { machineSteps } from "../../../../shared/dist/index.js";

const {
  agentsTitle, cardLabels, chartsOf, clockSec, diskText, cardSizes, cardsBusyTitle, cardsMemoryTitle, cpuTitle, fansAsDrawn, lastText, latestText, diskTitle, diskUnit, emptyWords, gbWords, gpuTitle, marksNear, memoryTitle, pctText, peakTop,
  reached, readingPts, restText, shortRecord, waiting, within, GB,
} = await import("./deskHistoryLogic.ts");

const MIN = 60_000, H = 60 * MIN, D = 24 * H;
const T0 = new Date(2026, 11, 29, 12, 0).getTime();
const day = { from: T0, to: T0 + D };
/** One value an hour from noon. */
const hourly = (...v) => v.map((x, i) => [T0 + i * H, x]);

// Every stretch here ends now: a clock alone names no day, and which day it was is `kit/chart/time`'s own test.
before(() => mock.timers.enable({ apis: ["Date"], now: T0 + D }));
after(() => mock.timers.reset());

test("the CPU's headline: average and peak, or how long it had no room left", () => {
  assert.equal(cpuTitle(hourly(20, 40, null), hourly(30, 87, null), null, null, day), "The CPU averaged 30%, at most 87%, at 13:00");
  // The minutes the desktop counted, not whole steps whose average is high: 50 min in a calm hour count, and as 50.
  assert.equal(cpuTitle(hourly(20, 82, 95), hourly(30, 100, 100), hourly(0, 50 * MIN, 58 * MIN), null, day), "The CPU averaged 66% and was at its limit for 1.8 h");
  assert.equal(cpuTitle(hourly(20, 95, 95), hourly(30, 100, 100), null, null, day), "The CPU averaged 70%, at most 100%, at 13:00", "an older desktop did not count them");
  assert.match(cpuTitle(hourly(97, 95), hourly(100, 100), null, null, day), /almost all the time: 96% on average$/);
  assert.equal(cpuTitle([], [], null, null, day), "CPU");
});

test("time at the limit is the same time in any view: 7 days never say less than the 24 hours inside them (R-desktop-034)", () => {
  const now = T0 + 7 * D, lines = Array.from({ length: 30 * 60 }, (_, i) => ({ k: "m", at: now - i * MIN, t: 1, c: i % 9 < 2 ? 97 : 20 })).reverse();
  const said = (len) => {
    const d = machineSteps(lines, now - len, now, 240, now), pts = (v) => v.map((x, i) => [d.from + (i + 0.5) * d.stepMs, x]);
    const t = cpuTitle(pts(d.cpu), pts(d.cpuMax), pts(d.cpuFullMs), pts(d.measuredMs), d);
    return Number(/at its limit for ([\d.]+) h/.exec(t)[1]);
  };
  assert.equal(said(D), 5.3);
  assert.equal(said(7 * D), 6.7);
});

test("an average weighs each step by how long the desktop was on in it", () => {
  assert.equal(cpuTitle(hourly(10, 80), hourly(10, 80), null, hourly(59 * MIN, MIN), day), "The CPU averaged 11%, at most 80%, at 13:00");
  assert.match(gpuTitle(hourly(10, 80), hourly(10, 80), hourly(59 * MIN, MIN), day), /^The GPU averaged 11%/);
});

test("memory, GPU and agents say their highest and when; nothing measured is never a zero", () => {
  assert.equal(memoryTitle(hourly(40, 58.14, 50), hourly(63.2, 60, 51), H, day), "Memory peaked at 63.2 GB, at 12:00", "the highest reading, not the highest average");
  assert.equal(memoryTitle(hourly(40, 58.14, 50), null, MIN, day), "Memory peaked at 58.1 GB, at 13:00");
  // From an older desktop a point that averages several minutes is no peak.
  assert.equal(memoryTitle(hourly(40, 58.14, 50), null, 6 * MIN, day), "Memory reached at least 58.1 GB, at 13:00");
  assert.equal(memoryTitle(hourly(40, 58.14, 50), null, H, day), "Memory reached at least 58.1 GB, at 13:00");
  assert.equal(gpuTitle(hourly(0, 1), hourly(2, 3), null, day), "The GPU had next to nothing to do");
  assert.equal(gpuTitle(hourly(10, 30), hourly(20, 97), null, day), "The GPU averaged 20%, at most 97%, at 13:00");
  assert.equal(agentsTitle(hourly(1, 15, 3), day), "At most 15 agents at once, at 13:00");
  assert.equal(agentsTitle(hourly(0, 0), day), "No agent was at work");
  assert.equal(agentsTitle(hourly(null, null), day), "Agents at once");
});

test("free disk space: how far it moved, or how low it got when it came back", () => {
  assert.equal(diskTitle(hourly(40, 35, 28), gbWords, day), "Free disk space fell by 12 GB, to 28 GB");
  assert.equal(diskTitle(hourly(28, 40), gbWords, day), "Free disk space grew by 12 GB, to 40 GB");
  assert.equal(diskTitle(hourly(40, 40.2), gbWords, day), "Free disk space stayed near 40.2 GB");
  assert.equal(diskTitle(hourly(40, 8, 41), gbWords, day), "Free disk space got down to 8 GB, at 13:00, and came back to 41 GB");
  assert.equal(diskUnit(148 * GB).text(148), "148 GB");
  assert.equal(diskUnit(2048 * GB).text(2), "2 TB");
  assert.deepEqual([diskText(148 * GB), diskText(1843.2 * GB)], ["148 GB", "1.80 TB"]);
  // On a disk drawn in TB, 45 GB are a fall like any other.
  const tb = diskUnit(1024 * GB);
  assert.equal(diskTitle(hourly(1.05, 1.006), tb.text, day, GB / tb.bytes), "Free disk space fell by 0.04 TB, to 1.01 TB");
});

test("which charts a screen has: a subject the desktop cannot read leaves none, and the screen says so", () => {
  const doc = { cpu: [1], used: [null], diskFree: [5], gpu: [3], cards: [] };
  assert.deepEqual(chartsOf(doc, () => true), ["cpu", "disk", "gpu"]);
  assert.deepEqual(chartsOf(doc, (k) => k === "memory"), []);
  assert.deepEqual(chartsOf({ ...doc, cards: [{}] }, (k) => k === "cpu"), ["cpu", "cards"]);
});

test("several graphics cards: two of one kind are told apart, and the headline names one", () => {
  const names = cardLabels(["NVIDIA GeForce RTX 4090", "NVIDIA GeForce RTX 4090", "RTX 3060"]);
  assert.deepEqual(names, ["RTX 4090 (1)", "RTX 4090 (2)", "RTX 3060"]);
  assert.equal(cardSizes(names.slice(0, 2), [24, 24]), "of 24 GB each");
  assert.equal(cardSizes(["A", "B"], [24, 12]), "of 24 GB (A) and 12 GB (B)");
  const cards = [{ label: names[0], pts: hourly(10, 20) }, { label: names[1], pts: hourly(60, 80) }];
  assert.equal(cardsBusyTitle(cards), "RTX 4090 (2) worked most: 70% on average");
  assert.equal(cardsBusyTitle([{ label: "RTX 3060", pts: hourly(60, 80) }]), "RTX 3060 averaged 70%, at most 80%");
  assert.equal(cardsMemoryTitle(cards, day), "RTX 4090 (2)'s memory peaked at 80 GB, at 13:00");
});

test("little data and none are sentences of their own", () => {
  const s = { from: T0, to: T0 + H };
  assert.equal(shortRecord([[T0 + 58 * MIN, 1], [T0 + 59 * MIN, 1]], MIN, T0 + 57 * MIN, s), "Recorded for 2 min so far");
  assert.equal(shortRecord(hourly(1, 1), MIN, T0 - D, s), null, "an old record is not a short one");
  assert.match(emptyWords(null, s), /^Nothing recorded yet/);
  assert.match(emptyWords(T0 + D, s), /this record starts on .* at 12:00\.$/);
  assert.match(emptyWords(T0 - D, s), /was not running then/);
});

test("the picked span shows as on its way only until it is here", () => {
  const now = T0 + 7 * D, doc = { from: now - D, to: now, oldest: T0 };
  assert.equal(waiting(doc, { end: null, ms: D }, now + MIN), false, "the read every minute does not blink");
  assert.equal(waiting(doc, { end: null, ms: 7 * D }, now), true);
  assert.equal(waiting({ from: T0, to: now, oldest: T0 }, { end: null, ms: 30 * D }, now), false, "a young record starts at its own start");
  assert.equal(waiting(doc, { end: now - D, ms: D }, now), true);
});

test("a headline is about the stretch on screen, also while zoomed", () => {
  assert.deepEqual(within(hourly(1, 2, 3), { from: T0 + H, to: T0 + H }), [[T0 + H, 2]]);
});

test("the person's marks are drawn only near the data", () => {
  assert.deepEqual(marksNear([10, 30, 0], 6), [10]);
  assert.deepEqual(marksNear([10, 30], 18), [10, 30]);
  assert.deepEqual(marksNear([10, 30], 15), [10], "a mark at twice the peak would press the line flat");
});

test("this phone's own readings go back on the clock, a stretch nobody watched as a gap", () => {
  const ats = [0, 5_000, 65_000];
  assert.deepEqual(readingPts(ats, 15_000, [1, 2, null, 4], 2), [[0, 2], [5_000, 4], [35_000, null], [65_000, 8]]);
  const pts = readingPts(ats, 15_000, [55, 71, null, 62]);
  assert.equal(restText(pts, (v) => `${v}°C`), "now 62°C, between 55°C and 71°C");
  assert.equal(restText([[0, 3]], String), "now 3, steady");
  // Under rows that say the latest figure, the legend says only how far it moved.
  assert.deepEqual([restText(pts, String, true), restText([[0, 3]], String, true), restText([], String, true)], ["55 to 71", "steady", "no reading"]);
  assert.equal(latestText(pts, true, String), "now 62");
  assert.equal(latestText(pts, false, String), "last 62", "the end of a stretch that is over is not now");
  assert.equal(latestText([[0, null]], true, String), "no reading");
  assert.equal(reached("The CPU", pts, (v) => `${v}°C`, { from: 0, to: 9 * MIN }), "The CPU reached 71°C in the last 9 min");
  assert.equal(reached("The CPU", pts, String, { from: 0, to: 40_000 }), "The CPU reached 71 in the last 40 s");
  assert.deepEqual([lastText(0), lastText(179_000)], ["1 s", "179 s"]);
  assert.equal(clockSec(new Date(2026, 11, 29, 21, 50, 5).getTime()), "21:50:05");
});

test("fans that turn alike are one line that says so: drawn apart, one hides the other", () => {
  const fan = (key, ...series) => ({ key, label: key, series });
  assert.deepEqual(fansAsDrawn([fan("a", 1000, null, 2000), fan("b", 1010, null, 2000)]), [{ key: "fans", label: "both fans", series: [1005, null, 2000] }]);
  const apart = [fan("a", 1000, 2000), fan("b", 1010, 2500)], half = [fan("a", 1000, 2000), fan("b", 1000, null)], one = [fan("a", 1000)];
  for (const f of [apart, half, one]) assert.equal(fansAsDrawn(f), f);
  assert.equal(fansAsDrawn([fan("a", 0), fan("b", 0), fan("c", 0)])[0].label, "all 3 fans");
});

test("words for values, and the axis over them", () => {
  assert.deepEqual([pctText(0), pctText(0.4), pctText(69.6)], ["0%", "under 1%", "70%"]);
  assert.deepEqual([gbWords(64), gbWords(15.63), gbWords(460.4)], ["64 GB", "15.6 GB", "460 GB"]);
  assert.equal(peakTop([hourly(3, 11), hourly(2)], true), 16);
  assert.equal(peakTop([[]], true), 2);
});
