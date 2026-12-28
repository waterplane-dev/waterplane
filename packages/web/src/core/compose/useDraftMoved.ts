/** "Keep my things first" moved a session's draft away (`keep/keepThings.ts`): only a box that still holds exactly those words lets go. */
import { useEffect } from "react";
import { composeNow, draftMoved } from "./draftStore.ts";

export function useDraftMoved(owner: { readonly current: string | null | undefined }, setCompose: (text: string) => void): void {
  // Subscribed once: `owner` is a ref and `setCompose` the draft store's stable `set`.
  useEffect(() => draftMoved.subscribe(() => {
    const moved = draftMoved.get();
    if (!moved || moved.id !== owner.current || composeNow.current !== moved.text) return;
    setCompose("");
  }), [owner, setCompose]);
}
