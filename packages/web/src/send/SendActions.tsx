/** The footer: attach buttons, cancel and the one primary button. Split from `SendSheet.tsx` (docs/notes/send-architecture.md). */
import { CalendarClock, Check, SendHorizontal, TriangleAlert, X } from "lucide-react";
import { AttachButtons } from "../PromptComposer";
import { track } from "../usage";
import { offlineLabel, EMPTY_PROMPT_BLOCKER } from "../sendIntent";
import { CantInline } from "../Unavailable";
import { ItemVerbs } from "./ItemVerbs";
import type { SendSheetModel } from "./useSendSheet";
import { Button } from "../kit/Button";

export function SendActions({ m }: { m: SendSheetModel }) {
  const {
    seed, online, onBrowseRepoFiles, leave, retime, promptsRef, focusStep, blocker, label, attachCwd, attachRepo, ready, when, busy, updatePrompts, pick, go, verbs,
  } = m;
  return (
    <div className="sheet-actions">
      {!retime && <AttachButtons prompts={promptsRef} onPrompts={updatePrompts} focusRef={focusStep} busy={busy} unavailable={attachRepo ? undefined : attachCwd ? "a file cannot go along to a new folder yet" : "pick where it goes first, a file needs a repo's inbox to land in"}
        onFiles={(f) => void pick(f)}
        onBrowse={onBrowseRepoFiles && attachRepo ? () => { track("action:send.browse"); onBrowseRepoFiles(attachRepo); } : undefined}
        trackImage="action:send.attach" trackFile="action:send.attachfile" />}
      {verbs.length > 0 ? <ItemVerbs verbs={verbs} leave={leave} /> : <>
      <Button onClick={leave}><X size={16} /> cancel</Button>
      <span className="spacer" />
      {/* A send that cannot go is a sentence, not a dimmed button. `busy` (a
          file being shrunk, ~a second) is the one case that stays a disabled
          button: it is in flight and the label says so. The empty box is the
          other: its placeholder already asks for the words in text, so a line
          here would say it twice (EMPTY_PROMPT_BLOCKER). An edited item's words were there: it says so. */}
      {blocker && (seed.edit || blocker !== EMPTY_PROMPT_BLOCKER) ? <CantInline>{blocker}</CantInline> : (
        <button className="send" disabled={!!blocker || busy} onClick={go}>
          {when.kind === "at" && label !== "Save" ? <CalendarClock size={16} /> : seed.edit && label.startsWith("Save") ? <Check size={16} /> : seed.repair && !ready ? <TriangleAlert size={16} /> : <SendHorizontal size={16} />}
          {" "}{online || when.kind === "at" || label === "Save" ? label : offlineLabel(label)}
        </button>
      )}</>}
    </div>
  );
}
