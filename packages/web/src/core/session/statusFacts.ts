/**
 * What the session header's status line reads off a session, pure: the number on the
 * context chip, and whether the reader's own strip already names the shells.
 */
import type { SessionInfo } from "@waterplane/shared";
import { liveReading } from "../../transcript/tvLive";
import type { TranscriptStatus } from "../../transcript/tvTypes";
import { turnBusy } from "./termAreaView";

/** How full the window is now: the CLI's own gauge, else the newest reading of the curve drawn beside the
 *  number. Null when neither was read — the chip then says "context" and no figure. */
export function ctxTokOf(s: Pick<SessionInfo, "contextUsedTok" | "contextSpark">): number | null {
  return s.contextUsedTok ?? s.contextSpark?.pts.at(-1) ?? null;
}

/** The session's facts the reader's strip is worded from (`liveReading`). The reader adds what only the
 *  screen knows: the last output, the tail, the link. */
export function readerFacts(s: SessionInfo): TranscriptStatus {
  return {
    running: s.running,
    // Hooked sessions report the turn exactly; without hooks `turnActive`
    // is the same silence guess `idle` makes, so fall back to it.
    busy: turnBusy(s),
    exact: !!s.hooked,
    waiting: !!s.prompt,
    prompt: s.prompt,
    suggestion: s.suggestion,
    awaitingInput: !!s.awaitingInput,
    asking: s.asking,
    // Work that outlives the main loop's turn: two background agents
    // keep going after Stop, and the reader has no footer to see them
    // in (host `agents.ts`).
    agents: s.agents,
    shells: s.shells,
    shellList: s.shellList,
    blocked: !!s.limit?.blocked,
    turnStartedAt: s.turnStartedAt,
  };
}

/** The reader is up and its strip is the shells' line, a door to the same sheet as the header's chip: the
 *  chip then is the same words a second time. Any other strip (working, waiting on you, agents) leaves it. */
export const shellsInStrip = (s: SessionInfo, readerShown: boolean): boolean =>
  readerShown && liveReading(readerFacts(s), false).live?.kind === "shells";
