/**
 * The extra facts a person may add to a session row — the open-tabs list
 * (`SessionTabsBar.tsx`) and the launcher's session card (`SessionRow.tsx`) —
 * picked per device in Settings (`tab-facts`, `home-facts`).
 *
 * One list and one formatter for both, so a fact never reads two ways on two
 * screens. Pure, node-tested (`rowFacts.test.mjs`).
 *
 * **How it was opened** (`origin`, `shared/originwords.ts`) is not a pick: it
 * leads every row whose session did NOT open the default way (a tap on New
 * session, then and there), and is absent on every row that did — the
 * exception is what a person needs to see, the default is noise.
 *
 * Every fact degrades to ABSENT, never to a guess: "idle for" is read only off
 * `lastTurnAt` (the CLI's own log, which survives a host restart) and never off
 * `idleSince`, which a tmux re-attach restamps on every session at once
 * (`format.ts`'s `inactivityKnown` is the same rule).
 */

import { clockText, dateTimeText, dayTimeText, localDaysBetween, sessionOriginWords } from "@waterplane/shared";
import type { SessionOrigin } from "@waterplane/shared";

export type RowFact = "opened" | "openFor" | "idleFor" | "model" | "context";

export const ROW_FACTS: readonly RowFact[] = ["opened", "openFor", "idleFor", "model", "context"];

// closed: a settings chip from this build's own list
export const ROW_FACT_LABEL: Record<RowFact, string> = {
  opened: "when opened",
  openFor: "open for",
  idleFor: "idle for",
  model: "model",
  context: "context left",
};

/** The launcher card already prints the model (launch line) and the context (its own chip), so neither is offered there. */
export const HOME_FACTS: readonly RowFact[] = ["opened", "openFor", "idleFor"];
/** What the launcher card showed before this was a choice: the open-for clock. */
export const HOME_FACTS_DEFAULT: readonly RowFact[] = ["openFor"];
export const TAB_FACTS_DEFAULT: readonly RowFact[] = [];

/** The session fields the facts are read from — a `SessionInfo` or a published tab. */
export interface RowFactSource {
  createdAt?: number;
  running?: boolean;
  turnActive?: boolean;
  lastTurnAt?: number;
  model?: string;
  contextLeft?: number;
  origin?: SessionOrigin;
}

/** `origin` is never a pick (see the header), so it is a key here and not a `RowFact`. */
export interface RowFactOut { key: RowFact | "origin"; text: string; title: string }

/** A stored list read back: unknown words dropped, order fixed to `ROW_FACTS`'s, no duplicates. */
export function parseRowFacts(v: unknown, allowed: readonly RowFact[] = ROW_FACTS): RowFact[] | null {
  if (!Array.isArray(v)) return null;
  return allowed.filter((f) => v.includes(f));
}

/** Compact elapsed time: "45s" / "12m" / "3h" / "2d". */
export function span(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/** An instant as a row says it: "14:02" today, else the person's date pattern + time (`shared/datefmt.ts`). */
export function whenText(ts: number, now: number, pattern = ""): string {
  if (localDaysBetween(ts, now) === 0) return clockText(ts);
  return dayTimeText(ts, pattern, now);
}

/** How the session was opened, unless it was the default; then the picked
 *  facts this session can actually answer, in `ROW_FACTS` order. `titleOf`
 *  names a fork's source while that session is still open. */
export function rowFactsOf(s: RowFactSource, picks: readonly RowFact[], now: number, pattern = "", titleOf?: (id: string) => string | undefined): RowFactOut[] {
  const out: RowFactOut[] = [];
  const how = sessionOriginWords(s.origin, { titleOf });
  if (how) out.push({ key: "origin", ...how });
  for (const key of ROW_FACTS) {
    if (!picks.includes(key)) continue;
    const f = one(key, s, now, pattern);
    if (f) out.push({ key, ...f });
  }
  return out;
}

function one(key: RowFact, s: RowFactSource, now: number, pattern: string): { text: string; title: string } | null {
  switch (key) {
    case "opened":
      if (!s.createdAt) return null;
      return { text: `opened ${whenText(s.createdAt, now, pattern)}`, title: `session opened ${dateTimeText(s.createdAt, pattern)}` };
    case "openFor":
      if (!s.createdAt || s.running === false) return null;
      return { text: `open ${span(now - s.createdAt)}`, title: `session open for ${span(now - s.createdAt)}` };
    case "idleFor":
      // Working, exited or never measured ⇒ absent: the status line already says the first two.
      if (s.turnActive || s.running === false || !s.lastTurnAt) return null;
      return { text: `idle ${span(now - s.lastTurnAt)}`, title: `no turn written since ${dateTimeText(s.lastTurnAt, pattern)}` };
    case "model":
      return s.model ? { text: s.model, title: `model ${s.model}` } : null;
    case "context":
      if (s.contextLeft == null || !Number.isFinite(s.contextLeft)) return null;
      return { text: `${Math.round(s.contextLeft)}% left`, title: `${Math.round(s.contextLeft)}% of the context window still free` };
  }
}
