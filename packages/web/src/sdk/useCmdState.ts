/**
 * What became of a slash command a button sent into a session, for the button to say itself (R-ui-149). The effect lands in the session, often
 * one that is not on screen, so without this the button looks untouched and a second tap types the command twice.
 */
import { markSent, useSent } from "../kit/tapState.ts";
import { useConnStatus } from "./connStatus.ts";
import { useQueueEntries } from "./hooks.ts";
import type { OutboxEntry } from "../outbox.ts";

/** `at`: when it was handed over, null for one this phone still holds from an earlier visit. */
export type CmdState = { word: "queued" | "sent"; at: number | null } | null;

const keyOf = (sessionId: string, text: string) => `cmd:${sessionId}:${text}`;

/** Pure: a command still on this phone with the link down is queued; one that went is sent for its moment; one the queue gave up on is neither, so
 *  the button is back and the queue strip says why. */
export function cmdStateOf(
  entries: readonly Pick<OutboxEntry, "sessionId" | "text" | "status">[], sessionId: string, text: string, online: boolean, sentAt: number | null,
): CmdState {
  const e = entries.find((x) => x.sessionId === sessionId && x.text === text);
  if (e?.status === "failed") return null;
  if (e && !online) return { word: "queued", at: sentAt };
  return e || sentAt != null ? { word: "sent", at: sentAt } : null;
}

/** Call it when the queue took the command (`submitInput` returned true). */
export const markCmd = (sessionId: string, text: string, ms?: number): void => markSent(keyOf(sessionId, text), ms);

export function useCmdState(sessionId: string, text: string): CmdState {
  return cmdStateOf(useQueueEntries(), sessionId, text, useConnStatus() === "open", useSent(keyOf(sessionId, text)));
}
