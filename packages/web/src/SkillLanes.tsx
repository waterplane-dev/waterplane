/**
 * The context sheet's skills chart: one row per skill, a mark per load, on the
 * same time axis and zoom as the charts above it. Geometry and sentences are
 * pure, in `contextPlot/cplotSkills.ts`; this file only emits SVG and the card
 * around it.
 */
import { useState } from "react";
import type { Plot } from "./contextPlot";
import {
  allSkillLoads, SKILL_MARK_DY, SKILL_METHOD, SKILL_ROW_H, skillAtPoint, skillReadout, skillRepeatText, skillRows, skillSummary,
  type SkillMark,
} from "./contextPlot/cplotSkills";
import { skillsHeadline } from "./contextPlot/cplotSessionWords";
import { ChartCard, ChartFoot, ChartLegend } from "./kit/chart/time/ChartParts";
import { Breaks, stepIn, ThingSvg, Times, useAxis, type ChartCtl } from "./sessionCharts/chartFrame";
import { CTX_SERIES } from "./ContextGraph";

const DOT_R = 4;
const THEIRS = "color-mix(in srgb, var(--fg) 60%, transparent)";

/**
 * Absent on an older host (`skills` undefined and no agent carrying any); a
 * conversation that loaded none gets one sentence instead of an empty chart.
 */
export function SkillSection({ ctl }: { ctl: ChartCtl }) {
  const { doc } = ctl, own = doc.skills, agents = doc.agents ?? [];
  const { w, box, ax } = useAxis(ctl);
  const [picked, setPicked] = useState<SkillMark | null>(null);
  const summary = skillSummary(own, agents);
  if (!summary) return own === undefined ? null : (
    <ChartCard title="No skill was loaded" sub="Not by this conversation, and not by a subagent of it." />
  );
  // Only the x half of a plot is read here; the rows are this chart's own y.
  const every = skillRows({ x: 0, w: ax.w, px: ax.X } as Plot, own, agents);
  const inView = (m: SkillMark) => m.load.t >= ax.from && m.load.t <= ax.to;
  // A zoom hides the rows with nothing in it, and says how many: an empty row reads as a fault.
  const rows = every.filter((r) => r.marks.some(inView)), hidden = every.length - rows.length;
  const loads = allSkillLoads(own, agents), repeat = skillRepeatText(every), h = rows.length * SKILL_ROW_H;
  const same = (m: SkillMark) => !!picked && m.load === picked.load;
  const tapAt = (x: number, y: number) => {
    const hit = skillAtPoint(rows.map((r) => ({ ...r, marks: r.marks.filter(inView) })), 0, x, y);
    setPicked(hit && !same(hit) ? hit : null);
  };
  const marks = rows.flatMap((r) => r.marks.filter(inView));
  const step = (d: 1 | -1) => setPicked(stepIn(marks, marks.findIndex(same), d) ?? null);
  return (
    <ChartCard title={skillsHeadline(every.length, loads.length)} sub="Across: time. A row is a skill, a dot the moment its text entered a window.">
      <div className="tc-plot" ref={box}>
        {w > 0 && rows.length > 0 && (
          <ThingSvg ctl={ctl} ax={ax} w={w} h={h} label={`skills loaded over time: ${summary}`} onTap={tapAt} onStep={step} picked={picked != null} letGo={() => setPicked(null)}>
            {rows.map((r, i) => <line key={r.name} x1={0} x2={w} y1={i * SKILL_ROW_H + SKILL_MARK_DY + 0.5} y2={i * SKILL_ROW_H + SKILL_MARK_DY + 0.5} className="tc-grid" />)}
            <Breaks ax={ax} h={h} />
            {rows.map((r, i) => (
              <g key={r.name}>
                <text className="tc-tick tc-ink" x={0} y={i * SKILL_ROW_H + 9}>{r.name}{r.marks.length > 1 ? ` ×${r.marks.length}` : ""}</text>
                {r.marks.filter(inView).map((m, k) => (
                  <circle key={k} cx={Math.max(DOT_R + 1, Math.min(w - DOT_R - 1, m.x))} cy={i * SKILL_ROW_H + SKILL_MARK_DY} r={DOT_R}
                    fill={m.agent ? "var(--bg)" : CTX_SERIES} stroke={same(m) ? "var(--accent)" : m.agent ? THEIRS : CTX_SERIES} strokeWidth={same(m) ? 2.5 : 1.5} />
                ))}
              </g>
            ))}
            <Times ax={ax} y={h + 16} />
          </ThingSvg>
        )}
        <ChartFoot at={picked && skillReadout(picked, ax.span)} hint={`${ctl.tap} a dot to read that load`} zoomed={false} />
        <ChartLegend entries={[
          ...(loads.some((l) => !l.agent) ? [{ key: "own", label: "this conversation", color: CTX_SERIES, shape: "dot" as const }] : []),
          ...(loads.some((l) => l.agent) ? [{ key: "agent", label: "a subagent", color: THEIRS, shape: "ring" as const }] : []),
        ]} />
      </div>
      {hidden > 0 && <p className="tc-sub sc-facts">{hidden === every.length ? "None was" : `${hidden} of the ${every.length} were not`} loaded in the stretch shown.</p>}
      <p className="tc-sub sc-facts">{summary}.{repeat ? ` ${repeat}` : ""}</p>
      <div className="sc-folds">
        <details className="hint-more"><summary>how the skills are counted</summary><p>{SKILL_METHOD}</p></details>
      </div>
    </ChartCard>
  );
}
