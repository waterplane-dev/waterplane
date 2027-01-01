/** One turn's size, said once: what it carried in, and with the answer. Both from the same totals, so the tile and the fold cannot differ. */
import { cacheHitPct, cacheReading, fmtCount, perTurn, type TokenTotals } from "@waterplane/shared";

/** "each carried 222k": the context sent in with a turn, which is what makes it dear. The answer is not in it. */
export function carriedNote(t: TokenTotals): string | undefined {
  const ctx = cacheReading(t, "corpus")?.perTurnCtx;
  return ctx == null ? undefined : `each carried ${fmtCount(ctx)}`;
}
/** "97% of everything sent in came from the cache. A turn carried 222k of context." */
export function cacheLine(t: TokenTotals): string | null {
  const hit = cacheHitPct(t), ctx = cacheReading(t, "corpus")?.perTurnCtx;
  return hit == null ? null : `${Math.round(hit)}% of everything sent in came from the cache.${ctx != null ? ` A turn carried ${fmtCount(ctx)} of context.` : ""}`;
}
/** The two figures of a turn side by side, and what the output is. */
export function turnParts(t: TokenTotals): string | null {
  const all = perTurn(t), ctx = cacheReading(t, "corpus")?.perTurnCtx;
  return all == null || ctx == null ? null
    : `With its answer a turn comes to ${fmtCount(all)} tokens: ${fmtCount(ctx)} sent in and ${fmtCount(t.output / t.turns)} written. Output is what the model wrote.`;
}
