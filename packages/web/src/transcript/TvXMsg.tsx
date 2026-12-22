import { MessagesSquare } from "lucide-react";
import { Markdown } from "../Markdown";
import { splitCrossMsgs } from "./crossMsg";
import { stamp } from "./turnWhen";
import type { TvModel } from "./useTranscriptView";

type P = { m: TvModel; prompt: string; sentAt?: number };

/**
 * A turn's prompt: the person's own words as `.tr-you`, and a message another
 * claude session sent (`crossMsg.ts`) as its own card that names the sender —
 * never the raw `<cross-session-message>` tag, which read as typed XML.
 */
export function TvPrompt({ m, prompt, sentAt }: P) {
  const { q, copy, files, today } = m;
  const when = sentAt && new Date(sentAt).toDateString() !== today ? <div className="tr-when">posted {stamp(sentAt)}</div> : null;
  return (
    <>
      {splitCrossMsgs(prompt).map((p, i) => p.kind === "text" ? (
        <div className="tr-you" key={i}><Markdown src={p.text} q={q} onCopy={copy} files={files} /></div>
      ) : (
        <div className="tr-xmsg" key={i}>
          <div className="tr-xmsg-head">
            <span className="tr-xmsg-icon" aria-hidden><MessagesSquare size={16} /></span>
            <span className="tr-xmsg-who">
              <span className="tr-xmsg-label">message from another session</span>
              <span className="tr-xmsg-name">{p.fromName}</span>
            </span>
          </div>
          <div className="tr-xmsg-body"><Markdown src={p.body} q={q} onCopy={copy} files={files} /></div>
          {(p.pid || p.mode) && (
            <div className="tr-xmsg-foot">
              {[p.pid && `sent by claude process ${p.pid} on this desktop`, p.mode && `that session was ${p.mode}`].filter(Boolean).join(" · ")}
            </div>
          )}
        </div>
      ))}
      {when}
    </>
  );
}
