/**
 * The terminal area's decisions, as pure functions (`TermArea.tsx` keeps the hooks, refs and JSX):
 * which answers are queued for THIS box, what the empty/offline/ended explanation is, whether a
 * held terminal's toast is due, and which suggestion strips show. Each takes the values the
 * component read at the same moment, so nothing here reads a clock or a ref.
 */

/** Answers queued for THIS box — matched on the FINGERPRINT, not the session: one queued for a box
 * that has since been replaced is not this one's. A list because a checkbox box collects several
 * (toggle, toggle, Submit); `failed` rows are excluded — those are the recovery bar's. */
export function queuedAnswersFor(
  fingerprint: string | null | undefined,
  entries: ReadonlyArray<{ answer?: { fingerprint: string; label: string }; status?: string }>,
): { label: string }[] {
  if (!fingerprint) return [];
  return entries
    .filter((e) => e.answer?.fingerprint === fingerprint && e.status !== "failed")
    .map((e) => ({ label: e.answer!.label }));
}

/** Hooked sessions report the turn exactly; without hooks `turnActive` is the same silence guess
 * `idle` makes, so fall back to it. */
export function turnBusy(s: { hooked?: boolean; turnActive?: boolean; running: boolean; idle?: boolean }): boolean {
  return s.hooked ? !!s.turnActive : s.running && !s.idle;
}

export type TermOverlayKind = "pending" | "ended" | "offline" | "empty" | null;

/**
 * WHICH of the harmless explanations the terminal carries (an empty xterm reads as a crash).
 * With the socket up, `running` from session.list is authoritative — a usage-limit resurrection
 * revives a session under the SAME id, and a sticky exit mark would leave it reading "ended"; the
 * remembered exit only speaks when the list can't. A session that does not exist yet outranks every
 * other explanation: there is no PTY, so "no output" and "offline" would both be true and neither
 * would be the thing worth saying. `card` (no output at all) is a card over the void, else a corner chip.
 */
export function termOverlayKind(a: {
  pending: boolean; running: boolean; linkOpen: boolean; connVisible: boolean;
  exitedRemembered: boolean; hasOutput: boolean;
}): { kind: TermOverlayKind; offline: boolean; ended: boolean; card: boolean } {
  const offline = !a.linkOpen && a.connVisible; // past the reconnect grace window
  const ended = !a.running || (!a.linkOpen && a.exitedRemembered);
  const kind: TermOverlayKind = a.pending ? "pending" : ended ? "ended" : offline ? "offline" : a.hasOutput ? null : "empty";
  return { kind, offline, ended, card: !a.hasOutput };
}

/**
 * The toast owed when the CLI's first-launch setup holds the terminal over the reader preference,
 * and when it lets go (skill `ux`, §1). `heldFor` is the session id the hold was announced for
 * (the component's ref); `next` is its new value.
 */
export function setupHoldStep(a: {
  setupHold: boolean; heldFor: string | null; id: string;
  readMode: boolean; running: boolean; cliSetup: boolean;
}): { next: string | null; toast: "hold" | "done" | null } {
  if (a.setupHold) {
    return a.heldFor !== a.id ? { next: a.id, toast: "hold" } : { next: a.heldFor, toast: null };
  }
  if (a.heldFor === a.id) {
    return { next: null, toast: a.readMode && a.running && !a.cliSetup ? "done" : null };
  }
  return { next: a.heldFor, toast: null };
}

/** The plugin's reply card shows for a question-less session, until the person dismissed that reply. */
export function replyBarShown<S extends { prompt?: unknown; suggestion?: { reply?: string | null } | null }>(
  s: S, dismissedReply: string,
): s is S & { suggestion: NonNullable<S["suggestion"]> & { reply: string } } {
  return !s.prompt && s.suggestion?.reply != null && s.suggestion.reply !== dismissedReply;
}

/** The CLI's own next-prompt proposal: only for an idle running session, not hidden, and under
 * (never beside) a plugin's reply card. */
export function cliSuggestionShown<S extends {
  prompt?: unknown; running: boolean; turnActive?: boolean; cliSuggestion?: string | null; suggestion?: { reply?: string | null } | null;
}>(
  s: S, hiddenSuggestion: string, dismissedReply: string,
): s is S & { cliSuggestion: string } {
  return !s.prompt && s.running && !s.turnActive && !!s.cliSuggestion
    && s.cliSuggestion !== hiddenSuggestion
    && !replyBarShown(s, dismissedReply);
}
