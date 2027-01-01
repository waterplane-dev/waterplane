import { forwardRef } from "react";
import { Bot, ChevronRight } from "lucide-react";
import { agentCountText, agentLevel, orderAgentRows, useAgents } from "./agentCount";
import { usePref } from "./core/prefs";
import { dur } from "./format";
import { shownRepo } from "./sessionTabs";
import { SetNote } from "./SettingsKit";

/**
 * *This desktop*'s agents, now (`agentCount.ts`): the count against the person's
 * two marks, and the sessions it is made of, busiest first, each row a door into
 * that session. The strip's number is a count, and a count is a filter: these
 * rows are exactly what it added up. Its chart is `features/tools/DeskHistory.tsx`. `part`: the screen about the agents
 * alone puts that chart between the count and the rows.
 */
export const AgentsSection = forwardRef<HTMLElement, { onOpenSession?: (id: string) => void; part?: "count" | "rows" }>(
  function AgentsSection({ onOpenSession, part }, ref) {
    const count = useAgents((s) => s.count);
    const all = useAgents((s) => s.rows);
    const cfg = usePref("agentWarn");
    const rows = orderAgentRows(all);
    const level = count ? agentLevel(count.total, cfg) : "ok";
    if (part === "rows" && !rows.length) return null;
    return (
      <section className="set-group" ref={ref}>
        <h3 className="set-title">{part === "rows" ? "Who is at work" : "Agents at work now"}</h3>
        {part === "rows" ? null : count ? (
          <span className={`lrt-verdict lrt-agents-verdict lrt-agents-${level}`}>
            {agentCountText(count)}
            {level === "alarm" ? `, more than your limit of ${cfg.alarm}.` : level === "warn" ? `, more than your warning of ${cfg.warn}.` : "."}
          </span>
        ) : (
          <SetNote as="span">No session list from the desktop yet.</SetNote>
        )}
        {part !== "count" && rows.length > 0 && (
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
