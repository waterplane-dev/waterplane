/**
 * How full the context window has been, and what the session has spent, as a
 * launcher row's two miniatures. The full charts are `sessionCharts/`.
 *
 * Geometry, scales and every sentence live in `contextPlot.ts`; this file
 * emits SVG and nothing else. The visual contract:
 *
 *  - **One series.** Tokens carried, over the readings. A fading wash + a thin
 *    line, in the categorical slot-1 blue.
 *  - **The wash is a downward fade, never a flat fill** (`SeriesWash`), so the
 *    LINE stays the thing the eye lands on and a tall curve does not read as a
 *    solid block. One colour at two alphas — the validated token — so there is
 *    nothing new for the palette validator to clear.
 *  - **Spend is a SECOND miniature, never a second line on the first.** Same
 *    blue, because the blue means "this conversation's tokens" on both; told
 *    apart by a curve that cannot fall, under a curve that drops every
 *    compaction.
 *  - **The colours were validated, not chosen by eye**, once per theme. They
 *    live in `styles.css` (`--ctx-series`, `--ctx-compact`, `--ctx-limit`) and
 *    are pinned by `packages/web/src/theme.test.mjs`, which re-measures every
 *    pair under simulated protanopia, deuteranopia and tritanopia.
 *  - **Reference lines are dashed**, so a dash always means a threshold.
 *  - **Text never wears the data colour.** Labels and values are the app's ink
 *    tokens; identity comes from the mark beside them.
 */
import { useId } from "react";
import { Sigma, TriangleAlert } from "lucide-react";
import { contextPct, costChip, costText, usageChip, usageText, type ContextSpark, type SpendWarn } from "@waterplane/shared";
import { fmtTokens, fmtTokensFine, sparkGeom, spendSparkGeom, spendSparkTitle } from "./contextPlot";
import { paintId } from "./kit/chart/time/ChartParts";

/**
 * The validated three, as CSS custom properties rather than literals.
 *
 * They were three hex strings until the app grew a light mode, at which point
 * they were three hex strings validated against a surface half the users would
 * never see: `#3987e5` is 3.7:1 on `--panel` in dark and 1.6:1 on the white one,
 * i.e. a data series drawn in invisible ink. The values now live beside every
 * other colour in `styles.css`, twice, and this file names the meaning.
 *
 * Safe everywhere they are used: all three are SVG paint values (`fill`,
 * `stroke`) and one CSS `background`, all of which resolve `var()`.
 */
export const CTX_SERIES = "var(--ctx-series)";
export const CTX_COMPACT = "var(--ctx-compact)";
export const CTX_LIMIT = "var(--ctx-limit)";

// ── the row miniature ─────────────────────────────────────────────────────

/**
 * The trend half of a stat tile, on a launcher row.
 *
 * It draws NOTHING interactive of its own, and it never will: it lives inside
 * the row's `<button>`, so a control in here would be a button inside a button —
 * invalid markup, and on a phone a tap target overlapping the one that opens the
 * session. The tap belongs to whoever composes the tile: `App.tsx` gives the
 * `.row-spark` wrapper `role="button"` and opens the context sheet for THAT
 * session, which is one element, one target, one thing said about it.
 */
export function ContextSparkline({ spark, width = 76, height = 20, value = false }: {
  spark: ContextSpark;
  width?: number;
  height?: number;
  /**
   * Print the latest reading beside the curve.
   *
   * A curve alone says "rising", never "rising to what", and on a launcher row
   * the number is the whole point: the title that carries it is a hover, i.e.
   * nothing at all on a phone. Off where the caller already writes the reading
   * out in words (the session header does), so the figure is never said twice.
   *
   * Always the absolute token count (`1.8k`, `fmtTokensFine`), never a percentage: a row with no
   * known window has no percentage to give, and two rows whose percentages
   * match can be a factor of five apart in tokens. The percentage, where it
   * exists, is already the `contextPill` badge on the same row.
   */
  value?: boolean;
}) {
  const wash = paintId(useId());
  const g = sparkGeom(spark, width, height);
  if (!g) return null;
  const last = spark.pts[spark.pts.length - 1];
  if (last === undefined) return null;
  const pct = contextPct(last, spark.windowTok);
  const compacts = spark.marks.filter((m) => m.kind === "compact").length;
  const limits = spark.marks.filter((m) => m.kind === "limit").length;
  // What the whole session has used, against what the next turn re-reads. Two
  // different facts about the same conversation, which is why they sit side by
  // side rather than one replacing the other: a fan-out session's window can be
  // small while its bill is millions, and the curve cannot say so.
  // Money where it could be priced, tokens otherwise — the same ladder the
  // spend miniature's chip climbs, so a row with a curve and a row without one
  // never print the same session in two different units.
  const used = costChip(spark.costUsd) ?? usageChip(spark.usageTok);
  // The row is scanned, not studied, so the whole readout is in the title:
  // where it is, what it peaked at, and what the ticks are. It also names the
  // axis, because a curve at half height means nothing until you know whether
  // the top is 200k or a million.
  const title = [
    pct != null
      ? `context: ${Math.round(pct)}% of ${fmtTokens(spark.windowTok!)}, peak ${fmtTokens(spark.peak)}`
      : `context: ${fmtTokens(last)} now, peak ${fmtTokens(spark.peak)} (window unknown — this row's scale is its own)`,
    // Asked of `usageTok` itself, not of `used`: the chip may be money now, and
    // the tokens it replaced belong in the title either way.
    spark.usageTok != null && spark.usageTok > 0
      ? usageText(spark.usageTok, spark.agentTok ?? null) : null,
    spark.costUsd != null
      ? costText(spark.costUsd, spark.agentCostUsd ?? null, spark.unpricedTok ?? null, spark.fastUsd ?? null) : null,
    // The agents' own windows, which the parent's curve never shows — the
    // faint area behind it. Tokens, not a percentage: an agent may run a model
    // whose window is not this axis's.
    g.agentPeak != null ? `agents peaked at ${fmtTokens(g.agentPeak)}` : null,
    spark.autoCompactTok != null ? `compacts at ${fmtTokens(spark.autoCompactTok)}` : null,
    spark.autoCompactSetTok ? `curve tops out at the auto-compact setting, ${fmtTokens(spark.autoCompactSetTok)}` : null,
    compacts ? `${compacts} compaction${compacts > 1 ? "s" : ""}` : null,
    limits ? `${limits} usage limit${limits > 1 ? "s" : ""}` : null,
  ].filter(Boolean).join(" · ");
  const svg = (
    <svg className="ctx-spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`}
      role="img" aria-label={title}><title>{title}</title>
      <defs><SeriesWash id={wash} /></defs>
      {/* The floor the wash sits on. A hairline, in ink at low alpha: without
          it a shallow curve and an empty box look the same at 20 px tall. */}
      <line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5}
        stroke="currentColor" strokeOpacity={0.16} strokeWidth={1} />
      {g.refY != null && (
        <line x1={0} x2={width} y1={g.refY} y2={g.refY} stroke="currentColor" strokeOpacity={0.35}
          strokeWidth={1} strokeDasharray="2 3" />
      )}
      {/* The agents' windows, BEHIND the parent: faint ink, no hue of its own
          (the blue means this conversation's tokens), same axis, clamped at
          its top. Absent from an older host, and then nothing here moves. */}
      {g.agentArea && <path d={g.agentArea} fill="currentColor" fillOpacity={0.13} />}
      <path d={g.area} fill={`url(#${wash})`} />
      <path d={g.line} fill="none" stroke={CTX_SERIES} strokeWidth={1.5}
        strokeLinejoin="round" strokeLinecap="round" />
      {/* Event rules stop a pixel short of the floor and carry a round cap, so
          six of them read as marks ON the curve rather than as a fence in front
          of it. The colour and the count are unchanged — see the file header. */}
      {g.ticks.map((t, i) => (
        <line key={i} x1={t.x} x2={t.x} y1={1} y2={height - 1.5} strokeLinecap="round"
          stroke={t.kind === "compact" ? CTX_COMPACT : CTX_LIMIT} strokeWidth={1.25} strokeOpacity={0.7} />
      ))}
      {/* A 2 px surface ring, so the end dot stays legible where it crosses a
          tick or the reference line. */}
      <circle cx={g.endX} cy={g.endY} r={2.6} fill={CTX_SERIES} stroke="var(--panel)" strokeWidth={2} />
    </svg>
  );
  if (!value) return svg;
  return (
    <span className="ctx-spark-pair" title={title}>
      {svg}
      <span className="ctx-spark-val">{fmtTokensFine(last)}</span>
      {/* The total, marked by the one glyph that says "summed" — never a bare
          second number, which beside the context reading is two figures in the
          same units meaning different things. Absent on a host that does not
          measure it, rather than 0 or the window reading repeated.

          Drawn HERE only where there is no spend curve to hang it on: with one,
          the figure belongs beside the curve it is the end of (`SpendSparkline`)
          and printing it twice on one tile is the same number claiming to be two
          readings. An older host sends no `usedPts`, and this row is then exactly
          what it has always been. */}
      {used && !spendSparkGeom(spark, width, height) && (
        <span className="ctx-spark-use"><Sigma size={10} /> {used}</span>
      )}
    </span>
  );
}

/**
 * The gradient every miniature's wash is painted with.
 *
 * A flat 16% fill under a 1.5 px line is the shape a chart library gives you;
 * it also makes a tall curve look like a solid block and a shallow one look
 * like a smear. Fading it out downward keeps the LINE the thing the eye lands
 * on and leaves the area as what it is — a hint of mass under the curve.
 *
 * `stopColor` is the validated series token, never a literal, so the pair of
 * stops is one colour at two alphas in both themes and the palette validator
 * has nothing new to clear.
 */
function SeriesWash({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor={CTX_SERIES} stopOpacity={0.3} />
      <stop offset="100%" stopColor={CTX_SERIES} stopOpacity={0.02} />
    </linearGradient>
  );
}

/**
 * The second miniature on a launcher row: what this session has SPENT.
 *
 * Deliberately the same blue as the context curve — the blue means "this conversation's tokens" on both, and the two are
 * told apart by the thing that actually distinguishes them: one is a sawtooth,
 * the other cannot fall. A fifth hue would have to be re-validated in two
 * themes to say something the shape already says.
 *
 * Null on a host that sends no `usedPts`, and then the launcher row is exactly
 * what it was: one curve, with the total as a `Σ` chip beside it.
 */
export function SpendSparkline({ spark, width = 76, height = 14, warn = null }: {
  spark: ContextSpark;
  width?: number;
  height?: number;
  /** Past the person's orange/red spend mark (`shared/spendwarn.ts`): a
   *  triangle in that colour beside the figure, and the figure in it too. */
  warn?: SpendWarn | null;
}) {
  const wash = paintId(useId());
  const g = spendSparkGeom(spark, width, height);
  if (!g) return null;
  // The figure beside the curve is what somebody means by "what has this
  // session cost me", and it is MONEY: `38M` and `18M` sit next to each other
  // on the launcher saying nothing about which conversation was the expensive
  // one, because that depends on the model each ran and on how much of the
  // traffic was cache reads at a tenth of the rate. `$4.21` is the same fact
  // with the arithmetic done. The tokens are not lost — the title carries
  // them, and the curve is still drawn in them.
  //
  // The fall-through is the ladder this row has always had: the priced total
  // (agents included — the one the dashed line marks), else the token total,
  // else the end of the curve. Each step is absent rather than zero, so a host
  // that cannot price a model shows exactly what it showed before.
  const chip = costChip(spark.costUsd) ?? usageChip(spark.usageTok) ?? fmtTokensFine(g.end);
  const title = warn ? `${warn.text}\n${spendSparkTitle(spark, g)}` : spendSparkTitle(spark, g);
  return (
    <span className="ctx-spark-pair" title={title}>
      <svg className="ctx-spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`}
        role="img" aria-label={title}><title>{title}</title>
        <defs><SeriesWash id={wash} /></defs>
        <line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5}
          stroke="currentColor" strokeOpacity={0.16} strokeWidth={1} />
        {/* The grand total, subagents included — a reference, so dashed, like
            every other threshold in this file. The GAP between it and the end of
            the curve is the agents' share: a quantity nothing here can place in
            time, which is why it is not part of the line. */}
        {g.totalY != null && (
          <line x1={0} x2={width} y1={g.totalY} y2={g.totalY} stroke="currentColor"
            strokeOpacity={0.45} strokeWidth={1} strokeDasharray="3 3" />
        )}
        <path d={g.area} fill={`url(#${wash})`} />
        {/* The subagents' spend stacked on the parent's, in the sheet's grey
            (no fifth hue): on a fan-out session it is most of the box, and
            without it the parent's curve sat on the floor under a total at the
            top — a scale that looked wrong because half of it was missing. */}
        {g.agentBand && <>
          <path d={g.agentBand.area} fill="var(--fg)" fillOpacity={0.16} />
          <path d={g.agentBand.top} fill="none" stroke="var(--fg)" strokeOpacity={0.5} strokeWidth={1}
            strokeLinejoin="round" strokeLinecap="round" />
        </>}
        <path d={g.line} fill="none" stroke={CTX_SERIES} strokeWidth={1.5}
          strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={g.endX} cy={g.endY} r={2.2} fill={CTX_SERIES} stroke="var(--panel)" strokeWidth={1.5} />
      </svg>
      <span className={warn ? `ctx-spark-use spend-warn-${warn.level}` : "ctx-spark-use"}>
        {warn ? <TriangleAlert size={10} aria-label={warn.level === "high" ? "past the red spend mark" : "past the orange spend mark"} /> : <Sigma size={10} />} {chip}
      </span>
    </span>
  );
}
