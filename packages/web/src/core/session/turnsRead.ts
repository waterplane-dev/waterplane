/**
 * A session's turns for something that is not the reader (`readTurns` in the SDK): asked of the desktop while the link is
 * up, else this phone's saved copy with its age, else a sentence. Pure over its two reads, so the choice is tested without
 * a phone; the reads themselves are the reader's own (`offlineCache.ts`).
 */
import { isOffline, type TranscriptDoc, type TranscriptTurn } from "@waterplane/shared";

/** `savedAt`: null = as the desktop has it now; else when this phone saved the copy. */
export type TurnsRead = { turns: TranscriptTurn[]; savedAt: number | null } | { why: string };

export interface TurnsSource {
  /** Is the link to the desktop up? Down, the desktop is not asked: the answer would be a wait of its whole timeout. */
  up: boolean;
  /** The document now, and the phone's copy brought up to it; rejects when the desktop does not answer. */
  live(): Promise<TranscriptDoc>;
  saved(): Promise<{ value: TranscriptDoc; savedAt: number } | null>;
}

export async function turnsRead(s: TurnsSource): Promise<TurnsRead> {
  let failed: unknown = null;
  if (s.up) {
    try { return { turns: (await s.live()).turns, savedAt: null }; } catch (e) { failed = e; }
  }
  const copy = await s.saved().catch(() => null);
  if (copy) return { turns: copy.value.turns, savedAt: copy.savedAt };
  return { why: noTurnsWhy(failed) };
}

/** Why there is nothing: `e` is what the desktop's read failed with, null when it was not asked. */
export function noTurnsWhy(e: unknown): string {
  if (e && /^Error: 404 /.test(String(e))) return "Nothing is recorded for this session yet.";
  if (e && !isOffline(e)) return "The desktop could not read this session's conversation, and this phone has no saved copy of it.";
  return "The desktop can't be reached, and this phone has no saved copy of this session.";
}
