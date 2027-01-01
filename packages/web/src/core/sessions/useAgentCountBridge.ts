import { useEffect, useRef } from "react";
import type { SessionInfo } from "@waterplane/shared";
import { agentRowOf } from "@waterplane/shared";
import { agentLevel, agentWarnText, countAgents, levelRose, noteAgentCount, type AgentLevel } from "../../agentCount";
import { shownRepo, tabLabel } from "../../sessionTabs";
import { isShellBackend, type BackendList } from "../../backendCaps";
import { showToast } from "../../toast";
import { usePref } from "../prefs";

interface UseAgentCountBridgeCtx {
  sessions: SessionInfo[];
  backends: BackendList;
  sessionRepoName: (s: SessionInfo) => string;
}

/**
 * The parallel-agent count's seam to App (`agentCount.ts`): the sum and the
 * rows behind it, published for the desktop strip and its sheet, and one toast
 * when it rises past a mark.
 */
export function useAgentCountBridge(ctx: UseAgentCountBridgeCtx) {
  const { sessions, backends, sessionRepoName } = ctx;
  const cfg = usePref("agentWarn");
  const level = useRef<AgentLevel>("ok");
  // The empty list the app starts with, before the desktop has sent one: not a count of zero.
  const unsent = useRef(sessions);
  useEffect(() => {
    if (!sessions.length && sessions === unsent.current) return;
    // The rule is shared with the desktop's own record (`agentRowOf`): a main
    // loop mid-turn by the row badge's call, and the subagents under it minus
    // backgrounded MCP calls — so the strip and the recorded line agree.
    const rows = sessions.map((s) => {
      const repo = sessionRepoName(s);
      const r = agentRowOf(s, isShellBackend(backends, s.backend));
      return {
        id: s.id, label: tabLabel(s, repo, shownRepo(repo)), repo,
        working: r.working,
        agents: r.agents.map((a) => ({ what: a.what, model: a.model, startedAt: a.startedAt })),
      };
    });
    const c = countAgents(rows.map((r) => ({ working: r.working, agents: r.agents.length })));
    const next = agentLevel(c.total, cfg);
    noteAgentCount(c, rows, next);
    if (levelRose(level.current, next)) showToast(agentWarnText(c, next, cfg));
    level.current = next;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `sessionRepoName` is a per-render closure over the repos; sessions/backends/cfg drive it
  }, [sessions, backends, cfg]);
}
