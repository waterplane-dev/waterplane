/** What the session cost over time, and what the money (or the tokens) went to. */
import { useId, type ReactNode } from "react";
import { DOLLARS_WHY, DOLLARS_WHY_HEAD, fmtCount, fmtUsd, fmtUsdShort, tokenTotal } from "@waterplane/shared";
import { CacheVerdict, KindBar } from "../kit/chart/TokenComposition";
import { ChartCard, ChartFoot, ChartLegend, EndDot, FadeFill, GridLabels, GridLines, paintId, RefMark, type LegendEntry } from "../kit/chart/time/ChartParts";
import { areaPath, linePath, niceTop } from "../kit/chart/time/timeGeom.ts";
import { fmtAxisTime, fmtTokens } from "../kit/chart/chartFmt.ts";
import { spendFacts, spendNote, spendSummary } from "../contextPlot";
import { agentsEnd } from "../contextPlot/cplotHold";
import { clipRun, heldRun, valueAt } from "../contextPlot/cplotSession";
import { spendLines, type SpendLines } from "../contextPlot/cplotSessionSpend";
import { breaksLine, cacheQuestion, cents, guessLine, kindMix, mixHeadline, mixShare, mixSub, spendFactsLine, spendHeadline, spreadNote } from "../contextPlot/cplotSessionWords";
import { TIME_HINT } from "../kit/chart/time/timeWords.ts";
import { Breaks, LiveClip, MomentSvg, Times, TOP, useAxis, type ChartCtl } from "./chartFrame";

const H = 150;
const OWN = "var(--ctx-series)", ALL = "var(--chart-5)";

export function CostCard({ ctl, priceNote }: { ctl: ChartCtl; /** Open, under a dollar figure: the price table it came from. */ priceNote?: ReactNode }) {
  const lines = spendLines(ctl.doc);
  if (!lines) return null;
  const { doc } = ctl, usd = lines.unit === "usd";
  const facts = spendFactsLine(doc, lines), guess = guessLine(doc, lines);
  // The absences: tokens no rate covers, a log read part-way.
  const sum = spendFacts(doc.samples, doc.usageTok, doc.agentTok, usd
    ? { total: lines.allEnd, agents: doc.agentCost?.total ?? null, unpricedTok: doc.unpricedTok ?? null, fastTok: doc.fastTok, fastUsd: doc.fastUsd } : null);
  const missing = sum && spendNote(sum, doc.truncated).lead;
  const span = doc.samples[doc.samples.length - 1]!.t - doc.samples[0]!.t;
  return (
    <ChartCard title={spendHeadline(lines, doc.truncated, span, doc.agents?.length)}
      sub={usd ? "Across: time. Up: dollars at list price, added up; lower is cheaper." : "Across: time. Up: tokens used, added up; lower is cheaper."}>
      <CostChart ctl={ctl} lines={lines} label={sum ? spendSummary(sum, doc.truncated) : "the total over time"} />
      {guess && <p className="tc-sub sc-facts">{guess}</p>}
      {facts && <p className="tc-sub sc-facts">{facts}</p>}
      {missing && <p className="tc-sub sc-facts">{missing}</p>}
      {usd && priceNote && <p className="tc-sub sc-facts">{priceNote}</p>}
      <div className="sc-folds">
        <details className="hint-more">
          <summary>{usd ? DOLLARS_WHY_HEAD : "how the line is counted"}</summary>
          {usd && <p>{DOLLARS_WHY}</p>}
          <p>{spreadNote(doc, lines)}</p>
        </details>
      </div>
    </ChartCard>
  );
}

function CostChart({ ctl, lines, label }: { ctl: ChartCtl; lines: SpendLines; label: string }) {
  const { w, box, ax } = useAxis(ctl), id = paintId(useId());
  const { doc, pick } = ctl, usd = lines.unit === "usd", n = doc.agents?.length ?? 0;
  const top = niceTop(lines.allEnd), Y = (v: number) => TOP + (1 - Math.min(v, top) / top) * (H - TOP);
  const axis = usd ? fmtUsdShort : fmtTokens, exact = usd ? fmtUsd : fmtTokens;
  const ticks = [{ v: 0, label: "" }, { v: top / 2, label: axis(top / 2) }, { v: top, label: axis(top) }];
  const until = agentsEnd(doc.agents);
  const draw = [...(lines.all ? [{ key: "all", steps: lines.all, color: ALL }] : []), ...(lines.mainPriced || !lines.all ? [{ key: "own", steps: lines.main, color: OWN }] : [])]
    .map((s) => ({ ...s, run: clipRun(heldRun(s.steps, until), ax.from, ax.to) }));
  const at = pick != null && pick >= ax.from && pick <= ax.to ? pick : null;
  const has = lines.allEnd > lines.mainEnd;
  // Two ends closer than a dot: one dot, on the total.
  const ends = draw.map((d) => d.run[d.run.length - 1]?.[1] ?? 0), crowded = draw.length > 1 && Math.abs(Y(ends[0]!) - Y(ends[1]!)) < 9;
  const withName = n ? `with ${n === 1 ? "its subagent" : `${n} subagents`}` : "with subagents";
  // Without a pick, what stood at the right edge: the total, or the end of the stretch zoomed to.
  const read = at ?? (ctl.zoom ? ax.to : null);
  const { guess } = lines, unsure = (key: string) => !!guess && (key === "all" || guess.own);
  const value = (key: string, steps: SpendLines["main"], end: number) => read == null ? exact(end)
    : `${unsure(key) && read > guess!.from && read < guess!.to ? "about " : ""}${exact(valueAt(steps, read) ?? 0)}`;
  const pauses = breaksLine(ax);
  const legend: LegendEntry[] = [
    { key: "own", label: "this conversation", color: OWN, value: lines.mainPriced ? value("own", lines.main, lines.mainEnd) : "no price" },
    ...(has && lines.all ? [{ key: "all", label: withName, color: ALL, value: value("all", lines.all, lines.allEnd) }] : []),
  ];
  return (
    <div className="tc-plot" ref={box}>
      {w > 0 && (
        <MomentSvg ctl={ctl} ax={ax} w={w} h={H} label={label}>
          <defs>
            <LiveClip id={`${id}c`} ax={ax} h={H} />
            {guess && <><LiveClip id={`${id}s`} ax={ax} h={H} not={guess} /><LiveClip id={`${id}g`} ax={ax} h={H} only={guess} /></>}
            {draw.map((d) => <FadeFill key={d.key} id={id + d.key} color={d.color} from={d.key === "own" ? 0.36 : 0.24} />)}
          </defs>
          <GridLines ticks={ticks} Y={Y} x1={w} />
          {draw.map((d) => d.run.length > 1 && (
            <g key={d.key}>
              {/* The fill runs on under a pause, the line does not: nobody measured anything there. */}
              <path d={areaPath(d.run, ax.X, Y)} fill={`url(#${id}${d.key})`} />
              <g clipPath={`url(#${id}${unsure(d.key) ? "s" : "c"})`}><path d={linePath(d.run, ax.X, Y)} stroke={d.color} className="tc-line" /></g>
              {unsure(d.key) && <g clipPath={`url(#${id}g)`}><path d={linePath(d.run, ax.X, Y)} stroke={d.color} className="tc-line" strokeDasharray="6 6" /></g>}
            </g>
          ))}
          <Breaks ax={ax} h={H} top={TOP} />
          {/* An older desktop sends the subagents' total without its times: a level, not a line. */}
          {has && !lines.all && <RefMark y={Y(lines.allEnd)} w={w} label={`${exact(lines.allEnd)} ${withName}`} color={ALL} />}
          <GridLabels ticks={ticks} Y={Y} />
          {at == null && draw.filter((d) => d.key === "all" || !crowded).map((d) => { const e = d.run[d.run.length - 1]; return e && <EndDot key={d.key} x={ax.X(e[0])} y={Y(e[1])} color={d.color} w={w} />; })}
          {at != null && <line x1={ax.X(at)} x2={ax.X(at)} y1={TOP} y2={H} className="tc-cross" />}
          {at != null && draw.map((d) => { const v = valueAt(d.steps, at); return v != null && <circle key={d.key} cx={ax.X(at)} cy={Y(v)} r={4.5} fill={d.color} className="tc-ring" />; })}
          <Times ax={ax} y={H + 16} />
        </MomentSvg>
      )}
      <ChartLegend entries={legend} />
      {/* Said once, here: every chart below works the same way. */}
      <ChartFoot at={at == null ? null : `at ${fmtAxisTime(at, ax.span)}`} hint={TIME_HINT} zoomed={false} />
      {pauses && <p className="tc-sub">{pauses}</p>}
    </div>
  );
}

/** The four kinds: a bar in money where there is money, and every kind's tokens and share beside it. */
export function MixCard({ ctl }: { ctl: ChartCtl }) {
  const m = kindMix(ctl.doc);
  if (!m) return null;
  const bag = m.usd ?? m.tok, ask = cacheQuestion(m);
  return (
    <ChartCard title={mixHeadline(m)} sub={mixSub(m, (ctl.doc.agentTok ?? 0) > 0)}>
      <div className="sc-mix">
        <KindBar bag={bag} whole={tokenTotal(bag)} {...(m.usd ? { fmt: cents, exact: fmtUsd, beside: (id) => mixShare(m, id), label: "what the dollars went to" } : {})} />
      </div>
      {m.usd && (
        <div className="sc-folds">
          <details className="hint-more">
            <summary>the same in tokens: {fmtCount(tokenTotal(m.tok))}</summary>
            <div className="sc-mix"><KindBar bag={m.tok} whole={tokenTotal(m.tok)} beside={(id) => mixShare({ tok: m.tok, usd: null }, id)} /></div>
          </details>
        </div>
      )}
      {ask && (
        <div className="sc-folds">
          <details className="hint-more">
            <summary>{ask}</summary>
            <CacheVerdict totals={m.tok} scope="session" />
            <p>These are the same four kinds, counted the same way, as on the screen of all sessions. A turn here is one request: a prompt that ran thirteen tools sent fourteen.</p>
          </details>
        </div>
      )}
    </ChartCard>
  );
}
