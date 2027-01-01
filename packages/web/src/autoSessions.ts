/**
 * **Automatic sessions** — the ones a fired backlog or scheduled item opens
 * (`backlog · <repo> · <label>`) — as the phone words them: whether one closes
 * itself once its work is done, and which of them hold the slots a waiting row
 * needs.
 *
 * Pure, node-tested (`autoSessions.test.mjs`). The decision itself is the
 * host's (`closeWhenDoneOf`, `autoSlotsWaitText` in `@waterplane/shared`); what is
 * here is the three-way choice a person makes about one row and the list a
 * `noSlot` wait offers to make room from.
 *
 * **Absent is INHERIT, never off.** `BacklogItem.closeWhenDone` absent follows
 * the global setting, and the global is shown beside the choice that follows
 * it ("as set globally (currently: like any other session)") — a row reading "keep open"
 * when it merely inherits would flip silently the day the global is switched.
 *
 * **Nothing here closes anything.** Closing is the ordinary session close, a
 * person's tap (`nav.closeSession`). A count on the control that offers it is
 * the list it opens: exactly the sessions `autoSlotSessions` returns.
 */
import { autoSlotsBusy, type AutoSlotFacts, type SessionInfo } from "@waterplane/shared";
import { createStore } from "./sdk/store.ts";

/** The desktop's last word on its automatic sessions (`backlog.list`); null: not said on this connection's list. Written
 *  by `features/backlog`, read by the Backlog screen, which may not import that feature. */
export const autoPlaces = createStore<AutoSlotFacts | null>(null);

/** The three answers a row can carry. `inherit` is the absent field. */
export type CloseChoice = "inherit" | "keep" | "close";

export const CLOSE_CHOICES: readonly CloseChoice[] = ["inherit", "keep", "close"];

/** The row's stored value as a choice — `undefined` is `inherit`, never `keep`. */
export function closeChoiceOf(v: boolean | undefined | null): CloseChoice {
  return v === true ? "close" : v === false ? "keep" : "inherit";
}

/** The choice as `backlog.add`/a schedule action carries it: inherit sends NOTHING. */
export function closeChoiceDraft(c: CloseChoice): boolean | undefined {
  return c === "close" ? true : c === "keep" ? false : undefined;
}

/** What the global setting does. Off is not "keep open": a finished session of any kind closes
 *  itself after some quiet hours (R-sessions-076), and only an item's own "keep open" stops that. */
export const globalCloseWords = (global: boolean): string => (global ? "close when done" : "like any other session");

/** One chip's label. The inherit chip says what inheriting means TODAY. */
export function closeChoiceLabel(c: CloseChoice, global: boolean): string {
  if (c === "close") return "close when done";
  if (c === "keep") return "keep open";
  return `as set globally (currently: ${globalCloseWords(global)})`;
}

/**
 * The row's EFFECTIVE answer as a sentence, with whose answer it is — drawn
 * above the chips so the decision on screen is read before it is changed.
 */
export function closeEffectWords(v: boolean | undefined | null, global: boolean): string {
  const c = closeChoiceOf(v);
  const closes = c === "inherit" ? global : c === "close";
  const what = closes
    ? "Its session closes itself once the work is done (it stays under Recently closed, reopenable)"
    : c === "keep" ? "Its session stays open once the work is done, until you close it"
      : "Its session is treated like any other once the work is done (Settings › close finished sessions)";
  return `${what} — ${c === "inherit" ? "as set globally" : "this item's own choice"}.`;
}

export interface AutoSlotSession {
  s: SessionInfo;
  /** Whether this one will close itself once it has lingered. */
  closeWhenDone: boolean;
}

/**
 * The open automatic sessions a person could close to make room: the WORKING
 * ones in the host's snapshot (oldest first; only a working session holds a
 * slot, so closing an idle one frees nothing — R-automation-042) INTERSECTED
 * with the live session list, so a session closed since the snapshot is never
 * offered. The order is the host's.
 */
export function autoSlotSessions(slots: AutoSlotFacts | null | undefined, sessions: readonly SessionInfo[]): AutoSlotSession[] {
  if (!slots) return [];
  const live = new Map(sessions.map((s) => [s.id, s]));
  const out: AutoSlotSession[] = [];
  for (const o of autoSlotsBusy(slots)) {
    const s = live.get(o.id);
    if (s && s.running) out.push({ s, closeWhenDone: o.closeWhenDone });
  }
  return out;
}

/** What a slot session is doing, in words: the row's second line. */
export function slotSessionState(s: SessionInfo, closeWhenDone: boolean): string {
  const doing = s.turnActive ? "working" : "idle";
  return closeWhenDone ? `${doing} · closes itself when done` : doing;
}
