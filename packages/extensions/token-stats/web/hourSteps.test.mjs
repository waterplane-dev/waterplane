/** Hours put together into columns a finger can pick: nothing lost, and a tap lists what the column counts. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { weekCut, zeroCost, zeroTotals } from "@waterplane/shared";
import { groupHours, hoursInside, hourStep, sessionsText, STEP_MIN_PX, stepEnd, stepStart, stepWords, weekSteps } from "./hourSteps.ts";
import { hourWords } from "./weekBands.ts";

const H = 3_600_000, at = (d, h) => new Date(2026, 11, d, h).getTime();

test("R-usage-025: the step is the smallest one a finger can pick", () => {
  assert.equal(hourStep(24, 390), 1);
  assert.equal(hourStep(168, 360), 3);
  assert.equal(hourStep(336, 360), 6);
  for (const [h, w] of [[60, 360], [100, 360], [168, 420], [336, 420], [700, 420]]) assert.ok((w * hourStep(h, w)) / h >= STEP_MIN_PX);
  assert.equal(stepWords(1), null);
  assert.equal(stepWords(6), "Each column is 6 hours.");
});

test("R-usage-025: steps stand on the clock's own marks and hold every hour once", () => {
  assert.equal(stepStart(at(26, 17), 6), at(26, 12));
  assert.equal(stepEnd(at(26, 18), 6), at(27, 0));
  const pts = Array.from({ length: 60 }, (_, i) => ({ t: at(24, 5) + i * H, v: i, day: `h${i}` }));
  const out = groupHours(pts, 6);
  assert.equal(out.reduce((n, p) => n + p.v, 0), pts.reduce((n, p) => n + p.v, 0));
  assert.equal(out.flatMap((p) => p.hours).length, 60);
  assert.ok(out.every((p) => new Date(p.t).getHours() % 6 === 0));
  assert.deepEqual(groupHours(pts, 1).map((p) => p.day), pts.map((p) => p.day));
  assert.equal(hoursInside([{ t: at(26, 12), v: 3 }, { t: at(26, 13), v: 0 }, { t: at(26, 14), v: 8 }], 3, String), "By the hour: 12:00 3 · 14:00 8");
  assert.equal(hoursInside([{ t: at(26, 12), v: 3 }], 1, String), null);
});

const key = (h) => `2026-12-29T${String(h).padStart(2, "0")}`, usd = (total) => ({ ...zeroCost(), total });
const convo = (id, hours) => ({ id, byHour: hours.map((h) => ({ hour: key(h), tok: 1, usd: 1 })) });
const hour = (h, v, restConvos) => ({ hour: key(h), t: at(29, h), totals: { ...zeroTotals(), input: 5 }, cost: usd(v), byRepo: [{ repo: "/a", label: "a", totals: zeroTotals(), cost: usd(v) }], restConvos });
const doc = { convos: [convo("x", [12, 13]), convo("y", [14]), convo("z", [15])], hours: [hour(12, 1, 2), hour(13, 2, 3), hour(14, 3, 0), hour(15, 4, 1)], rest: [], convosTotal: 9 };
const steps = (n) => weekSteps(weekCut(doc), n, (s) => hourWords(s.t, s.end));

test("R-usage-025: a tapped step lists exactly the sessions it counts, one that ran in two of its hours once", () => {
  const w = steps(3), first = w.steps[0];
  assert.deepEqual(w.steps.map((s) => [s.usd, s.convoIds.length]), [[6, 2], [4, 1]]);
  assert.deepEqual(w.convosIn(first.hour).map((c) => c.id), ["x", "y"]);
  assert.equal(w.convosIn(first.hour).length, first.convoIds.length);
  assert.equal(first.byRepo[0].cost.total, 6);
  assert.equal(w.filterText(first.hour), "2 of 9 sessions · Tue 12:00–15:00");
  assert.equal(w.convosIn(null).length, 3);
});

test("R-usage-025: sessions without a name cannot be told apart across hours, so a step counts them as at least", () => {
  const w = steps(3);
  assert.equal(sessionsText(w.steps[0]), "at least 5 sessions");
  assert.equal(w.restText(w.steps[0].hour), "at least 3 more sessions in these hours are not listed");
  assert.equal(sessionsText(w.steps[1]), "2 sessions");
});

test("one hour a column is the week as `weekCut` cut it", () => {
  const w = steps(1), cut = weekCut(doc);
  assert.deepEqual(w.steps.map((s) => s.hour), cut.buckets.map((b) => b.hour));
  for (const b of cut.buckets) {
    assert.equal(w.filterText(b.hour), cut.filterText(b.hour));
    assert.equal(w.restText(b.hour), cut.restText(b.hour));
    assert.deepEqual(w.convosIn(b.hour), cut.convosIn(b.hour));
  }
});
