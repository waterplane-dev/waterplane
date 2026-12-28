/**
 * Is any microphone of this app recording? One answer for every place that dictates (the compose bar, a sheet, a file
 * remark, an extension's own box) and for both engines, for whoever must be quiet meanwhile: a voice reading aloud would
 * be recorded along with the person.
 *
 * It counts CLAIMS, not buttons: `useVoice.ts` takes one per capture, before it asks the phone for the microphone, and
 * gives it back where that capture is let go. A claim nobody gives back would read as an open microphone until the app
 * is reloaded, so it is given back beside the call that frees the microphone, never in a list of ways to end.
 */
import { createStore } from "../sdk/store.ts";

const claims = createStore(0);

/** A microphone is being asked for. Returns the give-back, which counts once however often it is called. */
export function claimMic(): () => void {
  let held = true;
  claims.set((n) => n + 1);
  return () => {
    if (!held) return;
    held = false;
    claims.set((n) => n - 1);
  };
}

/** True from the moment any microphone is asked for (the permission question included) until the last one is let go. */
export const micOpen = (): boolean => claims.get() > 0;

/** Told on every CHANGE of `micOpen()`, never at once: ask `micOpen()` for now. Returns the unsubscribe. */
export function watchMic(fn: (open: boolean) => void): () => void {
  let last = micOpen();
  return claims.subscribe(() => {
    const open = micOpen();
    if (open === last) return;
    last = open;
    fn(open);
  });
}
