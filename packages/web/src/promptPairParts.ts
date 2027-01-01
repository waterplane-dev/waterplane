/**
 * The two verbatim prompts a session row shows: where it started and where it
 * stands. No model in the loop — the words are the person's own. The decision
 * of WHICH parts show is pure so it is tested without a DOM; `PromptPair.tsx`
 * only draws it.
 */
export interface PromptPairParts {
  first?: string;
  /** The latest prompt. */
  now?: string;
}

export function promptPairParts(o: { firstPrompt?: string; lastPrompt?: string }): PromptPairParts {
  const first = o.firstPrompt?.trim() || undefined;
  const now = o.lastPrompt?.trim() || undefined;
  const out: PromptPairParts = {};
  if (first) out.first = first;
  // Also when only a latest prompt is known (history trimmed).
  if (now && now !== first) out.now = now;
  return out;
}
