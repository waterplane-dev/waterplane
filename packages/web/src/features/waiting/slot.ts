/**
 * What the Send sheet shows when it is open on something that waits (`itemSlot.ts`): the reason on top, the fold More
 * and the footer's verbs, from the same facts the item's own page has. The sheet imports no feature, so they are
 * handed over at boot.
 */
import { setItemSlot, type ItemRef, type ItemVerb } from "../../itemSlot";
import type { WaitingVerb } from "../../waiting";
import { doVerb } from "./actions";
import { findItem } from "./data";
import { footCant, footOf, moreWords } from "./facts";
import { OPENS_OVER, SheetMore, SheetTop, factWorld, verbIcon } from "./More";

/** One of the page's verbs for the sheet's footer, done to the item as it is at the tap. `false` keeps the sheet. */
const footVerb = (v: WaitingVerb, key: string): ItemVerb => ({
  id: v.id, label: v.label, icon: verbIcon(v), tone: v.tone === "primary" ? "main" : v.tone, ...(v.confirm ? { confirm: v.confirm } : {}), ...(OPENS_OVER.has(v.id) ? { over: true } : {}),
  run: () => { const it = findItem(key); return !!it && doVerb(it, v); },
});

export function bootItemSlot(): () => void {
  setItemSlot({
    Top: SheetTop,
    More: SheetMore,
    moreWords: (ref: ItemRef) => { const it = findItem(ref.id); return it && moreWords(it, factWorld("sheet")); },
    foot: (ref: ItemRef) => {
      const it = findItem(ref.id), cant = it && footCant(it, "sheet");
      if (!it) return [];
      return [...(cant ? [{ ...footVerb(cant, it.key), blocked: cant.blocked }] : []), ...footOf(it, "sheet").map((v) => footVerb(v, it.key))];
    },
  });
  return () => setItemSlot(null);
}
