/**
 * WHY a conversation was compacted. The log says `auto` or `manual` and no more,
 * yet `auto` is two different things:
 *
 *  - the window was FULL: it fires while the work runs, seconds after the row before it;
 *  - the conversation sat IDLE: the CLI compacts a large one about 54 minutes after its
 *    last request, just before the 1-hour prompt cache expires. That measures a person's
 *    break, not context pressure.
 *
 * Told apart by the silence before the compaction row, measured to the last message or tool
 * result: to the previous reply alone a long tool run reads as a pause, and to any row the CLI's
 * own bookkeeping hides one. Never by the size it held: idle reached 359k where full started at 362k.
 * Anything between the two bands is `unclear`, never the nearer one.
 */
export type CompactCause = "full" | "idle" | "manual" | "unclear";
export type CompactCauses = Record<CompactCause, number>;

export const COMPACT_FULL_MAX_GAP_MS = 15 * 60_000;
export const COMPACT_IDLE_MIN_GAP_MS = 50 * 60_000;
export const COMPACT_IDLE_MAX_GAP_MS = 60 * 60_000;

/** `gapMs`: silence before the compaction row; null when no message stands before it. */
export function compactCause(trigger: unknown, gapMs: number | null): CompactCause {
  if (trigger === "manual") return "manual";
  if (trigger !== "auto" || gapMs === null || !Number.isFinite(gapMs) || gapMs < 0) return "unclear";
  if (gapMs < COMPACT_FULL_MAX_GAP_MS) return "full";
  return gapMs >= COMPACT_IDLE_MIN_GAP_MS && gapMs <= COMPACT_IDLE_MAX_GAP_MS ? "idle" : "unclear";
}

export const zeroCompactCauses = (): CompactCauses => ({ full: 0, idle: 0, manual: 0, unclear: 0 });
