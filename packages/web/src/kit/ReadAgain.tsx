import { Loader2, RefreshCw } from "lucide-react";
import { linkOnline, retryLink, useLink } from "../link";
import { readAgainView } from "./readAgainView";
import { useFlash } from "./tapState";

/** The progress sign and the refresh of a line about an old or missing copy (`readAgainView.ts` says when which). `Empty` draws it for every read it is given. */
export function ReadAgain({ inflight = false, onAgain }: { inflight?: boolean; onAgain: () => void }) {
  const online = useLink((s) => s.status) === "open";
  const [tapped, flash] = useFlash();
  const v = readAgainView({ online, inflight, tapped });
  return (
    <span className="read-again">
      {v.spin && <Loader2 size={14} className="spin" role="img" aria-label={v.words ?? "reading"} />}
      {v.words}
      {v.verb && (
        // raw: a worded link inside a sentence, not a `.key` (as every `link-btn`)
        <button type="button" className="link-btn" title={online ? "read this from the desktop again" : "try the connection to the desktop now"}
          onClick={() => { if (linkOnline()) onAgain(); else { flash(); retryLink(); } }}>
          <RefreshCw size={14} /> {v.verb}
        </button>
      )}
    </span>
  );
}
