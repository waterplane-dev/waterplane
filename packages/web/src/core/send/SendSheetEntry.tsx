/**
 * The `send` overlay: the one send surface, behind every entry point that used
 * to be its own sheet. A `repair` seed turns on the file check and the
 * per-file fixes — what `ResendSheet` was; a `scheduleId` makes the save an
 * upsert of an existing schedule rather than a new one.
 *
 * Lifted out of App's `overlayViews.send` unchanged. What the sheet decides
 * goes through `useSend`'s `dispatchIntent` and nowhere else.
 */
import type { OutboxEntry } from "../../outbox";
import { clearSheetDraft } from "../../outbox";
import { SendSheet } from "../../SendSheet";
import type { BackendInfo, LaunchOpts, RepoTarget, SessionInfo, UsageInfo, Intent } from "@waterplane/shared";
import type { SheetId } from "../../sdk/types.ts";
import { showToast } from "../../toast";
import { track } from "../../usage";
import { SEND_DRAFT } from "../../sendIntent";
import type { SendApi } from "./useSend";
import { seedDiscard, SEED_ROW_GONE_DISCARD } from "../../relayedRow";
import { isLaterId } from "../queue/logic.ts";
import { noteAsk } from "../../lastAsk";
import { seedAfterCut } from "./sendCut.ts";
import { sameSheet, sheetKeyOf } from "./sheetKey.ts";
import { settling } from "./settle.ts";
import { dropParkedEdit } from "./parkedEdit.ts";

export interface SendSheetEntryProps {
  send: SendApi;
  sessions: SessionInfo[];
  pendingSession: SessionInfo | null;
  visibleRepos: RepoTarget[];
  outbox: OutboxEntry[];
  online: boolean;
  usage: UsageInfo | null;
  intents: Intent[];
  /** The *model* row's picker: what this host can launch, and the stored
   *  new-session defaults it starts from. */
  backends: BackendInfo[] | null;
  launch: LaunchOpts;
  /** The queue core's verb — a discarded row goes the way every discard goes. */
  removeQueued(ackId: string): boolean;
  /** `closeSheet` — never a bare `setOverlay(null)` (see below). */
  closeSheet(self: SheetId): void;
  onAttach(files: File[], repo: RepoTarget): Promise<string[]>;
  onAnnotate(files: File[], repo: RepoTarget): void;
  onBrowseRepoFiles(repo: RepoTarget): void;
}

export function SendSheetEntry(p: SendSheetEntryProps) {
  const { send, sessions, pendingSession, removeQueued } = p;
  const { sendSeed, setSendSeed, sendResumeRef, dispatchIntent, noteSendAim, retireSendSource, openSent } = send;
  if (!sendSeed) return null;
  return <>
    <SendSheet key={sheetKeyOf(sendSeed)}
      // The session being opened is a legitimate target (its lane already
      // takes prompts), and without it the sheet can only call it "that
      // session". Never the `+ later` screen: no session stands behind it.
      seed={sendSeed} sessions={pendingSession && !isLaterId(pendingSession.id) ? [...sessions, pendingSession] : sessions} repos={p.visibleRepos}
      outbox={p.outbox} online={p.online} usage={p.usage}
      // The store itself, not a list of names: the *after another…* picker
      // titles a row with `intentTitle` and decides what may be chained
      // behind with `chainCandidates`, and both of those are rules that
      // exist once.
      intents={p.intents}
      backends={p.backends}
      launchDefaults={p.launch}
      buildName={send.buildNames}
      onAttach={p.onAttach}
      onAnnotate={p.onAnnotate}
      // Reference a file the repo ALREADY has. The gallery takes the overlay,
      // `returnTo` brings this sheet back and `insertInto` puts the path into
      // its draft — a round trip rather than the clipboard because a plain
      // `http://100.x` origin has no clipboard at all.
      onBrowseRepoFiles={p.onBrowseRepoFiles}
      resume={sendResumeRef.current}
      onDecide={(d) => { sendResumeRef.current = d; }}
      onReattach={send.reattachKept}
      onReplace={send.pickReplacement}
      onSend={(intent) => {
        if (settling(sendSeed)) return false; // another app opened this sheet a moment ago: that tap was not for it, and the words stay
        const settled = send.settleEdit(intent, sendSeed.edit);
        if (settled !== "send") return settled === "saved";
        const went = dispatchIntent(intent, sendSeed);
        if (went === false) return false;
        // Refused PART-way (`sendCut.ts`): what was queued is queued and the sheet keeps only the
        // rest, so what it was opened from goes now — kept, it would send the queued part again.
        if (went !== true) {
          retireSendSource(sendSeed);
          sendSeed.onPosted?.();
          setSendSeed(sameSheet(sendSeed, seedAfterCut(sendSeed, went)));
          return went;
        }
        // How this repo is being driven right now, for the next send from
        // it. Only a single-repo target has a repo to remember against — a
        // sweep is one decision over N — and `rememberSend` drops what
        // cannot be re-offered (a chain, a one-off already come round).
        const aimed = intent.target.kind === "session" || intent.target.kind === "repo"
          ? intent.target.cwd : null;
        // An edited item or rule says nothing about how the next prompt here should go.
        if (aimed && (!sendSeed.edit || sendSeed.edit.kind === "unsent")) noteSendAim(aimed, { when: intent.when });
        retireSendSource(sendSeed);
        sendSeed.onPosted?.();
        // A re-send lands you on the session it went to. Read the target off
        // the INTENT and never off the seed: the seed's target is what was
        // proposed and the intent's is what was chosen.
        if (sendSeed.openAfter && intent.target.kind === "session") openSent(intent.target.sessionId);
        // An ask button's send into an existing session: that session is where its answer is
        // (a new session is remembered when its create is minted, in `useSend`).
        if (sendSeed.askKey && intent.target.kind === "session") noteAsk(sendSeed.askKey, { sid: intent.target.sessionId, cwd: intent.target.cwd });
        return true;
      }}
      onDiscard={sendSeed.ackId
        ? () => {
            track("action:send.discard");
            // Refused (the background link already sent it): the sheet stays, nothing is "discarded".
            // Gone from the queue (confirmed while the sheet sat open): nothing to discard, and
            // "discarded" would claim a cancel of a prompt that ran. The sheet's own words go.
            const row = seedDiscard(sendSeed.ackId, p.outbox, removeQueued);
            if (row === "refused") return;
            clearSheetDraft(SEND_DRAFT);
            if (sendSeed.edit) dropParkedEdit(sendSeed.edit);
            showToast(row === "gone" ? SEED_ROW_GONE_DISCARD : "discarded");
          }
        : undefined}
      // `closeSheet`, never a bare `setOverlay(null)`: the send this sheet
      // just made may have raised the launch ask or the hosted notice, and
      // closing "whatever is on top" would take that question with it.
      onClose={() => { sendResumeRef.current = null; setSendSeed(null); p.closeSheet("send"); }}
    />
    {/* Lives beside the sheet, not inside it: a picker unmounted mid-choice
        never fires `change`, and the sheet closes the moment it is sent. */}
    <input ref={send.replacePick} type="file" hidden onChange={send.onPickReplacement} />
  </>;
}
