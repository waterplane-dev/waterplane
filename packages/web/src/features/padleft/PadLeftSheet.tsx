/**
 * The notes of the retired pad that could not be moved into a backlog (R-queue-030), whole, each with its reason and
 * a copy button. Read only: they stay on this phone until the desktop has taken them, and then they go from here too.
 */
import { Loader, NotebookPen, RefreshCw } from "lucide-react";
import { repoShown } from "@waterplane/shared";
import { useCore, useStore } from "../../sdk";
import { ConfirmButton } from "../../Confirm";
import { Empty } from "../../Empty";
import { baseName } from "../../format";
import { Button, CopyButton, Hint, RowSub, Sheet, useBusy, useFlash } from "../../kit";
import { TITLE } from "../../sheetNames";
import { CantInline } from "../../Unavailable";
import { putAwayUnread, tryPadAgain } from "./actions";
import { noteText } from "./logic";
import { padLeft } from "./store";

export function PadLeftSheet() {
  const c = useCore(), left = useStore(padLeft);
  const [busy, run] = useBusy();
  const [asked, flash] = useFlash();
  const online = c.conn.status === "open";
  const nameOf = (dir: string): string => { const r = c.world.repoForCwd(dir); return r ? repoShown(r) : baseName(dir); };
  return (
    <Sheet title={TITLE.pad} icon={<NotebookPen size={16} />} onClose={() => c.nav.close("pad")}>
      <div className="sheet-scroll">
        {left.notes.length > 0 && (
          <>
            <Hint>They stay on this phone until the desktop has put them into a backlog. The phone asks it again each time it reconnects.</Hint>
            <div className="sheet-actions">
              {online
                ? <Button title="ask the desktop to take them now" onClick={() => void run(async () => { await tryPadAgain(); flash(); })}>
                    {busy !== null ? <Loader size={16} className="spin" /> : <RefreshCw size={16} />} {busy !== null ? "trying…" : asked ? "asked just now" : "try again"}
                  </Button>
                : <CantInline>The desktop is not connected. They are tried again when it is back.</CantInline>}
            </div>
          </>
        )}
        <Empty empty={!left.notes.length && left.unread === null}>Nothing is left on the pad.</Empty>
        {left.notes.map(({ key, note, why }) => (
          <div key={key} className="padleft-note">
            {[note.text, ...(note.steps ?? [])].map((s, i) => (
              <div key={i}>{i > 0 && <RowSub as="div">then</RowSub>}<div className="padleft-text">{s}</div></div>
            ))}
            <Hint tone="warn">{why}</Hint>
            <div className="padleft-foot"><RowSub>{note.cwd ? `written for ${nameOf(note.cwd)}` : ""}</RowSub><CopyButton text={noteText(note)} label="copy" /></div>
          </div>
        ))}
        {left.unread !== null && (
          <div className="padleft-note">
            <Hint tone="warn">This was on the pad and could not be read as notes. It is shown as it was stored.</Hint>
            <div className="padleft-text mono">{left.unread}</div>
            <div className="padleft-foot">
              <ConfirmButton className="key" title="delete this text from this phone" confirmTitle="tap again to delete this text" confirm="delete it?" onConfirm={putAwayUnread}>delete</ConfirmButton>
              <CopyButton text={left.unread} label="copy" />
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
