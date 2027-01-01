/** What a line says about who holds an item, and who posted it. */
import type { Intent } from "@waterplane/shared";
import { blockOf, isAgentPosted, netRetryStalls, sessionWaits } from "@waterplane/shared";
import type { WaitingGroup, WaitingInput } from "./types.ts";

/** R-sessions-034, R-connection-024: what the session this waits behind is stuck on, if on anything. */
export function holderStuck(i: Intent, sessions: WaitingInput["sessions"]): "answer" | "signin" | "net" | null {
  const s = i.state === "blocked" && i.blockReason === "serial" ? sessions?.find((x) => x.id === i.blockSessionId && x.running) : undefined;
  if (!s) return null;
  if (sessionWaits(s)) return "answer";
  if (blockOf(s)?.kind === "auth") return "signin";
  return netRetryStalls(s.netRetry) ? "net" : null;
}

/** R-automation-035/036: what still waits says an agent posted it, whatever else its line says, and once. */
export const BY_AGENT = ", by an agent";
export const agentMarked = (line: string, i: Intent, group: WaitingGroup): string =>
  (group === "tap" || group === "self") && isAgentPosted(i) && !line.includes("by an agent") ? `${line}${BY_AGENT}` : line;
