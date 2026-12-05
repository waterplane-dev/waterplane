/**
 * **The decisions a compose-bar Send passes through** — the pure half of
 * `useCompose.ts`'s `sendCompose` and its unread-dictation effect.
 *
 * `sendCompose` is a ladder of questions (picture? dictation? busy turn? hard
 * budget? old CLI?), each of which may ask the person and re-enter the ladder
 * with its answer. The asking, the toasts and the queue calls stay in the
 * hook; what is decided at each rung, from the values the hook reads at that
 * moment, is here — so the edge that would run words twice, or never, can be
 * checked without React.
 */
import { cliRestartDue, isLocalCommand, sessionBudgetHeld } from "@waterplane/shared";
import type { CliRestartDue, SessionInfo } from "@waterplane/shared";
import type { DICTATION_SEND_TOAST, SendMode, SendWhere } from "../../composeSend.ts";
import type { QueueBacklogOpts } from "../../sdk/types.ts";

/** How `submitInput` files the words: a leading `/` (after whitespace) is a command. */
export function inputKind(text: string): "command" | "prompt" {
  return text.trimStart().startsWith("/") ? "command" : "prompt";
}

/**
 * Who holds a send: a pending session is the phone's to hold; a live one is
 * the desktop's. Only *when it's free* (`idle`) can go to the desktop, and
 * never a LOCAL command (`/usage`): it opens a view and starts no turn, so a
 * pinned item watching for one would never settle.
 */
export function sendHolder(how: SendMode, pending: boolean, localCmd: boolean): "desktop" | "phone" {
  return how === "idle" && !pending && !localCmd ? "desktop" : "phone";
}

/**
 * A HARD session budget, past its cap: this person's own send asks first
 * (`hardSendAsk`). Soft budgets never ask; a local command starts no turn;
 * `when it's free` is held by the desktop's budget rung already; an aim
 * elsewhere is not this session's budget; `asked` = already answered yes.
 */
export function hardBudgetAsks(
  o: { asked: boolean; how: SendMode; where: SendWhere; active: Pick<SessionInfo, "budget">; text: string },
): boolean {
  return !o.asked && o.how === "now" && o.where === "this" && !!o.active.budget?.cfg.hard
    && sessionBudgetHeld(o.active) && !isLocalCommand(o.text);
}

/**
 * The bar's CLI restart, asked at the cheapest moment there is: nothing is
 * running, and this prompt is about to start a turn on the old binary. Null
 * when not due — answered already (`asked`), not a plain Send to the session
 * on screen, a session with no PTY yet, a local command (starts no turn), or
 * no newer CLI installed (`cliRestartDue`).
 */
export function restartDueFor(
  o: { asked: boolean; how: SendMode; where: SendWhere; pending: boolean; text: string; running: string | undefined; installed: string | undefined },
): CliRestartDue | null {
  return !o.asked && o.how === "now" && o.where === "this" && !o.pending && !isLocalCommand(o.text)
    ? cliRestartDue(o.running, o.installed) : null;
}

/** *When it's free* handed to the DESKTOP: a backlog row pinned to this
 *  session that fires itself when the session is idle. The label is the
 *  first 40 characters; `pastBudget` rides only when the person waived it. */
export function idleBacklogRow(text: string, active: Pick<SessionInfo, "id" | "cwd">, pastBudget: boolean): QueueBacklogOpts {
  return {
    text: text.trim(), repoDir: active.cwd, label: text.trim().slice(0, 40),
    targetSessionId: active.id, autoFire: true,
    ...(pastBudget ? { pastBudget: true } : {}),
  };
}

/** An unread send waiting on a dictation (`useCompose`'s `unread`), as the landing reads it. */
export interface UnreadLanding {
  sid: string;
  base: string;
  /** null while waiting; true = the words came back into the box; `filed` = the
   *  queue sent them itself, its box gone (`ArmedSend`) — nothing left to do here. */
  landed: boolean | "filed" | null;
  /** Answered *without the words*: goes only if they are still out. */
  typedOnly?: boolean;
}

/**
 * **What a landed dictation does to the send that waited for it.** `null` =
 * still waiting (nothing happens). Otherwise either the one toast that says
 * why nothing was sent, or `send` (with `counted`: the send that took the
 * dictated words, tracked as such). `activeId`/`compose` are the render the
 * landing arrives in.
 */
export function unreadLanding(
  u: UnreadLanding, activeId: string | null, compose: string,
): null | { toast: keyof typeof DICTATION_SEND_TOAST } | { send: true; counted: boolean } {
  if (u.landed === null || u.landed === "filed") return null;
  if (activeId === null || activeId !== u.sid) return { toast: "left" };
  if (!u.landed) return { toast: "lost" };
  const came = compose.trim() !== u.base.trim();
  // They landed while the question was up: what it offered is no longer what is in the box.
  if (u.typedOnly && came) return { toast: "landed" };
  if (!u.typedOnly && !came) return { toast: "empty" };
  return { send: true, counted: !u.typedOnly };
}
