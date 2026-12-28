/**
 * A masked field whose filler went to another app on this phone (`SecretFillContext.leave`). That app types into the session itself
 * and brings the person back with a place (`route/shellPlace.ts` `filled`). Any app can send such a place, so what it says is
 * believed only here: for the session a filler left from, once, and for a while.
 */
export const AWAY_FOR_MS = 10 * 60_000;
let away: { sessionId: string; at: number } | null = null;

export const leaveForFill = (sessionId: string, now = Date.now()): void => { away = { sessionId, at: now }; };
/** Did a filler leave from this session? Asked once: the answer ends it. */
export function backFromFill(sessionId: string, now = Date.now()): boolean {
  const mine = away?.sessionId === sessionId && now - away.at <= AWAY_FOR_MS;
  if (mine) away = null;
  return mine;
}

/** The other app knows whether it was a password or a name, and this one does not: so neither is said. */
export const FILLED: Record<"yes" | "unsure", string> = {
  yes: "What you picked was typed into this terminal.",
  unsure: "What you picked may have been typed. Look at the terminal before you type it again.",
};
