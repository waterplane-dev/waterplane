/** The fold "More" under Details: what the slot's feature tells about the item (`itemSlot.ts`). No words, no fold. */
import { ChevronDown, ChevronRight } from "lucide-react";
import type { SendSheetModel } from "./useSendSheet";

export function MoreSection({ m }: { m: SendSheetModel }) {
  const { item, parts, leave, open, setOpen, touched } = m;
  const words = item && parts ? parts.moreWords(item) : null;
  if (!item || !parts || words === null) return null;
  const shown = open === "more";
  return (
    <>
      <button className="send-sum" aria-expanded={shown} onClick={() => setOpen(shown ? null : "more")}>
        <span className="send-sum-k">More</span>
        <span className="send-sum-v">{words}</span>
        {shown ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      {shown && <div className="send-exp"><parts.More item={item} leave={leave} unsaved={touched} /></div>}
    </>
  );
}
