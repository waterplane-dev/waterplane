/**
 * What a person may choose to see on a session: on a row of the open tabs (`TabList.tsx`), on Cockpit's card
 * (`SessionRow.tsx`) and on a card of the Agents view (`AgentsView.tsx`) — picked per device in Settings
 * (`tab-facts`, `home-facts`, `agent-facts`), which the first and the last open from a key of their own.
 *
 * One list and one formatter for both, so a fact never reads two ways on two
 * screens. Pure, node-tested (`rowFacts.test.mjs`).
 *
 * Two kinds. A **fact** is a few words on the row's own line (`rowFactsOf`). A **part** (`ROW_PARTS`) is a
 * block of its own that the row draws: the first and latest prompt, the flag's line, the two curves.
 *
 * **How it was opened** (`origin`, `shared/originwords.ts`) leads the facts, and is absent on every session that
 * opened the default way (a tap on New session, then and there): the exception is what a person needs to see.
 *
 * Every fact degrades to ABSENT, never to a guess: "idle for" is read only off
 * `lastTurnAt` (the CLI's own log, which survives a host restart) and never off
 * `idleSince`, which a tmux re-attach restamps on every session at once
 * (`format.ts`'s `inactivityKnown` is the same rule).
 */

import { clockText, dateTimeText, dayTimeText, localDaysBetween, sessionOriginWords } from "@waterplane/shared";
import type { SessionOrigin } from "@waterplane/shared";

export type RowFact = "origin" | "opened" | "openFor" | "idleFor" | "model" | "context";
export type RowPart = "prompts" | "flag" | "curves";
export type RowPick = RowFact | RowPart;

export const ROW_FACTS: readonly RowFact[] = ["origin", "opened", "openFor", "idleFor", "model", "context"];
export const ROW_PARTS: readonly RowPart[] = ["prompts", "flag", "curves"];
export const ROW_PICKS: readonly RowPick[] = [...ROW_FACTS, ...ROW_PARTS];

// closed: a settings chip from this build's own list
export const ROW_PICK_LABEL: Record<RowPick, string> = {
  origin: "how it was opened",
  opened: "when opened",
  openFor: "open for",
  idleFor: "idle for",
  model: "model",
  context: "context left",
  prompts: "first and latest prompt",
  flag: "why it is flagged",
  curves: "context and cost curves",
};

/** The launcher card already prints the model (launch line) and the context (its own chip), so neither is offered there. */
export const HOME_PICKS: readonly RowPick[] = ["origin", "opened", "openFor", "idleFor", ...ROW_PARTS];
/** What each showed before this was a choice. */
export const HOME_PICKS_DEFAULT: readonly RowPick[] = ["origin", "openFor", ...ROW_PARTS];
export const TAB_PICKS_DEFAULT: readonly RowPick[] = ["origin"];
export const AGENT_PICKS_DEFAULT: readonly RowPick[] = [];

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

export interface RowFactOut { key: RowFact; text: string; title: string }

/** A stored list read back: unknown words dropped, order fixed to `allowed`'s, no duplicates. */
export function parseRowPicks(v: unknown, allowed: readonly RowPick[] = ROW_PICKS): RowPick[] | null {
  if (!Array.isArray(v)) return null;
  return allowed.filter((f) => v.includes(f));
}

/** The picks to start from. `old` is the list stored before parts and `origin` were a choice: it never named them, so
 *  what was always drawn then (the default's) stays on, and only its own facts are the person's. */
export function rowPicksFrom(now: unknown, old: unknown, allowed: readonly RowPick[], dflt: readonly RowPick[]): RowPick[] {
  const always = dflt.filter((p) => p === "origin" || (ROW_PARTS as readonly RowPick[]).includes(p));
  return parseRowPicks(now, allowed) ?? parseRowPicks(Array.isArray(old) ? [...old, ...always] : null, allowed) ?? [...dflt];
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

/** The picked facts this session can actually answer, in `ROW_FACTS` order; a picked part is not one of them.
 *  `titleOf` names a fork's source while that session is still open. */
export function rowFactsOf(s: RowFactSource, picks: readonly RowPick[], now: number, pattern = "", titleOf?: (id: string) => string | undefined): RowFactOut[] {
  const out: RowFactOut[] = [];
  for (const key of ROW_FACTS) {
    if (!picks.includes(key)) continue;
    const f = key === "origin" ? sessionOriginWords(s.origin, { titleOf }) : one(key, s, now, pattern);
    if (f) out.push({ key, ...f });
  }
  return out;
}

function one(key: Exclude<RowFact, "origin">, s: RowFactSource, now: number, pattern: string): { text: string; title: string } | null {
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
