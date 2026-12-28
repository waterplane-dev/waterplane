import { Check, Copy, TriangleAlert, X } from "lucide-react";
import { Button } from "../../kit/Button";
import { useCopied } from "../../kit/CopyButton";
import { dismissLoss, lossSentence, lossStore } from "../../lossNotice";
import { useStore } from "../../sdk/store.ts";
import { lsGet } from "../../storage";
import { showToast } from "../../toast";

function CopyKept({ slot }: { slot: string }) {
  const [copied, copy] = useCopied();
  const tap = () => { const text = lsGet(slot); if (text) void copy(text); else showToast("nothing kept aside to copy"); };
  return <Button onClick={tap}>{copied ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy kept text</>}</Button>;
}

/**
 * **Typed words this phone could not keep, as a line on the composer.**
 * Stays until dismissed (a toast is gone before anyone looks, and these words
 * are the last copy). One line per store; a store that works again clears its
 * own line. `lossNotice.ts` holds the facts, this only draws them.
 */
export function LossLine() {
  const notices = useStore(lossStore);
  if (!notices.length) return null;
  return (
    <>
      {notices.map((n) => (
        <div key={n.id} className="compose-aim compose-loss" role="status">
          <span className="compose-aim-what"><TriangleAlert size={12} /> {lossSentence(n)}</span>
          {n.kind === "unreadable" && n.keptSlot && (
            <CopyKept slot={n.keptSlot} />
          )}
          <Button onClick={() => dismissLoss(n.id)} aria-label="Dismiss"><X size={12} /> Dismiss</Button>
        </div>
      ))}
    </>
  );
}
