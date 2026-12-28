/**
 * What a tapped control says about itself (R-ui-149). A toast is read once and gone, and the eye is on the control; one that looks the same
 * after the tap reads as broken, and is tapped again. Three moments, one hook each:
 *
 *  - `useBusy`: the desktop is still working on it ("removing…"). A second tap while it runs does nothing, since the label says why.
 *  - `useFlash`: it is done and nothing else on this screen shows it ("copied", "checked").
 *  - `useSent`: it went into a session, whose answer comes later or elsewhere ("/compact sent"). It outlives the sheet, so a
 *    closed and reopened sheet does not offer the same send again a moment later.
 *
 * Words waiting on this phone for the link are none of these: read them off the outbox (`useQueueEntries`), which knows when they went.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createStore, useStoreSelect } from "../sdk/store.ts";

/** Long enough to look back at the button after the tap. */
export const FLASH_MS = 2500;
/** How long a send stands on its button when nothing else ends it: longer than a session takes to show the first sign of it. */
export const SENT_MS = 60_000;

/** True for `ms` after each call of the second; a second tap starts the moment again. */
export function useFlash(ms = FLASH_MS): [boolean, () => void] {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (!at) return;
    const t = setTimeout(() => setAt(0), ms);
    return () => clearTimeout(t);
  }, [at, ms]);
  return [at > 0, useCallback(() => setAt(Date.now()), [])];
}

/** `[key, run]`: `key` names what is running now ("" for the one-button form), else null. `run` ignores a tap while something runs, and ends on a
 *  rejection too; it rethrows nothing, so `fn` says its own refusal. */
export function useBusy(): [string | null, (fn: () => Promise<unknown>, key?: string) => Promise<void>] {
  const [busy, setBusy] = useState<string | null>(null);
  const now = useRef(false), here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const run = useCallback(async (fn: () => Promise<unknown>, key = "") => {
    if (now.current) return;
    now.current = true;
    setBusy(key);
    try { await fn(); } catch { /* said by `fn` */ } finally {
      now.current = false;
      if (here.current) setBusy(null);
    }
  }, []);
  return [busy, run];
}

/** key → when it was sent. One map for the app: the keys name the verb and the session. */
const sent = createStore<Readonly<Record<string, number>>>({});

export function markSent(key: string, ms = SENT_MS): void {
  const at = Date.now();
  sent.set((m) => ({ ...m, [key]: at }));
  setTimeout(() => sent.set((m) => {
    if (m[key] !== at) return m; // sent again since: that one has its own clock
    const { [key]: _gone, ...rest } = m;
    return rest;
  }), ms);
}

/** When it was sent, while its moment lasts, else null. */
export const useSent = (key: string): number | null => useStoreSelect(sent, (m) => m[key] ?? null);
