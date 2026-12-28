/** What a page of one extension must not do round its sheet: reload itself, and speak while the sheet asks for silence. */
import { dismissToast, holdToastsWhile, releaseToasts } from "../toast.ts";
import { setReloadGuard } from "../ws.ts";

export interface Quiet { get(): boolean; subscribe(fn: () => void): () => void }

/**
 * The packed page is never reloaded to mend its socket. `ws.ts` does that for a page the desktop serves; this one is on the phone, so a reload brings nothing
 * a new connection does not, and it would throw away what is held in memory alone (a pairing, a typed value, a key not saved yet). The socket is dialled
 * again every second either way.
 */
export function neverReload(): void { setReloadGuard(() => true); }

/** Toasts wait while `quiet` holds, also the one already up, and are said in order after it. */
export function hush(quiet: Quiet): () => void {
  holdToastsWhile(() => quiet.get());
  const off = quiet.subscribe(() => { if (quiet.get()) dismissToast(); else releaseToasts(); });
  return () => { off(); holdToastsWhile(() => false); releaseToasts(); };
}
