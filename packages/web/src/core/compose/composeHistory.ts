/**
 * **The compose box's up/down history** — the pure half of `useCompose.ts`'s
 * `pushHistory` and `stepHistory`. The hook keeps the state (`cmdHistory`,
 * `histIdx`, the `histStash` ref) and the persistence; this file is the
 * arithmetic over them, so a step can be checked without React.
 *
 * Recently-sent compose text, newest-last. `idx` = position while browsing
 * (-1 = live draft, not browsing); `stash` holds the draft that browsing
 * interrupted so Down past the newest entry restores it — the one copy of the
 * words the person was writing when they pressed Up.
 */

/** The history after sending `text`: trimmed, an empty send records nothing
 *  (`null`), a repeat moves to newest rather than appearing twice, capped at `max`. */
export function historyWith(prev: readonly string[], text: string, max: number): string[] | null {
  const t = text.trim();
  if (!t) return null;
  return [...prev.filter((x) => x !== t), t].slice(-max);
}

/** What one Up/Down step does to the box. `stash` is set only when browsing
 *  STARTS (the draft being left); `null` from `historyStep` = nothing happens. */
export interface HistoryStep {
  idx: number;
  text: string;
  stash?: string;
}

/**
 * Step to an older (dir<0) / newer (dir>0) sent command.
 *
 * `compose` is the box as it is now (read only when browsing starts, to stash
 * it); `stash` is what an earlier start stashed (restored when stepping past
 * the newest entry).
 */
export function historyStep(
  s: { history: readonly string[]; idx: number; compose: string; stash: string }, dir: -1 | 1,
): HistoryStep | null {
  const { history, idx: at } = s;
  if (history.length === 0) return null;
  if (at === -1) {
    if (dir > 0) return null; // already on the live draft — nothing newer
    const idx = history.length - 1;
    return { idx, text: history[idx] ?? "", stash: s.compose }; // remember the draft we're leaving
  }
  const idx = at + dir;
  if (idx < 0) return { idx: 0, text: history[0] ?? "" }; // clamp at oldest
  if (idx >= history.length) return { idx: -1, text: s.stash }; // back to draft
  return { idx, text: history[idx] ?? "" };
}
