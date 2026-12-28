import { forwardRef, useEffect, useRef, useState } from "react";
import { Bot, ChevronLeft, ChevronRight } from "lucide-react";
import {
  AGENT_SPANS, agentCountText, agentLevel, agentSeries, agentWindow, olderExists, orderAgentRows, spanMs, stepAgentWindow, useAgents,
  type AgentSpanKey,
} from "./agentCount";
import { usePref } from "./core/prefs";
import { SysGraph } from "./SysGraph";
import { roomyCeiling } from "./graphGeom";
import { clock, dur, when } from "./format";
import { datePattern, dayTimeText } from "@waterplane/shared";
import { Explain } from "./Explain";
import { AGENT_KEEP_DAYS } from "@waterplane/shared";
import { api } from "./api";
import { Button, FilterChip } from "./kit";
import { useRemoteResource } from "./useRemoteResource";
import { shownRepo } from "./sessionTabs";
import { SetNote } from "./SettingsKit";

/** Both ends of the time line in one clock: the time alone when the window is today's, else date and time. */
function stampFor(from: number, to: number): (ts: number) => string {
  const today = new Date().toDateString();
  return new Date(from).toDateString() === today && new Date(to).toDateString() === today ? clock : (ts) => dayTimeText(ts, datePattern());
}

/**
 * *This desktop*'s agents section (`agentCount.ts`): the parallel-agent count
 * over time against the person's two marks, and the sessions it is made of —
 * busiest first, each row a door into that session. The strip's number is a
 * count, and a count is a filter: these rows are exactly what it added up.
 */
export const AgentsSection = forwardRef<HTMLElement, { onOpenSession?: (id: string) => void }>(
  function AgentsSection({ onOpenSession }, ref) {
    const count = useAgents((s) => s.count);
    const samples = useAgents((s) => s.samples);
    const all = useAgents((s) => s.rows);
    const cfg = usePref("agentWarn");
    const rows = orderAgentRows(all);
    // The desktop's own record (`GET /api/host/agentcount`): any window back to
    // what it keeps; `end` null is the live edge, re-read while it is shown.
    const [span, setSpan] = useState<AgentSpanKey>("1h");
    const [end, setEnd] = useState<number | null>(null);
    const ms = spanMs(span);
    const rec = useRemoteResource(`agentcount:${span}:${end ?? "now"}`, (signal) => {
      const w = agentWindow(end, ms, Date.now());
      return api.hostAgentCount(w.from, w.to, signal);
    }, { cache: end === null ? { shape: 1 } : false });
    const reload = useRef(rec.reload);
    reload.current = rec.reload;
    useEffect(() => {
      if (end !== null) return;
      const t = setInterval(() => reload.current({ quiet: true }), 15_000);
      return () => clearInterval(t);
    }, [end]);
    const h = rec.data?.ok ? rec.data : null;
    // An older desktop keeps no record: the phone's own hour, as before.
    const total = h ? h.total : agentSeries(samples);
    const subs = h ? h.subagents : agentSeries(samples, (s) => s.subagents);
    const waits = h ? h.waiting : agentSeries(samples, (s) => s.waiting);
    const marks = [cfg.warn, cfg.alarm].filter((m) => m > 0);
    // The marks are on the axis whenever they are near the data, so a line
    // under them reads as under them — never fitted so tight a 3 looks like 30.
    const peak = total.reduce<number>((m, v) => (v != null && v > m ? v : m), 0);
    const hi = roomyCeiling([...total, ...waits, ...marks.filter((m) => m <= peak * 2 + 5)], 10, 5);
    const span$ = h ? { from: h.from, to: h.to } : samples.length > 1 ? { from: samples[0]?.at, to: samples[samples.length - 1]?.at } : {};
    const level = count ? agentLevel(count.total, cfg) : "ok";
    const recorded = h ? total.some((v) => v != null) : total.length > 1;
    const stepMin = h ? Math.round(h.stepMs / 60_000) : 0;
    const go = (dir: -1 | 1) => setEnd((e) => stepAgentWindow(e, ms, dir, Date.now()));
    return (
      <section className="set-group" ref={ref}>
        <h3 className="set-title">Agents running at once</h3>
        {count ? (
          <span className={`lrt-verdict lrt-agents-verdict lrt-agents-${level}`}>
            {agentCountText(count)}
            {level === "alarm" ? ` — more than your limit of ${cfg.alarm}.` : level === "warn" ? ` — more than your warning of ${cfg.warn}.` : "."}
          </span>
        ) : (
          <SetNote as="span">No session list from the desktop yet.</SetNote>
        )}
        {h && (
          <>
            <div className="fchips wrap lrt-agents-spans" role="group" aria-label="how much time the graph shows">
              {AGENT_SPANS.map((s) => (
                <FilterChip key={s.key} on={span === s.key} clears={false} busy={span === s.key && rec.inflight}
                  onClick={() => { setSpan(s.key); setEnd(null); }}>{s.label}</FilterChip>
              ))}
            </div>
            <div className="lrt-agents-nav">
              {olderExists(h.from, h.oldest) ? (
                <Button onClick={() => go(-1)}><ChevronLeft size={14} aria-hidden="true" /> Older</Button>
              ) : (
                <SetNote as="span">{h.oldest != null ? `Record starts ${when(h.oldest)}.` : "Nothing recorded yet."}</SetNote>
              )}
              {end !== null && (
                <span className="lrt-agents-nav-new">
                  <Button onClick={() => go(1)}>Newer <ChevronRight size={14} aria-hidden="true" /></Button>
                  <Button onClick={() => setEnd(null)}>Now</Button>
                </span>
              )}
            </div>
          </>
        )}
        {recorded ? (
          <>
            <SysGraph lines={[
              { key: "agents", label: "all agents", tone: "app", series: total },
              { key: "subagents", label: "of them subagents", tone: "wired", series: subs },
              { key: "waiting", label: "sessions waiting on their subagents (not in the total)", tone: "compressed", series: waits },
            ]} lo={0} hi={hi} fmt={(v) => String(Math.round(v))} stamp={h ? stampFor(h.from, h.to) : undefined} {...span$} />
            <SetNote as="span">
              {h
                ? `${stepMin >= 1 ? `Each point is the highest count in its ${stepMin} min. ` : ""}A break is a stretch the desktop was not running.`
                : "This desktop keeps no record of it (it needs an update): this is what this device saw while open, in memory only."}
              {" "}
              <Explain of="the agents graph">
                <p>
                  {h
                    ? `The desktop records the count on every change and every 5 minutes while it runs, and keeps ${AGENT_KEEP_DAYS} days. A break is never bridged.`
                    : "One reading every 10 seconds while this app is open; a reload starts it again. A break is a stretch this device was not watching, never bridged."}
                </p>
                <p>A waiting session has ended its own turn and runs no model; it is not in the total, its subagents are.</p>
                {marks.length > 0 && <p>Your marks: amber above {cfg.warn || "—"}, red above {cfg.alarm || "—"} (Settings › Look and feel).</p>}
              </Explain>
            </SetNote>
          </>
        ) : h ? (
          <SetNote as="span">Nothing recorded in this window — the desktop was not running, or its record starts after this window.</SetNote>
        ) : (
          <SetNote as="span">The graph starts with the next reading — every 10 seconds while this app is open.</SetNote>
        )}
        {rows.length > 0 && (
          <div className="lrt-rows">
            {rows.map((r) => (
              <button key={r.id} className="lrt-row lrt-agent-row" onClick={() => onOpenSession?.(r.id)}
                title={`open ${r.label}`}>
                <span className="lrt-name"><Bot size={12} aria-hidden="true" /> {r.label}</span>
                <ChevronRight size={14} aria-hidden="true" className="lrt-agent-go" />
                {/* A sentence, so a line of its own: beside the title it left the title one letter wide. */}
                <span className="lrt-vram lrt-agent-doing">
                  {r.agents.length > 0 ? `${r.agents.length} subagent${r.agents.length === 1 ? "" : "s"}` : ""}
                  {r.agents.length > 0 && r.working ? " + " : ""}
                  {r.working ? "its own turn" : r.agents.length > 0 ? " — its own turn ended, waiting on them" : ""}
                </span>
                <span className="lrt-vram">{shownRepo(r.repo)}</span>
                {r.agents.map((a, i) => (
                  <span className="lrt-vram" key={i}>
                    · {a.what}{a.model ? ` (${a.model})` : ""} — running {dur(a.startedAt)}
                  </span>
                ))}
              </button>
            ))}
          </div>
        )}
      </section>
    );
  },
);
