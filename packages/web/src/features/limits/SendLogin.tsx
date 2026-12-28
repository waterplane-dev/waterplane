/** The "/login" button of the signed-out card and of the Blocked sheet: once tapped it says so in its place, because the link takes the CLI a while
 *  to print, and a second /login would be typed into its sign-in menu (R-ui-149). */
import { Check, LogIn } from "lucide-react";
import type { SessionInfo } from "@waterplane/shared";
import { LOGIN_CMD } from "../../loginCmd";
import { useCmdState } from "../../sdk";

export function SendLogin({ session, onSend }: { session: SessionInfo; onSend: () => void }) {
  const state = useCmdState(session.id, LOGIN_CMD.text);
  if (state) {
    return (
      <div className="approve-hint" role="status">
        <Check size={13} style={{ verticalAlign: "-2px" }} /> {state.word === "queued" ? "/login waits on this phone and goes when the link is back" : "/login sent. The sign-in link appears here when Claude has printed it"}
      </div>
    );
  }
  return (
    <div className="approve-opts">
      <button className="approve-btn primary" onClick={onSend}><LogIn size={14} /> sign in (sends /login)</button>
    </div>
  );
}
