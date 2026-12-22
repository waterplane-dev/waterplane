/**
 * Whose auto-compact settings sheet is open — and the one way to open it.
 *
 * Top-level for `sessionBudgetDoor.ts`'s reason: the context sheet (inside `features/context`) opens
 * it and may not import `features/compactSettings`. The subject is the session's directory and model
 * (the model decides which per-model window the CLI uses), held in memory and cleared on close, so the
 * sheet cannot re-open on a session you left.
 */
import { core, createStore } from "./sdk";

export interface CompactSubject { cwd: string; model: string | null; title: string }
export const compactSubject = createStore<CompactSubject | null>(null);

export function openCompactSettings(s: CompactSubject): void {
  const c = core();
  c.say.track("overlay:compactSettings");
  compactSubject.set(s);
  c.nav.open("compactSettings");
}

export function closeCompactSettings(): void {
  compactSubject.set(null);
  core().nav.close("compactSettings");
}
