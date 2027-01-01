/** One colour per model on the page, and what is too many or too small to colour is named in words. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "../../../../../scripts/lib-tsload.mjs";

const alias = { "@waterplane/kit": "web/src/kit/index.ts", "@waterplane/sdk": "web/src/sdk/index.ts" };
registerHooks({
  resolve: (spec, ctx, next) => next(alias[spec] ? new URL(`../../../../${alias[spec]}`, import.meta.url).href : spec, ctx),
});
// The sdk listens for settings on the page it is on; there is none here.
globalThis.window ??= new EventTarget();
const { Bars } = await import("./Bars.tsx");
const { agentSeries } = await import("./MixChart.tsx");
const { SourcePicker } = await import("../SourcePicker.tsx");
const { LocalRunnerView } = await import("../LocalRunnerView.tsx");
const { MODEL_SLOT, modelBands } = await import("@waterplane/kit");
const { zeroCost, zeroTotals } = await import("@waterplane/shared");

const IDS = ["claude-fable-5-2", "claude-opus-5-6", "claude-opus-5-5", "claude-opus-5-0", "claude-sonnet-5-6", "claude-sonnet-5-0", "claude-haiku-5-5"];
const bands = modelBands(IDS.map((k) => ({ key: k, label: k })));
const slotOf = (id) => bands.bands.find((b) => b.alias === id).slot;
const slice = (model, input) => ({ model, totals: { ...zeroTotals(), input }, cost: zeroCost() });
const row = (key, input, byModel) => ({ key, label: key, ...zeroTotals(), input, cost: zeroCost(), byModel });
const html = (C, p) => renderToStaticMarkup(createElement(C, p));

test("R-usage-025: each model's own bar has the colour the model has everywhere on the page", () => {
  const out = html(Bars, { rows: [row("claude-opus-5-6", 90), row("claude-haiku-5-5", 40)], hues: bands });
  for (const id of ["claude-opus-5-6", "claude-haiku-5-5"]) assert.ok(out.includes(`background:${MODEL_SLOT[slotOf(id)]}`), id);
});

test("R-usage-025: a bar too short to split has one colour, says so, and lists its models in a fold", () => {
  const long = [slice("claude-opus-5-6", 900), slice("claude-haiku-5-5", 100)], short = [slice("claude-opus-5-6", 60), slice("claude-sonnet-5-6", 40)];
  const out = html(Bars, { rows: [row("big", 1000, long), row("tiny", 100, short)], bands });
  assert.equal(out.match(/ts-barseg/g).length, 2, "only the long bar is split");
  assert.match(out, /The shortest bar has one colour/);
  assert.match(out, /<b>tiny<\/b> opus-5-6 60 · sonnet-5-6 40/);
  assert.doesNotMatch(html(Bars, { rows: [row("big", 1000, long)], bands }), /shortest/);
});

test("R-usage-025: subagents by model are the four biggest and one grey part whose members have names", () => {
  const day = { t: 0, day: "d", totals: zeroTotals(), src: { agents: IDS.map((model, i) => ({ model, count: i + 1 })) } };
  const { series, others } = agentSeries(bands, [day]);
  assert.equal(series.length, 5);
  assert.equal(series.at(-1).name, "3 others");
  assert.deepEqual(others.map((o) => [o.name, o.v]), [["opus-5-5", 3], ["opus-5-6", 2], ["fable-5-2", 1]]);
  assert.equal(series.reduce((n, k) => n + k.at(day), 0), 28, "nobody is lost");
  for (const s of series.slice(0, 4)) assert.equal(s.slot, slotOf(`claude-${s.name}`));
  const five = { ...day, src: { agents: day.src.agents.slice(2) } };
  assert.equal(agentSeries(bands, [five]).series.at(-1).name, "opus-5-5", "one alone is named, never \"1 others\"");
});

test("only one source is lit: on Local runner, Claude Code is not", () => {
  const p = { shown: [], chips: [], ledgerTabs: [], showRunner: true, overview: false, extra: null, readingChip: null, view: "claude", setExtraId() {}, setSource() {} };
  const lit = (o) => [...html(SourcePicker, { ...p, ...o }).matchAll(/<button[^>]*class="[^"]*active[^"]*"[^>]*>([^<]*)/g)].map((m) => m[1]);
  assert.deepEqual(lit({ runner: true }), ["Local runner"]);
  assert.deepEqual(lit({ runner: false }), ["Claude Code"]);
});

test("R-local-models-008: with the minute charts on the page each record has its heading, and only one says who is fastest", () => {
  const compute = { requests: 20, promptTok: 100, promptMs: 1000, cachedTok: 0, genTok: 600, genMs: 60_000 };
  const day = new Date(); const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  const doc = { available: true, runner: "ollama", since: Date.now(), loaded: [], reachable: true, intervalMs: 1, log: { readable: true }, days: [{ day: key, models: [{ model: "a", compute }] }], unattributedWhy: "" };
  const res = { data: doc, state: "fresh", inflight: false, error: null, reload() {} };
  const phone = html(LocalRunnerView, { res }), both = html(LocalRunnerView, { res, minutes: createElement("p", null, "MINUTES") });
  assert.match(phone, /a writes: 10 tokens a second/);
  assert.doesNotMatch(phone, /Minute by minute/);
  assert.match(both, /Minute by minute.*MINUTES.*Day by day, from the runner’s log/s);
  assert.doesNotMatch(both, /a writes/);
  assert.match(both, /<summary>how fast each model wrote/);
});
