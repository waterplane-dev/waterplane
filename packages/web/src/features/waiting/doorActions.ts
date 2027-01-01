/** The screen's one door from elsewhere (`waitingWork.ts` `openWaiting`): one item goes straight to
 * where that item is read, and to its own page while the list is not here yet (a tap in the shade that starts the app). */
import type { WaitingAim } from "../../waitingWork";
import { openItem } from "./actions";
import { findItem } from "./data";
import { open } from "./nav";

export function openScreen(aim: WaitingAim): void {
  const one = aim.item ?? (aim.keys?.length === 1 ? aim.keys[0] : undefined);
  const it = one === undefined ? null : findItem(one);
  if (it) openItem(it);
  else open(one === undefined ? aim : { item: one });
}
