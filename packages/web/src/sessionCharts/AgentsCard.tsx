/** The subagents as bars on the session's own time axis: the dearest with a named row each, the others in one row that opens. */
import { useId, useState } from "react";
import type { AgentRun } from "@waterplane/shared";
import { AgentTopList } from "../AgentTopList";
import { MODEL_SLOT, SLOT } from "../kit/chart/TokenComposition";
import { ChartCard, ChartLegend, paintId } from "../kit/chart/time/ChartParts";
import { REST_SLOT } from "../modelHue";
import { agentLanes, agentReadout, agentUndatedText, modelLabel, modelSlots, type AgentLane, type Plot } from "../contextPlot";
import { agentPrice, agentRows, agentsFacts, agentsHeadline, agentsSpan, cutName, outsideLine, restWords } from "../contextPlot/cplotSessionAgents";
import { Breaks, stepIn, ThingSvg, Times, useAxis, type ChartCtl } from "./chartFrame";

const ROW = 42, BAR_Y = 19, BAR = 16;
/** No bar is narrower: a subagent of seconds is still a mark with a colour. */
const MIN_BAR = 6;
/** The shared row: its words, then its bars in as many thin lanes as ran at once. */
const LANE = 7, MAX_REST = 70;

export function AgentsCard({ ctl }: { ctl: ChartCtl }) {
  const { doc } = ctl, agents = doc.agents ?? [], models = doc.models;
  const { w, box, ax } = useAxis(ctl), fade = paintId(useId());
  const [open, setOpen] = useState(false);
  const undated = agentUndatedText(agents, doc.agentTok);
  if (!agents.length) return undated ? <p className="tc-sub sc-alone">{undated}</p> : null;

  // By id: the roster is read again while agents run, and a pick reads the agent's current figures.
  const picked = agents.find((a) => a.id === ctl.agent) ?? null;
  const pickOne = (a: AgentRun | null) => ctl.setAgent(a && a.id !== ctl.agent ? a.id : null);
  const slots = modelSlots(models, doc.samples.some((s) => s.model == null) || agents.some((a) => a.model == null));
  const hue = (slot: number) => SLOT[slot] ?? MODEL_SLOT[slot] ?? MODEL_SLOT[REST_SLOT]!;
  const rows = agentRows(agents, ax), { named, rest } = rows;
  // `agentLanes` packs on a plot; only its x half is read.
  const plot = { x: 0, w: ax.w, px: ax.X } as Plot;
  const barOf = (a: AgentRun) => agentLanes(plot, [a], slots, MIN_BAR).bars[0]!;
  const packed = agentLanes(plot, rest, slots, MIN_BAR), lane = Math.min(LANE, MAX_REST / Math.max(1, packed.lanes));
  // Open, its words are a row of their own: a finger has to hit them and not the first bar.
  const head = open ? 36 : 20, restY = named.length * ROW, restH = !rest.length ? 0 : head + (open ? rest.length * ROW : packed.lanes * lane + 6);
  const h = restY + restH;
  const lines = [...named.map((a, i) => ({ a, y: i * ROW })), ...(open ? rest.map((a, i) => ({ a, y: restY + head + i * ROW })) : [])];
  const tapAt = (_x: number, y: number) => pickOne(lines.find((l) => y >= l.y && y < l.y + ROW)?.a ?? null);
  const step = (d: 1 | -1) => ctl.setAgent(stepIn(lines, lines.findIndex((l) => l.a.id === ctl.agent), d)?.a.id ?? null);
  const theirs = ctl.zoom ? null : agentsSpan(agents, ax.whole);
  const used = new Set(agents.map((a) => slots?.slotOf(a.model) ?? 0));
  const names = slots ? [...slots.named.map((m) => ({ slot: m.slot, name: modelLabel(m.id) })), ...(slots.rest ? [slots.rest] : [])].filter((e) => used.has(e.slot)) : [];
  const facts = agentsFacts(agents), outside = outsideLine(rows);

  const bar = (b: AgentLane, y: number, bh: number) => {
    const on = ctl.agent === b.run.id, color = hue(b.slot), fw = Math.min(24, b.w), id = `${fade}${agents.indexOf(b.run)}`;
    return (
      <g key={b.run.id}>
        {b.open && (
          <defs>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={b.x + b.w - fw} x2={b.x + b.w} y1={0} y2={0}>
              <stop offset="0" stopColor={color} /><stop offset="1" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
        )}
        <rect x={b.x} y={y} width={b.w} height={bh} rx={Math.min(5, bh / 2, b.w / 2)} fill={b.open ? `url(#${id})` : color} fillOpacity={picked && !on ? 0.5 : 1}
          stroke={on ? "var(--accent)" : "none"} strokeWidth={2.5}>
          <title>{`${b.run.what ?? b.run.type ?? "subagent"} · ${agentPrice(b.run)}${b.run.running ? " · still running" : ""}`}</title>
        </rect>
      </g>
    );
  };
  return (
    <ChartCard title={agentsHeadline(agents)}
      sub={`Across: time. Each bar is one subagent, as long as it ran${agents.length > 1 ? ", the dearest first" : ""}. ${ctl.tap === "tap" ? "Tap" : "Click"} one to read it and to draw its own window above.`}
      actions={theirs && <button type="button" className="tc-whole" onClick={() => { ctl.setPick(null); ctl.setZoom(theirs); }}>{agents.length > 1 ? "zoom to them" : "zoom to it"}</button>}>
      <div className="tc-plot" ref={box}>
        {w > 0 && h > 0 && (
          <div style={{ position: "relative" }}>
            <ThingSvg ctl={ctl} ax={ax} w={w} h={h} label={`subagents over time: ${[agentsHeadline(agents), facts].filter(Boolean).join(". ")}`} onTap={tapAt} onStep={step} picked={ctl.agent != null} letGo={() => ctl.setAgent(null)}>
              {lines.map(({ a, y }) => {
                const tail = ` · ${agentPrice(a)}`;
                return (
                  <g key={a.id}>
                    <text x={0} y={y + 12} className="tc-name">{cutName(a.what ?? a.type ?? "subagent", w - tail.length * 7.5)}<tspan className="sc-price">{tail}</tspan></text>
                    <rect x={0} y={y + BAR_Y} width={w} height={BAR} rx={5} className="tc-lane sc-lane" />
                    {bar(barOf(a), y + BAR_Y, BAR)}
                  </g>
                );
              })}
              {rest.length > 0 && (
                <text x={0} y={restY + 12} className="tc-name">{restWords(rest)}<tspan x={w} textAnchor="end" style={{ fill: "var(--accent)", fontWeight: "normal" }}>{open ? "put together" : "show each"}</tspan></text>
              )}
              {!open && packed.bars.map((b) => bar(b, restY + head + b.lane * lane, lane - 2))}
              <Breaks ax={ax} h={h} />
              <Times ax={ax} y={h + 16} />
            </ThingSvg>
            {/* The whole shared row is the target, and a keyboard's too. */}
            {rest.length > 0 && <button type="button" aria-expanded={open} aria-label={`${restWords(rest)}: ${open ? "put together" : "show each"}`} onClick={() => setOpen(!open)}
              style={{ position: "absolute", left: 0, top: restY - 8, width: "100%", height: open ? 44 : Math.max(44, restH + 8), padding: 0, border: 0, background: "none", cursor: "pointer" }} />}
          </div>
        )}
        <ChartLegend entries={names.map((n) => ({ key: n.name, label: n.name, color: hue(n.slot) }))} />
      </div>
      {picked && <p className="tc-sub sc-facts" aria-live="polite" style={{ color: "var(--fg)" }}>{agentReadout(picked, models, ax.span)}</p>}
      {outside && <p className="tc-sub sc-facts">{outside}</p>}
      {undated && <p className="tc-sub sc-facts">{undated}</p>}
      <div className="sc-folds">
        <details className="hint-more"><summary>requests, largest window and tokens of each</summary>
          {facts && <p>{facts}</p>}
          <AgentTopList agents={agents} models={models} picked={picked} onPick={pickOne} />
        </details>
      </div>
    </ChartCard>
  );
}
