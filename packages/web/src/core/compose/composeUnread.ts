/**
 * The decisions of an UNREAD send (Send tapped while a dictation is still out)
 * that need no React: the shape of the waiting send, and which gate the bar's
 * Send meets first. `useCompose` holds the state and acts; `unreadLanding`
 * (`composeGates.ts`) judges the landing. Node-tested in `composeUnread.test.mjs`.
 */
import type { ArmedAim, ArmedSend } from "../../dictateHold.ts";
import type { ComposeAim } from "./composeAim.ts";

/** A send waiting on a dictation. `R` is what resumes it (the bar's own `SendArgs`, or a picture's submit). */
export interface UnreadSend<R> {
  token: object;
  sid: string;
  /** The box as ASKED about — the words can land while the question is up. */
  base: string;
  /** null while waiting; true = the words came back into the box; false = they were lost;
   *  `filed` = the box had gone, and the queue sent them as this send (`ArmedSend`). */
  landed: boolean | "filed" | null;
  /** The send persisted with the recordings (`useVoice`'s `arm`), so it outlives this page. */
  armToken?: string;
  /** What it was armed with, all but the typed part — a picture joining re-arms with the new box. */
  armSend?: Omit<ArmedSend, "token" | "base">;
  /** Answered *without the words*: goes only if they are still out. */
  typedOnly?: boolean;
  resume: R;
}

/**
 * Which gate `sendCompose` meets after the picture question. `armed`: an unread
 * send already waits (ask whether to call it off). `ask`: a recording is out and
 * none waits yet (ask whether to send it unread). `elsewhere`: a recording is
 * out here but a send already waits in ANOTHER session — one waits at a time, so
 * this one is refused in words (`armed` is only ever this session's). `stop`: nothing to send.
 * `go`: the send proceeds. `asked` = the dictation question was already answered
 * for this send. `words` is the box as the send READS it (live, never a render's).
 */
export function sendGate(o: {
  asked: boolean; hasActive: boolean; armed: boolean; elsewhere?: boolean; pending: boolean; words: string;
}): "armed" | "elsewhere" | "ask" | "stop" | "go" {
  if (!o.asked && o.hasActive && o.armed) return "armed";
  if (!o.asked && o.hasActive && o.elsewhere && o.pending) return "elsewhere";
  if (!o.asked && o.hasActive && o.pending) return "ask";
  return o.hasActive && o.words ? "go" : "stop";
}

/**
 * What the person's answer to *send it unread?* does (`dictationSendAsk`).
 * `null` = a tap outside: nothing happens, nothing tracked. `typedOnly` = send
 * the typed words only (the dictation is no longer waited for); `readFirst` =
 * no send; `arm` = wait for the dictation, then send. `event` is what is tracked.
 */
export function unreadAnswer(
  r: { ok?: boolean; alt?: boolean } | null | undefined, phone: boolean,
): null | { kind: "typedOnly" | "readFirst" | "arm"; event: string } {
  if (!r) return null;
  if (r.alt) return { kind: "typedOnly", event: "action:compose.dictation.typedonly" };
  if (!r.ok) return { kind: "readFirst", event: "action:compose.dictation.readfirst" };
  return { kind: "arm", event: phone ? "action:compose.dictation.unread.phone" : "action:compose.dictation.unread" };
}

/**
 * The bar's aim, as a *Send unread* persists it: `undefined` = the session on
 * screen (the box's own), an `ArmedAim` = another session or a new one in the
 * repo, `null` = the aim refuses (its session closed, none picked) — nothing is
 * persisted and the in-memory wait's own Send says the refusal.
 */
export function armAimOf(aim: ComposeAim | undefined): ArmedAim | null | undefined {
  if (!aim) return undefined;
  if ("refuse" in aim) return null;
  return aim.target.kind === "session" ? { sid: aim.target.sessionId, cwd: aim.target.cwd } : { cwd: aim.target.cwd };
}

/**
 * **The page is going to the background while the PHONE's recogniser finishes
 * a Send unread** — the one engine with no recording to carry the decision
 * (`ArmedSend`). What the box holds now is what it heard; this returns it to
 * file, or null: a host recording (it is armed), the person left that session,
 * or nothing came beyond what was typed (the in-memory wait says `empty`).
 */
export function hiddenFlush(
  u: { sid: string; base: string; landed: unknown; armToken?: string } | null,
  o: { engine: "host" | "browser" | null; activeId: string | null; box: string },
): string | null {
  if (!u || u.landed !== null || u.armToken || o.engine !== "browser" || o.activeId !== u.sid) return null;
  const text = o.box.trim();
  return text && text !== u.base.trim() ? text : null;
}
