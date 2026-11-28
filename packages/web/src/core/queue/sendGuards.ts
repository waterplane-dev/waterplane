/**
 * The two questions the send path asks BEFORE a row is queued (`send.ts`):
 * does this text name an upload that will never arrive, and is this a
 * TUI-local command aimed at a session mid-turn. Both answer with the sentence
 * to say (or null); the toast, the refusal and the hold stay in `send.ts`.
 * No React, no socket, no storage — `sendGuards.test.mjs` runs it under `node --test`.
 */
import { danglingUploadRefs, isLocalCommand, setsInPlace, type SessionInfo } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox";

/**
 * The REFUSAL half of the upload guard, on its own and lane-independent: does
 * this text name an upload that is never going to arrive? Returns the sentence
 * to say, or null.
 *
 * Split out because the adopt half needs a lane and the refusal does not, and
 * a chain has to be able to ask the second question about EVERY step before
 * the first step is sent (`guardChain`).
 *
 * `deadUploadReason` is `outbox.ts`'s remembered-dead reader, passed in (it
 * reads storage) and asked only when the queue itself names no failed upload —
 * the order the inline code asked in.
 */
export function uploadRefusalText(
  list: readonly OutboxEntry[],
  text: string,
  deadUploadReason: (text: string) => { relPath: string; reason: string } | null,
): string | null {
  // A path whose entry is gone entirely (failed then discarded, evicted by
  // the cap) is remembered on its own — the draft holding it outlives the
  // queue by design.
  const failed = danglingUploadRefs(list, text)[0];
  const dead = failed ? { relPath: failed, reason: "it never uploaded" } : deadUploadReason(text);
  return dead ? `${dead.relPath.split("/").pop()} — ${dead.reason}. Re-attach it before sending.` : null;
}

/**
 * **A view is not an interjection.**
 *
 * Everything typed here goes in AT ONCE, on the rule that typing at a
 * working agent is something a person means to do. That rule is right for
 * prose and wrong for a TUI-local command, which does not submit a prompt at
 * all — it opens a modal. Delivered into a session mid-turn it lands a
 * settings dialog over a streaming agent, contests the composer that turn is
 * using, and is dismissed again by the next thing that touches the screen:
 * reported from a phone as `/usage` followed by the CLI's own "Settings
 * dialog dismissed", 22 minutes into a turn, and from the other side as a
 * delivery stuck at "Sending… 10s" holding the composer while the agent
 * streamed underneath it.
 *
 * So a local command aimed at a BUSY session is parked instead — the queue
 * already has the mechanism, the strip above the composer says it is waiting
 * and offers *send now* for the case where interrupting is the point. An
 * idle session takes it immediately, which is every ordinary use of it.
 * `/fast on|off` opens no view and the CLI runs it mid-turn: never held.
 *
 * Returns the toast when the entry must be held (`holdUntilIdle` = true), else
 * null. `sessions` is the render's list, as `submitInput` always read it.
 */
export function viewHoldToast(text: string, sessions: readonly SessionInfo[], id: string): string | null {
  if (!isLocalCommand(text) || setsInPlace(text)) return null;
  const s = sessions.find((x: SessionInfo) => x.id === id);
  const busy = !!s && (s.hooked ? !!s.turnActive : !!s.running && !s.idle);
  return busy ? `${text.trim().split(/\s+/)[0]} opens a view — held until this turn ends` : null;
}
