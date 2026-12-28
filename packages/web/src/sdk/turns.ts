/** Kept out of `core/session/turnsRead.ts`: `offlineCache.ts` and `link.ts` have extensionless imports node cannot resolve. */
import { turnsRead, type TurnsRead } from "../core/session/turnsRead.ts";
import { linkSnapshot } from "../link.ts";
import { getTranscriptAt, readTranscript } from "../offlineCache.ts";

/**
 * A session's turns, read once: the desktop's while the link is up (`savedAt: null`), this phone's saved copy and when it
 * was saved when it is not or does not answer, else a sentence for the person. The same read and the same copy the
 * reader's document comes from. Tool inputs and results are left out unless the person set the reader to full details.
 */
export function readTurns(sessionId: string): Promise<TurnsRead> {
  return turnsRead({
    up: linkSnapshot().status === "open",
    live: () => readTranscript(sessionId),
    saved: () => getTranscriptAt(sessionId),
  });
}
