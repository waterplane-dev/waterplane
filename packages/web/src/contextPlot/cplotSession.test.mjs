/**
 * The session view's charts as numbers and sentences (R-cost-034).
 *
 * What would mislead a person: a dollar line that does not end on the printed total, a slide where a
 * compaction dropped, an axis whose top nobody can read, a headline that claims more than was measured.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clipRun, heldRun, limitStretches, MIN_ZOOM_MS, nearestPick, onLine, pauseTags, pickTimes, placeTags,
  sessionAxis, valueAt, windowRuns, windowTop, zoomTo,
} from "./cplotSession.ts";
import { agentRows, agentsFacts, agentsHeadline, agentsSpan, outsideLine, restWords } from "./cplotSessionAgents.ts";
import { dearestAgent } from "./cplotAgentTop.ts";
import { agentSummary } from "./cplotAgents.ts";
import { spendLines } from "./cplotSessionSpend.ts";
import {
  breaksLine, cacheQuestion, cents, earlyLimits, guessLine, headlinePeak, kindMix, limitLine, mixHeadline, mixShare, mixSub, momentLine, skillsHeadline,
  spendFactsLine, spendHeadline, spreadNote, windowHeadline, windowMarks, windowSplit, windowSub, zoomLine,
} from "./cplotSessionWords.ts";

const MIN = 60_000, T0 = new Date(2026, 11, 29, 15, 0).getTime();
const at = (m) => T0 + m * MIN;
const sample = (m, tok, cum, over = {}) => ({ t: at(m), tok, model: 0, cum, used: cum.reduce((a, b) => a + b, 0), kinds: [2, 100, tok - 1_002, 1_000], ...over });
const totals = (input, output, cacheRead, cacheWrite) => ({ input, output, cacheRead, cacheWrite, cacheWrite1h: 0, turns: 3 });
const money = (input, output, cacheRead, cacheWrite) => ({ input, output, cacheRead, cacheWrite, total: input + output + cacheRead + cacheWrite });
const agent = (id, from, to, over = {}) => ({ id, name: id, at: at(from), endAt: at(to), tok: 1_000_000, model: 0, ...over });

/** Three requests: the first writes the cache, the later ones mostly read it. */
const DOC = {
  samples: [sample(0, 100_000, [10, 100, 0, 100_000]), sample(30, 300_000, [20, 500, 900_000, 300_000]), sample(60, 350_000, [30, 1_000, 2_000_000, 350_000])],
  events: [], models: ["claude-opus-5-6"], windowTok: 1_000_000, truncated: false,
  usageTok: 2_351_030, split: totals(30, 1_000, 2_000_000, 350_000), cost: money(0.01, 0.99, 4, 5),
};
const WITH_AGENTS = {
  ...DOC, usageTok: 3_351_030, agentTok: 1_000_000, agentSplit: totals(0, 0, 1_000_000, 0), agentCost: money(0, 0, 2, 0),
  agents: [agent("a", 10, 20)], agentCum: [[at(12), 400_000], [at(20), 1_000_000]],
};

test("R-cost-034: the dollar line rises with what each kind costs and ends on the priced total", () => {
  const l = spendLines(DOC);
  assert.equal(l.unit, "usd");
  assert.equal(l.main.at(-1)[1].toFixed(6), "10.000000");
  // 100k cache writes at $5 per 350k: dear at once, although it is 4% of the tokens.
  assert.ok(l.main[0][1] > 1.4 && l.main[0][1] < 1.6, String(l.main[0][1]));
  assert.ok(l.main.every(([, v], i) => !i || v >= l.main[i - 1][1]));
  assert.equal(l.all, null);
});

test("R-cost-034: the subagents' dollars stand on the conversation's, at the times they were spent", () => {
  const l = spendLines(WITH_AGENTS);
  assert.equal(l.mainEnd, 10);
  assert.equal(l.allEnd, 12);
  assert.equal(l.all.at(-1)[1].toFixed(6), "12.000000");
  assert.equal((valueAt(l.all, at(12)) - valueAt(l.main, at(12))).toFixed(6), "0.800000");
});

test("no price: the line is tokens and says so, never $0", () => {
  const l = spendLines({ ...DOC, cost: undefined });
  assert.equal(l.unit, "tok");
  assert.equal(spendHeadline(l, false, 60 * MIN), "2.4M tokens so far, half of them since 15:30");
  assert.equal(kindMix({ ...DOC, cost: undefined }).usd, null);
  assert.equal(spendLines({ ...DOC, cost: money(0, 0, 0, 0) }).unit, "tok");
  assert.equal(spendLines({ ...DOC, samples: [{ t: at(0), tok: 5 }] }), null);
});

test("R-cost-034: the headline says the sum and when its second half began; a partial log only a floor", () => {
  const l = spendLines(DOC);
  assert.equal(spendHeadline(l, false, 60 * MIN), "$10.00 so far, 66% of it by 15:30");
  assert.equal(spendHeadline(l, true, 60 * MIN), "At least $10.00 so far");
  // Half of it at the first request says nothing about time.
  assert.equal(spendLines({ ...DOC, cost: undefined, samples: [{ t: at(0), tok: 5, used: 5 }, { t: at(9), tok: 6, used: 6 }] }).half, null);
  assert.equal(spendFactsLine(DOC, l), "2.4M tokens in all.");
  assert.equal(spendFactsLine(WITH_AGENTS, spendLines(WITH_AGENTS)), "3.4M tokens in all, 1M of them in subagents.");
  assert.doesNotMatch(spreadNote(DOC, l), /models ran here/);
  assert.match(spreadNote({ ...DOC, samples: [...DOC.samples.slice(0, 2), { ...DOC.samples[2], model: 1 }] }, l), /^.*2 models ran here/);
});

test("R-cost-034: what it went to names the dearest kind in money and keeps every kind's tokens", () => {
  const m = kindMix(WITH_AGENTS);
  assert.equal(m.usd.cacheRead, 6);
  assert.equal(mixHeadline(m), "Cache reads were the dearest part: 50%");
  // The row's share is the headline's: of the dollars. The tokens' share is the fold's.
  assert.equal(mixShare(m, "cacheRead"), "50%");
  assert.equal(mixShare({ tok: m.tok, usd: null }, "cacheRead"), "90%");
  assert.equal(mixShare({ tok: m.tok, usd: null }, "input"), "<0.1%");
  assert.equal(mixSub(m, true), "What the $12.00 went to, subagents included.");
  assert.match(cacheQuestion(m), /^\d+% of everything sent in came from the cache/);
  assert.equal(mixHeadline(kindMix({ ...DOC, cost: undefined })), "Cache reads were 85% of the tokens");
  assert.equal(cents(0.0038), "<$0.01");
  assert.equal(cents(0), "$0.00");
});

test("the window drops at a compaction and holds between requests", () => {
  const events = [{ kind: "compact", t: at(40), preTok: 372_000, postTok: 70_000 }];
  const { runs, drops } = windowRuns({ ...DOC, events });
  assert.equal(runs.length, 2);
  assert.deepEqual(runs[1][0], [at(40), 70_000]);
  assert.deepEqual([drops[0].pre, drops[0].post], [372_000, 70_000]);
  // Held, then stepped: no point between two readings has a value nobody measured.
  assert.deepEqual(heldRun([[0, 1], [10, 5]], 20), [[0, 1], [10, 1], [10, 5], [20, 5]]);
});

test("the window's axis has fixed steps, every one labelled, and says how far it goes", () => {
  const top = (peak, w = 1_000_000) => { const a = windowTop(w, peak); return [a.pct, a.ticks.map((t) => t.label).filter(Boolean).join(" ")]; };
  assert.equal(top(100_000)[0], 25);
  assert.deepEqual(top(300_000), [50, "25% 50%"]);
  assert.equal(top(700_000)[0], 100);
  assert.ok(windowTop(200_000, 230_000).top >= 230_000);
  assert.equal(windowTop(null, 90_000).pct, null);
  assert.match(windowSub(1_000_000, 50), /share of the 1(\.0)?M window, drawn to 50%/);
  assert.match(windowSub(null, null), /size is not known here/);
});

test("the window's headline: how full, and the last time it was compacted", () => {
  const s = [sample(0, 100_000, [0, 0, 0, 1]), sample(60, 350_000, [0, 0, 0, 2])], drop = (m) => ({ t: at(m), pre: 1, post: 1, event: {} });
  assert.equal(windowHeadline(s, [drop(32)], 1_000_000, 60 * MIN), "Context is 35% full. It was compacted once, at 15:32");
  assert.match(windowHeadline(s, [drop(1), drop(32)], 1_000_000, 60 * MIN), /compacted twice, last at 15:32$/);
  assert.equal(windowHeadline(s, [], 1_000_000, 60 * MIN), "Context is 35% full, and was never compacted");
  assert.match(windowHeadline([...s, sample(70, 90_000, [0, 0, 0, 3])], [], 1_000_000, 70 * MIN), /It peaked at 35%, at 16:00$/);
  assert.match(windowSplit(s[1], 60 * MIN, true), /^The last request sent 350k: 349k read from the cache, 1k written to it, 2 new\.$/);
  assert.equal(windowSplit({ t: 0, tok: 1 }, 1, true), null);
});

test("one stretch per limit, however many tries were refused", () => {
  const e = (m, resetAt) => ({ kind: "limit", t: at(m), resetAt });
  const l = limitStretches([e(1, at(90)), e(2, at(90)), e(200, at(300)), { kind: "compact", t: at(5) }]);
  assert.deepEqual(l.map((x) => [x.from, x.to]), [[at(1), at(90)], [at(200), at(300)]]);
});

test("a zoom works across an axis break, and a tap lands on a measured moment", () => {
  const far = { ...DOC, samples: [...DOC.samples, sample(3_000, 360_000, [40, 1_100, 2_300_000, 351_000])] };
  const ax = sessionAxis(400, far, null);
  assert.equal(ax.breaks.length, 1);
  const z = zoomTo(ax, 0, ax.breaks[0].x);
  assert.ok(z.from === at(0) && z.to >= at(60) && z.to < at(3_000), JSON.stringify(z));
  const near = sessionAxis(400, far, { from: at(0), to: at(60) });
  assert.equal(near.breaks.length, 0);
  assert.ok(Math.abs(near.X(at(30)) - 200) < 1);
  assert.equal(zoomTo(near, 100, 101), null, `under ${MIN_ZOOM_MS} ms there is nothing to see`);
  assert.equal(nearestPick(pickTimes(far, near), at(34)), at(30));
});

test("a run cut to a stretch is carried to its edges at the value that stood", () => {
  const run = [[0, 1], [10, 5], [20, 9]];
  assert.deepEqual(clipRun(run, 5, 15), [[5, 1], [10, 5], [15, 5]]);
  assert.deepEqual(clipRun(run, 5, 15, true), [[5, 3], [10, 5], [15, 7]]);
  assert.deepEqual(clipRun(run, 30, 40), []);
});

test("labels never lie on each other; one that fits nowhere is left out", () => {
  const tags = placeTags([{ x: 100, y: 50, text: "372k → 70k" }, { x: 102, y: 50, text: "370k → 60k" }, { x: 104, y: 50, text: "360k → 50k" }], [], 200);
  assert.ok(tags.length >= 1 && tags.length < 4);
  assert.equal(new Set(tags.map((t) => `${t.x} ${t.y}`)).size, tags.length);
  assert.ok(placeTags([{ x: 2, y: 50, text: "372k → 70k" }], [], 200)[0].anchor === "start");
});

test("the dearest subagent is by dollars where all have a price, else by tokens", () => {
  const a = agent("cheap", 0, 9, { tok: 9_000_000, costUsd: 1 }), b = agent("dear", 0, 5, { tok: 1_000_000, costUsd: 3 });
  assert.equal(dearestAgent([a, b]).id, "dear");
  assert.equal(dearestAgent([a, { ...b, costUsd: undefined }]).id, "cheap");
  assert.equal(agentsFacts([a, { ...b, peakTok: 366_000 }]), "Half of them took 5 min or less. The largest window one of them held was 366k.");
});

test("the subagents' headline counts who ran, who overlapped and who still runs", () => {
  assert.equal(agentsHeadline([agent("a", 0, 3)]), "1 subagent ran for 3 min");
  assert.equal(agentsHeadline([agent("a", 0, 3), agent("b", 4, 6)]), "2 subagents ran one after another");
  assert.equal(agentsHeadline([agent("a", 0, 3), agent("b", 1, 6)]), "2 subagents ran at the same time");
  assert.equal(agentsHeadline([agent("a", 0, 5), agent("b", 1, 6), agent("c", 8, 9, { running: true })]), "3 subagents ran, up to 2 at the same time, 1 still running");
  const whole = { from: at(0), to: at(600) };
  assert.ok(agentsSpan([agent("a", 100, 130)], whole).from > whole.from);
  assert.equal(agentsSpan([agent("a", 10, 590)], whole), null, "they fill the axis already");
  assert.equal(skillsHeadline(1, 1), "1 skill loaded, once");
  assert.equal(skillsHeadline(7, 18), "7 skills loaded, 18 times in all");
});

/** Twenty requests on the dear model, then forty equal ones on the cheap one, five minutes apart: a true price for each. */
function mixed(names = ["claude-opus-4-8", "claude-haiku-4-5"]) {
  const rates = [[5, 25, 0.5, 6.25], [1, 5, 0.1, 1.25]], each = [1_000, 2_000, 200_000, 5_000];
  let cum = [0, 0, 0, 0];
  const cost = [0, 0, 0, 0], real = [], samples = [];
  for (let i = 0; i < 60; i++) {
    const m = i < 20 ? 0 : 1;
    cum = cum.map((v, k) => v + each[k]);
    each.forEach((n, k) => { cost[k] += (n / 1e6) * rates[m][k]; });
    real.push(cost.reduce((a, b) => a + b));
    samples.push({ t: at(i * 5), tok: 206_000, used: cum.reduce((a, b) => a + b), cum, kinds: each, model: m });
  }
  return { doc: { samples, events: [], models: names, windowTok: 1_000_000, truncated: false, cost: money(...cost) }, real };
}

test("R-cost-034: with several models each stretch costs what its own model costs, and the half is the real one", () => {
  const { doc, real } = mixed(), l = spendLines(doc);
  l.main.forEach(([, v], i) => assert.ok(Math.abs(v - real[i]) < 1e-9, `request ${i}: ${v}, really ${real[i]}`));
  assert.equal(l.half.t, doc.samples[real.findIndex((v) => v >= real.at(-1) / 2)].t);
  assert.equal(l.off, 0);
  assert.match(spreadNote(doc, l), /2 models ran here, and each stretch is drawn at the price of the model that ran it/);
});

test("R-cost-034: a price this page does not know takes the time of the half away, and says so", () => {
  const { doc } = mixed(["claude-opus-4-8", "claude-new-9"]), l = spendLines(doc);
  assert.equal(l.half, null);
  assert.equal(l.main.at(-1)[1].toFixed(6), doc.cost.total.toFixed(6));
  assert.doesNotMatch(spendHeadline(l, false, 300 * MIN), /half/);
  assert.match(guessLine(doc, l), /^Dashed is an estimate, and only its end is exact: this app has no price for .*new-9\.$/);
  assert.equal(l.guess.own, true);
});

test("R-cost-034: fast requests, billed double and not marked, leave the half open by as much as they may shift it", () => {
  const { doc } = mixed(), l = spendLines({ ...doc, usageTok: 12_480_000, fastTok: 2_000_000, fastUsd: doc.cost.total * 0.6 });
  assert.equal(l.half, null);
  assert.match(guessLine(doc, l), /^Dashed is an estimate, at most \$\d+\.\d\d too high or too low; the end is exact\.$/);
  assert.match(spreadNote(doc, l), /which requests ran in fast mode is not known/);
});

test("R-cost-034: no half is told off this conversation's line when the subagents' times are missing", () => {
  const l = spendLines({ ...DOC, agentCost: money(0, 0, 9, 0), agentTok: 90_000 });
  assert.equal(l.all, null);
  assert.equal(spendHeadline(l, false, 60 * MIN), "$19.00 so far");
});

test("R-cost-034: subagents on several models: the line keeps to what each had cost, and the half is told only when close", () => {
  // A dear one, then a cheap one with the same tokens. By tokens alone the first would have cost $5 of the $10.
  const two = { ...DOC, agentTok: 2_000_000, agentCost: money(0, 0, 10, 0), agentCum: [[at(12), 500_000], [at(20), 1_000_000], [at(50), 2_000_000]],
    agents: [agent("dear", 10, 20, { costUsd: 9 }), agent("cheap", 40, 50, { costUsd: 1, model: 1 })] };
  const l = spendLines(two), theirs = (t) => valueAt(l.all, t) - valueAt(l.main, t);
  assert.equal(theirs(at(20)).toFixed(6), "9.000000");
  assert.equal(l.all.at(-1)[1].toFixed(6), "20.000000");
  assert.equal(l.half?.t ?? null, null, "somewhere between 15:10 and 15:20 is a sixth of the hour");
  assert.match(guessLine(two, l), /at most \$\d/);
  assert.deepEqual([l.guess.own, l.guess.from < at(20), l.guess.to], [false, true, at(50)], "dashed until the last one that is 5% of it had ended");
  const short = { ...two, agents: [agent("dear", 19, 20, { costUsd: 9 }), two.agents[1]], agentCum: [[at(20), 1_000_000], [at(50), 2_000_000]] };
  assert.equal(spendLines(short).half?.t, at(20));
});

test("R-cost-034: one step past the half is named by how much it took", () => {
  const s = [1, 2, 3, 97, 100].map((v, i) => ({ t: at(i * 60), tok: 1, used: v }));
  assert.equal(spendHeadline(spendLines({ samples: s, events: [] }), false, 240 * MIN), "100 tokens so far, 97% of them by 18:00");
});

test("an unpriced conversation with priced subagents is not a $0 line, and a missing count is not a fall to $0", () => {
  assert.equal(spendLines({ ...WITH_AGENTS, cost: money(0, 0, 0, 0) }).mainPriced, false);
  const l = spendLines({ ...DOC, samples: DOC.samples.map((s, i) => (i === 1 ? { ...s, cum: undefined } : s)) });
  assert.equal(l.main[1][1], l.main[0][1]);
});

test("right after a compaction the window is what it was cut to, in the headline and at the line's end", () => {
  const s = [sample(0, 50_000, [0, 0, 0, 1]), sample(60, 190_000, [0, 0, 0, 2])];
  const run = (postTok) => windowRuns({ samples: s, events: [{ kind: "compact", t: at(61), preTok: 190_000, postTok }], agents: [] });
  const r = run(20_000);
  assert.equal(windowHeadline(s, r.drops, 200_000, 61 * MIN), "Context is 10% full. It was compacted once, at 16:01");
  assert.deepEqual(r.runs.at(-1).at(-1), [at(61), 20_000]);
  assert.equal(windowHeadline(s, run(undefined).drops, 200_000, 61 * MIN), "Context was 95% full before it was compacted, at 16:01. No request has measured it since");
});

test("of a log read in part, only that part is spoken for", () => {
  const s = [sample(0, 100_000, [0, 0, 0, 1])], drop = { t: at(-1), pre: 1, post: 1, event: {} };
  assert.equal(windowHeadline(s, [], 200_000, 60 * MIN, true), "Context is 50% full, with no compaction in the part that was read");
  assert.match(windowHeadline(s, [drop], 200_000, 60 * MIN, true), /compacted at least once, at 14:59$/);
  assert.match(windowHeadline([sample(-5, 190_000, [0, 0, 0, 1]), ...s], [], 200_000, 60 * MIN, true), /peaked at 95%, at 14:55, in the part that was read$/);
  assert.equal(headlinePeak(s, []), null);
});

test("a reset still ahead is a wait, never a time with no activity", () => {
  const samples = [0, 10, 20].map((m) => sample(m, 1_000, [0, 0, 0, m + 1])), limit = { kind: "limit", t: at(21), resetAt: at(240) };
  const say = (doc) => breaksLine(sessionAxis(355, doc, null));
  assert.equal(say({ samples, events: [limit] }), "The wait of 3.6 h for the usage limit to reset at 19:00 is shortened to a thin upright line.");
  // Work went on after it: then it was a silence like any other.
  assert.match(say({ samples: [...samples, sample(250, 1_000, [0, 0, 0, 30])], events: [limit] }), /^A pause of 3\.8 h is shortened to a thin upright line\.$/);
  // Idle first, refused later: both, each by its own name.
  assert.match(say({ samples, events: [{ ...limit, t: at(120) }] }), /^A pause of 1\.7 h, and the wait of 2 h for the usage limit to reset at 19:00 are shortened to a thin upright line/);
});

test("a screen reader hears the same dearest subagent as the outline shows", () => {
  const a = [agent("a", 0, 1, { tok: 9_000_000, costUsd: 1, model: 1 }), agent("b", 0, 1, { tok: 1_000_000, costUsd: 5 })];
  assert.match(agentSummary(a, ["claude-opus-4-5", "claude-haiku-4-5"]), /dearest 1M on opus-4-5/);
});

test("R-cost-034: no half to name: the headline says what of it the subagents took", () => {
  const l = { ...spendLines(WITH_AGENTS), half: null };
  assert.equal(spendHeadline(l, false, 60 * MIN, 1), "$12.00 so far, $2.00 of it in 1 subagent");
});

test("R-cost-034: a token spent or still to come costs at least a cache read, so the line cannot be off by the whole of it", () => {
  // Opus reads at $0.50 a million: 10M tokens are $5 of the $8 however they fall, and half of them had been used by 15:30.
  const doc = { ...DOC, models: ["claude-opus-4-8"], agentTok: 10_000_000, agentCost: money(0, 0, 8, 0), agents: [agent("a", 1, 59, { tok: 10_000_000, costUsd: 8 })], agentCum: [[at(1), 1], [at(30), 5_000_000], [at(59), 10_000_000]] };
  const l = spendLines(doc), theirs = valueAt(l.all, at(30)) - valueAt(l.main, at(30));
  assert.equal(theirs.toFixed(3), "4.000");
  assert.ok(l.off < 4.1, `off by at most ${l.off}: without the tokens it was the whole $8`);
  assert.ok(spendLines({ ...doc, models: ["claude-new-9"], samples: DOC.samples }).off > 7, "no price known, no floor");
});

test("the axis starts at the first request, and a limit before it is a sentence", () => {
  const doc = { ...DOC, events: [{ kind: "limit", t: at(-61), resetAt: at(-5) }] }, ax = sessionAxis(400, doc, null);
  assert.equal(ax.from, at(0));
  assert.equal(earlyLimits(limitStretches(doc.events), ax.whole.from), "Before the first request the usage limit stood in the way from 13:59 to 14:55.");
  assert.equal(earlyLimits(limitStretches([{ kind: "limit", t: at(5), resetAt: at(9) }]), ax.whole.from), null);
  // A subagent or a skill can be the first thing on record.
  assert.equal(sessionAxis(400, { ...doc, skills: [{ t: at(-2), name: "ux", chars: 1 }] }, null).from, at(-2));
});

test("a pause is a thin divider; its length stands under it unless another's is in the way", () => {
  const far = { ...DOC, samples: [...DOC.samples, sample(3_000, 360_000, [40, 1_100, 2_300_000, 351_000])] }, ax = sessionAxis(400, far, null);
  assert.ok(ax.breaks[0].w <= 8);
  assert.deepEqual(pauseTags(ax.breaks, 400).map((t) => t.text), ["2 days"]);
  const b = (x, h) => ({ x, w: 7, from: 0, to: h * 60 * MIN });
  assert.deepEqual(pauseTags([b(100, 2), b(110, 5), b(300, 3)], 400).map((t) => t.text), ["5 h", "3 h"]);
  assert.match(breaksLine({ breaks: [b(1, 2), b(9, 5)].map((x) => ({ ...x })), last: 99 * 60 * MIN, span: 1 }), /^2 pauses, the longest 5 h, are shortened to thin upright lines\.$/);
});

test("a zoom names its day when it crosses midnight or is not today", () => {
  const now = at(120), span = (a, b) => zoomLine({ from: at(a), to: at(b) }, now);
  assert.equal(span(0, 60), "Showing 15:00 to 16:00");
  assert.match(span(480, 600), /^Showing \S+ \S+( \d{4})? 23:00 to \S+ \S+( \d{4})? 01:00$/);
  assert.match(zoomLine({ from: at(0), to: at(60) }, at(3_000)), /^Showing \S+ \S+( \d{4})? 15:00 to/);
  assert.ok(sessionAxis(400, DOC, { from: at(0), to: at(60) }, at(3_000)).span >= 36 * 60 * MIN);
});

test("one limit line in the axis' own unit; its tokens and the highest reading are the fold's", () => {
  const d = { windowTok: 1_000_000, autoCompactTok: 368_000, autoCompactSet: { tokens: 400_000, source: "user" } };
  assert.deepEqual(limitLine(d), { v: 400_000, text: "set to compact at 40%" });
  assert.deepEqual(limitLine({ ...d, autoCompactSet: { tokens: null, source: "unset" } }), { v: 368_000, text: "last compacted at 37%" });
  assert.equal(limitLine({ windowTok: null }), null);
  assert.equal(windowMarks(d, 369_000), "A compaction last fired by itself at 37% (368k): a measurement, not a setting. The highest reading was 37% (369k).");
});

test("a picked moment is read whole, in one time", () => {
  const s = sample(30, 300_000, [0, 0, 0, 1]);
  assert.equal(momentLine(at(35), s, s, 1_000_000, 60 * MIN), "15:35 · 30% · 300k: 299k read from the cache, 1k written to it, 2 new");
  assert.equal(momentLine(at(35), { ...s, tok: 60_000 }, s, 1_000_000, 60 * MIN, "Compacted"), "15:35 · 6% · 60k. Compacted");
});

test("the six dearest have a row each, the others share one; a stretch hides what did not run in it", () => {
  const all = Array.from({ length: 14 }, (_, i) => agent(`a${i}`, i * 10, i * 10 + 5, { costUsd: i + 1 })), whole = { from: at(0), to: at(200) };
  const r = agentRows(all, whole);
  assert.deepEqual(r.named.map((a) => a.id), ["a13", "a12", "a11", "a10", "a9", "a8"]);
  assert.equal(restWords(r.rest), "8 more · $36.00");
  assert.equal(restWords([...r.rest, agent("x", 0, 1, { tok: 500_000 })]), "9 more · 8.5M tokens");
  assert.equal(outsideLine(r), null);
  assert.equal(agentRows(all.slice(0, 7), whole).rest.length, 0, "one more is no shorter than its name");
  const z = agentRows(all, { from: at(0), to: at(16) });
  assert.deepEqual([z.named.length, outsideLine(z)], [2, "12 of the 14 ran outside the stretch shown."]);
  assert.equal(outsideLine(agentRows(all, { from: at(500), to: at(600) })), "None of the 14 ran in the stretch shown.");
});

test("a label never lies on the line", () => {
  const line = [{ x: 0, y: 40 }, { x: 100, y: 40 }, { x: 100, y: 80 }, { x: 200, y: 80 }];
  assert.ok(onLine({ x: 40, y: 34, w: 20, h: 13 }, line), "between two points as much as at one");
  assert.ok(!onLine({ x: 120, y: 34, w: 20, h: 13 }, line));
  assert.deepEqual(placeTags([{ x: 100, y: 40, text: "372k → 70k" }], [], 200, () => true), []);
});
