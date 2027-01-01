/** What the days were made of: the token kinds or the models, in tokens or dollars; and the subagents started, by model. */
import { type CostBreakdown, fmtCount, fmtUsd, fmtUsdShort, normalizeModel, TOKEN_KINDS, type TokenDay, tokenTotal, type TokenTotals } from "@waterplane/shared";
import { type MixSeries, MODEL_SLOT, type modelBands, SERIES } from "@waterplane/kit";
import { short } from "../when.ts";
import { StackChart } from "./StackChart.tsx";

/** One day, as every stacked chart here wants it: `totals` for the kinds, `src` for the models and the launches. */
export interface MixDay {
  t: number;
  day: string;
  totals: TokenTotals;
  src: TokenDay;
}

type Bands = ReturnType<typeof modelBands>;
/** The grey of `MODEL_SLOT`, for what no colour stands for. */
const REST = 4;
const colorOf = (slot: number) => MODEL_SLOT[slot] ?? SERIES;

/** One series per named model, and one grey for the rest. `of` reads a day's entries as (model, value). */
function byModel(slots: Bands, of: (r: MixDay) => { model: string; v: number }[]): MixSeries<MixDay>[] {
  const named = new Set(slots.bands.map((b) => b.alias));
  const sum = (r: MixDay, match: (alias: string) => boolean) => of(r).reduce((n, m) => (match(normalizeModel(m.model) ?? m.model) ? n + m.v : n), 0);
  return [
    ...slots.bands.map((b) => ({ slot: b.slot, name: short(b.alias), at: (r: MixDay) => sum(r, (a) => a === b.alias) })),
    ...(slots.restSlot != null ? [{ slot: slots.restSlot, name: slots.restName, at: (r: MixDay) => sum(r, (a) => !named.has(a)) }] : []),
  ];
}

/** The mix chart's bands, bottom first: also what its headline is made from, so the two cannot disagree. */
export function mixSeries(by: "kind" | "model", money: boolean, bands: Bands): MixSeries<MixDay>[] {
  if (by === "model") return byModel(bands, (r) => (r.src.byModel ?? []).map((m) => ({ model: m.model, v: money ? m.cost.total : tokenTotal(m.totals) })));
  return TOKEN_KINDS.map((k) => ({
    slot: k.slot, name: k.name.toLowerCase(),
    at: (r: MixDay) => (money ? r.src.cost[k.id as keyof CostBreakdown] ?? 0 : r.totals[k.id]),
  }));
}
/** How many models get a colour of their own in the chart of subagents. */
const AGENT_MODELS = 4;
const startsOf = (r: MixDay) => (r.src.agents ?? []).map((a) => ({ model: a.model, v: a.count }));
/**
 * The subagents by model: the ones that started most over these days keep their colour, and the rest are one grey part.
 * `others` names its members with their counts. One member alone is named in the legend itself.
 */
export function agentSeries(bands: Bands, rows: readonly MixDay[]): { series: MixSeries<MixDay>[]; others: { name: string; v: number }[] } {
  const by = new Map<string, number>();
  for (const a of rows.flatMap(startsOf)) if (a.v > 0) { const k = normalizeModel(a.model) ?? a.model; by.set(k, (by.get(k) ?? 0) + a.v); }
  const top = [...bands.bands].sort((a, b) => (by.get(b.alias) ?? 0) - (by.get(a.alias) ?? 0)).slice(0, AGENT_MODELS);
  const kept = bands.bands.filter((b) => top.includes(b)), named = new Set(kept.map((b) => b.alias));
  const others = [...by].filter(([k]) => !named.has(k)).map(([k, v]) => ({ name: short(k), v })).sort((a, b) => b.v - a.v);
  return {
    series: byModel({ bands: kept, restSlot: others.length ? REST : null, restName: others.length === 1 ? others[0]!.name : `${others.length} others` }, startsOf), others,
  };
}

interface ChartProps { rows: MixDay[]; width: number; bands: Bands; maxColW?: number; domain?: { from: number; to: number } | null }

export function MixChart({ rows, width, normalize, maxColW, shape = "bars", by, money, bands, domain }: ChartProps & {
  normalize: boolean;
  shape?: "bars" | "area";
  by: "kind" | "model";
  money: boolean;
}) {
  const fmt = money ? fmtUsd : fmtCount;
  return (
    <StackChart rows={rows} series={mixSeries(by, money, bands)} colorOf={colorOf} width={width} fmt={money ? fmtUsdShort : fmtCount} normalize={normalize}
      area={shape === "area"} maxColW={maxColW} domain={domain} total={(v) => `${fmt(v)}${money ? "" : " tokens"}`}
      label={`${normalize ? "share of" : money ? "dollars per day by" : "tokens per day by"} each ${by === "model" ? "model" : "token kind"}, as ${shape === "area" ? "bands" : "columns"}`} />
  );
}

/** Whole agents, so always columns: between two launches there is no number of agents to draw a line through. */
export function AgentDayChart({ rows, width, bands, maxColW, domain }: ChartProps) {
  return (
    <StackChart rows={rows} series={agentSeries(bands, rows).series} colorOf={colorOf} width={width} whole height={132} maxColW={maxColW} domain={domain}
      fmt={(v) => v.toLocaleString("en-US")} total={(v) => `${v.toLocaleString("en-US")} started`} label="subagents started per day, by model" />
  );
}
