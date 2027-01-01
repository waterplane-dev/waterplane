/** The clock-face chart, and the horizontal bars by name with the model split laid inside them. */
import { useState } from "react";
import {
  fmtCount, fmtExact, fmtShare, fmtUsd, fmtUsdShort, type ModelSlice, normalizeModel, type TokenGroup,
  type TokenStatsDoc, tokenTotal,
} from "@waterplane/shared";
import {
  barRows, ChartCard, ChartFoot, ChartLegend, clockColumns, columnPath, GridLabels, GridLines, MODEL_SLOT, modelBands, niceTop, SERIES, useChartDrag,
} from "@waterplane/kit";
import { clockTitle, upWords } from "../chartWords.ts";
import { short } from "../when.ts";
import { COLUMN_HINT } from "./DayFrame.tsx";

/**
 * The 24-hour clock: when, in a day, this desktop works. A CATEGORICAL axis, not a time axis: hour 23 is beside hour 0
 * of the following day in the chart by hour, and beside hour 22 here. All 24 slots are there, the empty ones too: an hour
 * nobody ever worked is a reading.
 */
export function ClockChart({ slots, width, money, tag, note }: {
  slots: TokenStatsDoc["hourOfDay"];
  width: number;
  money: boolean;
  /** The span the clock is folded from. */
  tag: string;
  /** Why that is not the span above, or absent. */
  note?: string;
}) {
  const h = 130, top = 20, foot = 22;
  const values = slots.map((s) => (money ? s.cost.total : tokenTotal(s)));
  const max = niceTop(Math.max(...values), false);
  const Y = (v: number) => top + (h - top) * (1 - v / max);
  const cols = clockColumns(values, { x: 0, y: top, w: width, h: h - top });
  const [at, setAt] = useState<number | null>(null);
  const hourAt = (x: number) => Math.max(0, Math.min(23, Math.floor((x / width) * 24)));
  const drag = useChartDrag({ width, picked: (x) => at === hourAt(x), onPick: (x) => setAt(x == null ? null : hourAt(x)) });
  const ticks = [0, max / 2, max].map((v) => ({ v, label: money ? fmtUsdShort(v) : fmtCount(v) }));
  const two = (n: number) => String(n).padStart(2, "0");
  const v = at == null ? 0 : values[at] ?? 0;
  return (
    <ChartCard title={clockTitle(values, money) ?? "No hours recorded"} sub={`Across: the hours of a day, ${tag} put on top of each other. Up: ${upWords(money)}.`}>
      {note && <div className="empty ts-caveat">{note}</div>}
      <div className="tc-plot">
        <svg className="tc-svg" width={width} height={h + foot} viewBox={`0 0 ${width} ${h + foot}`} role="img" aria-label={`usage by hour of the day, ${tag}`} {...drag.on}>
          <GridLines ticks={ticks} Y={Y} x1={width} />
          {cols.map((c) => <path key={c.hour} d={columnPath(c.x, Y(c.value), c.w, h - Y(c.value))} fill={SERIES} fillOpacity={at != null && at !== c.hour ? 0.4 : 1} />)}
          <GridLabels ticks={ticks} Y={Y} />
          {[0, 6, 12, 18].map((k) => (
            <text key={k} className="tc-tick" x={k === 0 ? 0 : (cols[k]?.x ?? 0) + (cols[k]?.w ?? 0) / 2} y={h + 16} textAnchor={k === 0 ? "start" : "middle"}>{two(k)}:00</text>
          ))}
        </svg>
        <ChartFoot hint={COLUMN_HINT} zoomed={false}
          at={at == null ? null : `${two(at)}:00 to ${two((at + 1) % 24)}:00 · ${v > 0 ? `${money ? fmtUsd(v) : fmtExact(v)} · ${fmtShare(cols[at]?.share ?? 0)} of it` : "nothing recorded"}`} />
      </div>
    </ChartCard>
  );
}

/** Horizontal bars — long category names, so the layout rotates, not the text. */
export function Bars({ rows, money = false, bands: modelSlots, hues }: {
  rows: TokenGroup[];
  money?: boolean;
  /**
   * Split each bar by the model that ran there — see `modelBands`.
   *
   * The reason this exists on the REPO list and not the model one: a bar says
   * myapp is 42% of the tokens and cannot say why it is a different share of the
   * money, and the answer is never in the total. Opus is 2.5× sonnet per token
   * and 5× haiku, so the gap between a repo's token share and its cost share is
   * a statement about its model mix and about nothing else. Stacked, the bar
   * answers both questions at once and the "why" stops being a thing the reader
   * has to already know.
   *
   * Absent ⇒ the solid fill these bars have always had.
   */
  bands?: ReturnType<typeof modelBands>;
  /** The rows ARE models: each bar in its own model's colour, the one it has everywhere on the page. */
  hues?: ReturnType<typeof modelBands>;
}) {
  // Ranked BY the metric on screen, not always by tokens. The two orders really
  // differ — a repo that ran on Opus costs more per token than one that ran on
  // Sonnet — and a bar list sorted by something other than what it is drawing
  // is a chart that contradicts itself.
  const value = (g: TokenGroup) => (money ? g.cost.total : tokenTotal(g));
  const ordered = [...rows].sort((a, b) => value(b) - value(a));
  const bars = barRows(ordered, value, (g) => g.label);
  if (!bars.length) return <div className="empty">Nothing recorded.</div>;
  // The biggest model's colour alone where the parts would be slits; what they were is in the fold.
  const split = (b: (typeof bars)[number]) => (modelSlots && b.value > 0 ? foldModels(b.item.byModel ?? [], money, modelSlots) : []);
  const slim = bars.map((b) => ({ b, parts: split(b) })).filter(({ b, parts }) => b.frac < SPLIT_MIN && parts.length > 1);
  const fmt = (v: number) => (money ? fmtUsd(v) : fmtCount(v));
  return (<>
    {modelSlots && <ChartLegend entries={modelTotals(rows, money, modelSlots).map((m) => ({ key: m.name, label: m.name, value: money ? fmtUsd(m.v) : fmtCount(m.v), color: MODEL_SLOT[m.slot] ?? SERIES }))} />}
    <div className="ts-bars">
      {bars.map((b) => (
        <div key={b.item.key} className="ts-barrow">
          <div className="ts-barhead">
            <span className="ts-barlabel" title={b.item.key}>{b.label}</span>
            <span className="ts-barval">
              {money ? fmtUsd(b.value) : b.text}
              {/* Counted in tokens, the row still says what it cost — as the
                  totals line above does — so the money is never a toggle away. */}
              {!money && b.item.priced !== false && b.item.cost.total > 0 ? <em>{fmtUsd(b.item.cost.total)}</em> : null}
              {/* A model with no published rate shows the fact rather than a
                  $0 that reads as "free". */}
              {money && b.item.priced === false ? <em>no list price</em> : <em>{fmtShare(b.share)}</em>}
            </span>
          </div>
          <div className="ts-bartrack">
            {/* One fill, or the same fill split by model. The segments are laid
                end to end inside the bar's own width — so the bar still means
                what it meant (its length is the value) and the split is a
                second reading laid over the first, never a change to the
                first. */}
            {modelSlots && b.item.byModel?.length && b.value > 0
              ? <ModelFill group={b.item} frac={b.frac} money={money} bands={modelSlots} />
              : b.value > 0 && <span className="ts-barfill" style={{ width: `${Math.max(1, b.frac * 100)}%`, background: hues ? modelColour(b.item.label, hues) : modelSlots ? "var(--muted)" : undefined }} />}
          </div>
        </div>
      ))}
    </div>
    {slim.length > 0 && <>
      <div className="empty ts-caveat">{slim.length === 1 ? "The shortest bar has" : `The ${slim.length} shortest bars have`} one colour, the biggest model’s: too short to split.</div>
      <details className="hint-more ctx-method">
        <summary>{slim.length === 1 ? "its models" : "their models"}</summary>
        {slim.map(({ b, parts }) => <p key={b.item.key}><b>{b.label}</b> {[...parts].sort((x, y) => y.v - x.v).map((m) => `${m.name} ${fmt(m.v)}`).join(" · ")}</p>)}
      </details>
    </>}
  </>);
}

/** A bar shorter than this share of the longest is not split: at 12% of a phone's width its parts are a few px each. */
export const SPLIT_MIN = 0.12;
/** A model's own colour, or the grey the page gives every model without one. */
const modelColour = (label: string, slots: ReturnType<typeof modelBands>): string => {
  const alias = normalizeModel(label) ?? label;
  return MODEL_SLOT[slots.bands.find((b) => b.alias === alias)?.slot ?? slots.restSlot ?? 4] ?? "var(--muted)";
};

interface ModelPart { slot: number; name: string; v: number }

/** Model slices folded to their ALIAS, so a dated snapshot and the plain id are one part; unnamed ones are the one grey.
 *  In the bands' own order (dearest family first, tints after their hue), grey last. */
function foldModels(slices: readonly ModelSlice[], money: boolean, slots: ReturnType<typeof modelBands>): ModelPart[] {
  const named = new Map(slots.bands.map((b) => [b.alias, b.slot]));
  const rank = (slot: number) => { const i = slots.bands.findIndex((b) => b.slot === slot); return i < 0 ? slots.bands.length : i; };
  const by = new Map<string, ModelPart>();
  for (const m of slices) {
    const alias = normalizeModel(m.model) ?? m.model, slot = named.get(alias), key = slot != null ? alias : "\u0000rest";
    const cur = by.get(key) ?? { slot: slot ?? slots.restSlot ?? MODEL_SLOT.length - 1, name: slot != null ? short(alias) : slots.restName, v: 0 };
    cur.v += money ? m.cost.total : tokenTotal(m.totals);
    by.set(key, cur);
  }
  return [...by.values()].filter((p) => p.v > 0).sort((a, b) => rank(a.slot) - rank(b.slot));
}
/** The legend of a split bar list: which colour is which model, with what it came to over the rows drawn. */
const modelTotals = (rows: readonly TokenGroup[], money: boolean, slots: ReturnType<typeof modelBands>): ModelPart[] =>
  foldModels(rows.flatMap((r) => r.byModel ?? []), money, slots);

/**
 * One bar's fill, split by the model that ran there.
 *
 * Segments are sized against the BAR's own value, not against the largest row,
 * so the bar's length still means what it always meant and the split is laid
 * inside it. Every non-zero model gets at least a hairline — a part-to-whole
 * that silently omits a part is not one, the rule `compose` states — and the
 * exact share is in each segment's own title as well as in the row's tooltip,
 * so nothing is reachable only by hovering.
 */
function ModelFill({ group, frac, money, bands: modelSlots }: {
  group: TokenGroup;
  frac: number;
  money: boolean;
  bands: ReturnType<typeof modelBands>;
}) {
  const segs = foldModels(group.byModel ?? [], money, modelSlots);
  const whole = segs.reduce((n, sg) => n + sg.v, 0);
  if (frac < SPLIT_MIN && segs.length && whole > 0) {
    const top = segs.reduce((m, sg) => (sg.v > m.v ? sg : m));
    return <span className="ts-barfill" style={{ width: `${Math.max(1, frac * 100)}%`, background: MODEL_SLOT[top.slot] ?? SERIES }} />;
  }
  if (!segs.length || whole <= 0) {
    return <span className="ts-barfill" style={{ width: `${Math.max(1, frac * 100)}%`, background: "var(--muted)" }} />;
  }
  return (
    <span className="ts-barfill ts-barfill-split" style={{ width: `${Math.max(1, frac * 100)}%` }}>
      {segs.map((sg) => (
        <span key={sg.name} className="ts-barseg"
          title={`${sg.name}: ${money ? fmtUsd(sg.v) : fmtCount(sg.v)} (${fmtShare(sg.v / whole)})`}
          style={{ width: `${(sg.v / whole) * 100}%`, background: MODEL_SLOT[sg.slot] ?? SERIES }} />
      ))}
    </span>
  );
}
