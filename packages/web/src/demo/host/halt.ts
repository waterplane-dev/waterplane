/** The demo's answer to `host.haltPreview`: its own sessions, as a desktop would list them. */
import type { HaltPreview, HaltPreviewSession, SessionInfo } from "@waterplane/shared";

export function demoHaltPreview(sessions: readonly SessionInfo[], now: number): HaltPreview {
  const shells = sessions.filter((s) => s.backend === "shell").map((s) => s.title);
  const rows = sessions.filter((s) => s.backend !== "shell").map((s): HaltPreviewSession => ({
    id: s.id, title: s.title, cwd: s.cwd, ...(s.tabTitle ? { tabTitle: s.tabTitle } : {}),
    ...(s.turnActive ? { state: "working", since: s.turnStartedAt } : { state: "idle", since: s.idleSince }),
    ...(s.agents?.length ? { subagents: s.agents.length } : {}),
    processes: s.turnActive ? 4 : 1,
    programs: s.turnActive ? ["node ×2", "zsh"] : [],
    uncommitted: s.turnActive ? 3 : 0,
  }));
  return { at: now, sessions: rows, shells, sidecars: 0, held: 0 };
}
