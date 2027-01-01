import { CornerDownRight, Flag } from "lucide-react";
import { promptPairParts } from "./promptPairParts";

/** First prompt and latest prompt, verbatim, as two stacked parts. The one
 *  place a session row's hint text is drawn (live rows, search/close sheets,
 *  recently closed). Renders nothing when neither prompt is known. */
export function PromptPair(o: { firstPrompt?: string; lastPrompt?: string; className?: string }) {
  const p = promptPairParts(o);
  if (!p.first && !p.now) return null;
  return (
    <span className={`prompt-pair${o.className ? ` ${o.className}` : ""}`}>
      {p.first && (
        <span className="pp-part pp-start">
          <span className="pp-label"><Flag size={11} /> Started</span>
          <span className="pp-text">{p.first}</span>
        </span>
      )}
      {p.now && (
        <span className="pp-part pp-now">
          <span className="pp-label">
            <CornerDownRight size={11} /> Latest
          </span>
          <span className="pp-text">{p.now}</span>
        </span>
      )}
    </span>
  );
}
