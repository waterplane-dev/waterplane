/**
 * **Send tapped while the dictation is still out** — the compose bar's
 * *Send unread*, cut out of `useCompose` by subject.
 *
 * Two halves:
 *
 *  - **in memory** (`useUnreadSend`): the person said to send the transcript the
 *    moment it is back (`dictationSendAsk`). `landed` is null while waiting; the
 *    effect judges the words (`composeNow`, the draft store's live view), the
 *    session and the sender as of the landing. **`sendCompose` reads the box from
 *    that same live view**, never `compose` from the render it was made in: a
 *    send resumed here can be a render behind the words that just landed, and
 *    the text judged must be the text sent.
 *  - **persisted with the recordings** (`armSendOf`, `useArmedSeam`; `ArmedSend`
 *    in `dictateHold.ts`). The in-memory half used to be all of it, and a reload
 *    (the app killed in the background, the socket's last-resort reload) or a
 *    walk to another session dropped it: the words then landed where nothing
 *    sends them, and the prompt the person had sent never ran (reported
 *    2026-12-04). Now, when the box that asked has gone, the dictation queue
 *    files the words the way this Send aimed them — a work item pinned to the
 *    session it aimed at, or the repo's when it aimed at a new session, run by
 *    the desktop when it is free — through the seam bound here. A picture's
 *    submit is armed the same way: its paths are already in the box (the bytes
 *    landed before it asked), so the row carries them.
 *  - **the phone's recogniser** has no recording to carry the decision. Its wait
 *    is short (the words are recognised as they are said), but the app put away
 *    in that moment used to drop it, so the page going to the background files
 *    what the box holds right then (`hiddenFlush`) and ends the recogniser.
 */
import { useEffect, useState } from "react";
import type { RepoTarget, SessionInfo } from "@waterplane/shared";
import { askChoice } from "../../Confirm";
import { DICTATION_SEND_TOAST, dictationSendAsk } from "../../composeSend";
import { armedHiddenWords, type ArmedAim, type ArmedSend } from "../../dictateHold";
import { bindArmedSend, fileArmed } from "../../dictateQueue";
import { loadDraft, saveDraft } from "../../outbox";
import { isPendingId } from "../queue/pendingId.ts";
import { useLatest } from "../../sdk/hooks.ts";
import type { QueueBacklogOpts } from "../../sdk/types.ts";
import { showToast } from "../../toast";
import { track } from "../../usage";
import type { Voice } from "../../useVoice";
import { unreadLanding } from "./composeGates.ts";
import type { ComposeAim } from "./composeAim.ts";
import { armAimOf, hiddenFlush, unreadAnswer, type UnreadSend } from "./composeUnread.ts";
import { composeNow } from "./draftStore.ts";
import { useDraftMoved } from "./useDraftMoved.ts";

type Ref<T> = { readonly current: T };

export function useUnreadSend<A extends unknown[]>(o: {
  voice: Voice;
  active: SessionInfo | null | undefined;
  activeIdRef: Ref<string | null | undefined>;
  /** The bar's aim as of the answer: `undefined` = the session on screen. */
  aim: () => ComposeAim | undefined;
  /** The bar's own `sendCompose`, latest; an unread send resumes it with the same arguments. */
  sendComposeNow: Ref<(...args: A) => void>;
}) {
  const { voice } = o;
  const [unread, setUnread] = useState<UnreadSend<A | (() => void)> | null>(null);
  const activeNow = useLatest(o.active), aimNow = useLatest(o.aim), sendComposeNow = o.sendComposeNow;
  const unreadNow = useLatest(unread), voiceNow = useLatest(voice);
  // The phone's recogniser, still finishing, and the app put away: file what the box holds now.
  useEffect(() => {
    if (!unread || unread.landed !== null || unread.armToken || voice.engine !== "browser") return;
    let filed = false; // `visibilitychange` and `pagehide` can both fire before the next render
    const flush = () => {
      if (filed || document.visibilityState !== "hidden") return;
      const u = unreadNow.current, active = activeNow.current;
      const text = hiddenFlush(u, { engine: voiceNow.current.engine, activeId: o.activeIdRef.current ?? null, box: composeNow.current });
      if (!u || !text || active?.id !== u.sid) return;
      const aim = typeof u.resume === "function" ? undefined : armAimOf(aimNow.current());
      if (aim === null || (!aim && isPendingId(u.sid))) return; // the aim refuses, or the session is still opening: the in-memory wait goes on
      const out = fileArmed({ token: "", sid: u.sid, cwd: active.cwd, base: text, at: Date.now(), ...(aim ? { aim } : {}) }, text);
      if (!out) return; // refused, and said; the words stay in the box and the recogniser runs on
      voiceNow.current.cut();
      filed = true;
      setUnread(null);
      track("action:compose.dictation.hidden");
      showToast(armedHiddenWords(out));
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    return () => { document.removeEventListener("visibilitychange", flush); window.removeEventListener("pagehide", flush); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-bound per waiting send; everything else is read through the refs above
  }, [unread, voice.engine]);
  useEffect(() => {
    if (!unread || unread.landed === null) return;
    setUnread(null);
    if (unread.armToken) voice.disarm(unread.armToken);
    // Its box had gone: the queue sent them itself and said so (`landArmed`). Words
    // that DID land here (an earlier recording of the same Send) wait in the box.
    if (unread.landed === "filed") { if (activeNow.current?.id === unread.sid && composeNow.current.trim() !== unread.base.trim()) showToast(DICTATION_SEND_TOAST.split); return; }
    // Left the session, lost, landed while asked, or nothing came: a toast, nothing sent (`unreadLanding`).
    const land = unreadLanding(unread, activeNow.current?.id ?? null, composeNow.current);
    if (!land) return;
    if ("toast" in land) { showToast(DICTATION_SEND_TOAST[land.toast]); return; }
    if (land.counted) track("action:compose.dictation.sent");
    if (typeof unread.resume === "function") unread.resume(); else sendComposeNow.current(...unread.resume);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fires once per landing (`unread`); everything else is read through the refs above
  }, [unread]);

  /** The question, for both sends that can outrun a dictation. `base` is the box
   *  as ASKED about — the words can land while the question is up. */
  function askUnread(sid: string, base: string, resume: A | (() => void)) {
    const picture = typeof resume === "function";
    const phone = voice.listening && voice.engine === "browser";
    const token = {};
    void askChoice(dictationSendAsk({ typed: !!base.trim(), phone, why: voice.fallback, picture })).then((r) => {
      const a = unreadAnswer(r, phone);
      if (!a) return;
      track(a.event);
      if (a.kind === "readFirst") return;
      if (a.kind === "typedOnly") { setUnread({ token, sid, base, resume, landed: true, typedOnly: true }); return; }
      const active = activeNow.current;
      const armSend = armSendOf(voice, {
        aim: picture ? undefined : armAimOf(aimNow.current()), sid, activeId: o.activeIdRef.current ?? null, cwd: active?.id === sid ? active.cwd : undefined,
      });
      const armToken = armSend ? voice.arm({ ...armSend, base }) : undefined;
      setUnread({ token, sid, base, resume, landed: null, ...(armSend && armToken ? { armToken, armSend } : {}) });
      showToast(DICTATION_SEND_TOAST.armed);
      void voice.finish().then((ok) => setUnread((u) => (u?.token === token ? { ...u, landed: ok } : u)));
    });
  }

  /** Send tapped again while one waits, answered *call it off*. */
  function callOff() {
    if (unread?.armToken) voice.disarm(unread.armToken);
    setUnread(null);
  }

  /** A picture's submit joins the waiting send: the box now holds its paths, so
   *  the persisted half is re-armed with that box as the typed part. */
  function join(box: string) {
    if (!unread || unread.sid !== o.activeIdRef.current) return;
    if (unread.armToken) voice.disarm(unread.armToken);
    const armToken = unread.armSend ? voice.arm({ ...unread.armSend, base: box }) : undefined;
    setUnread({ ...unread, base: box, armToken });
  }

  /**
   * A picture's submit (the annotator's Send & run, its when-free twin) while a
   * dictation is out: the paths go into the box now, where they survive a
   * reload, and the rest of the send waits for the answer. A send already
   * waiting HERE takes them; one waiting in another session refuses, because one
   * send waits at a time — two would leave the first one's arm on its box,
   * sending a later recording nobody asked to send. False = not held.
   */
  function pictureGate(sid: string, box: string, go: () => void, setCompose: (t: string) => void): boolean {
    if (!(unread || voice.pending)) return false;
    if (unread && unread.sid !== sid && !voice.pending) return false; // nothing out here: the picture goes as it would
    setCompose(box);
    if (!unread) askUnread(sid, box, go);
    else if (unread.sid === sid) { join(box); showToast(DICTATION_SEND_TOAST.joined); }
    else showToast(DICTATION_SEND_TOAST.elsewhere);
    return true;
  }

  return { unread, askUnread, callOff, pictureGate };
}

/**
 * The seam an armed landing needs, bound while the bar is mounted: its own
 * `queueBacklog`, its draft, and the repo's name for the receipt.
 */
export function useArmedSeam(o: {
  activeIdRef: Ref<string | null | undefined>;
  setCompose: (text: string) => void;
  queueBacklog: (f: QueueBacklogOpts) => boolean | null;
  repoForCwd: (cwd: string) => RepoTarget | null;
}): void {
  const { setCompose } = o;
  useDraftMoved(o.activeIdRef, setCompose);
  useEffect(() => {
    bindArmedSend({
      file: (f) => o.queueBacklog(f),
      repoName: (cwd) => o.repoForCwd(cwd)?.repoName ?? cwd.split("/").filter(Boolean).pop() ?? cwd,
      // The typed part went in that work item, so it leaves the session's draft —
      // only while the draft is still exactly those words; anything typed since stays.
      clearDraft: (sid, base) => {
        const b = base.trim();
        if (!b) return "none";
        if (o.activeIdRef.current === sid) {
          if (composeNow.current.trim() !== b) return "kept";
          setCompose(""); // the words are in the queued work item (`file` accepted them before this is called)
          return "cleared";
        }
        if ((loadDraft(sid) ?? "").trim() !== b) return "kept";
        saveDraft(sid, "");
        return "cleared";
      },
    });
    return () => bindArmedSend(null);
  });
}

/** What *Send unread* is armed with on the recordings (all but the typed part),
 *  or `undefined` where it keeps the in-memory wait alone: the phone's recogniser
 *  (no recording), an aim that refuses, a box not on the session it asked in, or
 *  a session that is still being opened. */
export function armSendOf(voice: Voice, o: {
  aim: ArmedAim | null | undefined; sid: string; activeId: string | null; cwd: string | undefined;
}): Omit<ArmedSend, "token" | "base"> | undefined {
  if (o.aim === null || voice.engine !== "host" || o.activeId !== o.sid || !o.cwd) return undefined;
  // A screen whose session does not exist yet has no id a work item could be pinned to.
  if (!o.aim && isPendingId(o.sid)) return undefined;
  return { sid: o.sid, cwd: o.cwd, at: Date.now(), ...(o.aim ? { aim: o.aim } : {}) };
}
