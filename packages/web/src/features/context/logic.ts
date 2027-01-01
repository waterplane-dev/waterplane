/**
 * The context sheet's pure half — no React, no DOM — so `logic.test.mjs` runs
 * it under `node --test`.
 */
import { formatTokenWindow, weekShareText, type ContextSeriesDoc } from "@waterplane/shared";
import { fmtTokens } from "../../contextPlot.ts";
import { dur } from "../../format.ts";

/**
 * WHICH session the sheet is about: `sid` when a launcher row's cost tile
 * opened it, the attached one otherwise. An id that no longer names a row (the
 * session was closed while the sheet was up, or a restored route carried a
 * stale one) falls back to the attached session rather than painting an empty
 * sheet about nothing; null when there is neither.
 */
export function contextSubject<S extends { id: string }>(sid: string | null, sessions: readonly S[], active: S | null): S | null {
  return (sid ? sessions.find((x) => x.id === sid) : null) ?? active;
}

/** Under the sheet's title: how long the session has been open, and what it cost as a share of the week.
 *  Both stood on the session's status line until 2027-01-01 (R-toolbar-017). A half nobody measured is left out; null = neither. */
export function openLine(s: { createdAt?: number; running?: boolean; contextSpark?: { costUsd?: number } }, usdPerWeekPct: number | null): string | null {
  const share = weekShareText(s.contextSpark?.costUsd, usdPerWeekPct);
  return [s.createdAt && s.running ? `open ${dur(s.createdAt)}` : null, share && `its cost is ${share}`].filter(Boolean).join(" · ") || null;
}

/** Said when a door asked for a conversation and the sheet opened on another: never a silent swap. */
export function contextFallbackToast(attachedTitle: string | null): string {
  return attachedTitle ? `that conversation is not listed — showing ${attachedTitle}` : "that conversation is not listed, and none is attached";
}

/** The receipt for `/compact` sent from the cost panel. */
export function compactToast(online: boolean, title: string): string {
  return online ? `sent /compact to ${title}` : "/compact is not sent yet — it goes when the link is back";
}

/** What the `/compact` button says in its own place: "sent" or "queued" until a compaction newer than the tap is on the chart, then the button is
 *  back, because a large window sometimes needs a second one. */
export function compactSaid(state: { word: "queued" | "sent"; at: number | null } | null, events: readonly { t: number; kind: string }[]): "queued" | "sent" | null {
  if (!state) return null;
  return state.at != null && events.some((e) => e.kind === "compact" && e.t > state.at!) ? null : state.word;
}

/** The receipt for "interrupt and re-plan": the Esc went and the prompt is queued (one sentence, one toast). */
export function replanDoneToast(title: string): string {
  return `sent Esc to ${title} and the re-plan prompt goes next`;
}

/** Said when the socket is not open: Esc is a live key, so it is never queued and the prompt is not either. */
export function replanBlockedToast(title: string): string {
  return `no connection — Esc did not reach ${title}, and the re-plan prompt was not sent. Try again when the link is back.`;
}

/** The line under the button: what Esc does, and what it costs. */
export const REPLAN_NOTE =
  "Sends Esc, which stops the agent the session is waiting on, then queues a prompt asking the main agent to re-plan it narrower. Work that agent has not reported back is lost. An agent running in the background keeps going; the prompt asks the main agent to stop it.";

// The session's own budget, worded once (top-level) for this panel and the budget sheet.
export { budgetStateLine as budgetLine } from "../../budgetInput.ts";

// ── A conversation that should have compacted and did not (R-token-stats-016) ──

/** How far past the line counts: under one 400k window, full compactions ran at 341k to 381k
 *  (2026-12-24), so a few percent over the last one is ordinary. */
const COMPACT_OVERDUE_SLACK = 1.1;
/** A compaction runs BETWEEN two requests, so one reading past the line is ordinary and several are not. */
const COMPACT_OVERDUE_READINGS = 3;

export interface CompactOverdue {
  /** The window now. */
  tok: number;
  /** Where it should have compacted: the last full-window compaction, or the setting. */
  lineTok: number;
  from: "measured" | "setting";
}

/**
 * A conversation well past the size it compacts at that has NOT compacted, or null.
 *
 * On 2.1.358 one session compacted nine times at ~367k, then never again, and reached 881k with the
 * setting, the model and the version unchanged and nothing in the log. Every other detector reads a
 * compaction, so one that never comes was invisible.
 *
 * The line is the LARGER of the measured one and the setting: a window raised since the last
 * compaction is not overdue. The measured one counts only while the same model runs, because where
 * "auto" compacts differs by model. Anything unknown is null, never a guess.
 */
export function compactOverdue(doc: Pick<ContextSeriesDoc, "samples" | "events" | "autoCompactTok" | "autoCompactSet">): CompactOverdue | null {
  const { samples, events } = doc;
  const last = samples[samples.length - 1];
  if (!last) return null;
  const compactions = events.filter((e) => e.kind === "compact");
  const fired = doc.autoCompactTok == null ? undefined
    : compactions.filter((e) => e.trigger === "auto" && e.preTok === doc.autoCompactTok).pop();
  const before = fired && samples.filter((s) => s.t <= fired.t).pop();
  const measured = before && before.model === last.model ? doc.autoCompactTok : null;
  const set = doc.autoCompactSet?.tokens ?? null;
  const line = Math.max(measured ?? 0, set ?? 0);
  if (!(line > 0)) return null;
  // A compaction newer than the last reading: the window now is not known until the next request.
  if ((compactions[compactions.length - 1]?.t ?? -Infinity) > last.t) return null;
  // Counted since the CLI last compacted BY ITSELF: a manual one that leaves the window high must not
  // hide the card for three readings, which reads as fixed.
  const since = compactions.filter((e) => e.trigger !== "manual").pop()?.t ?? -Infinity;
  const isPast = (s: { t: number; tok: number }) => s.t > since && s.tok > line * COMPACT_OVERDUE_SLACK;
  if (!isPast(last) || samples.filter(isPast).length < COMPACT_OVERDUE_READINGS) return null;
  return measured != null ? { tok: last.tok, lineTok: measured, from: "measured" } : { tok: last.tok, lineTok: line, from: "setting" };
}

/** The card's words. `canCompact` false (a backend with no slash commands) leaves the tap out. */
export function compactOverdueWords(o: CompactOverdue, canCompact: boolean): { head: string; note: string } {
  const now = `the window is now ${fmtTokens(o.tok)}.`;
  // "Once more": on that session a manual /compact reused an hour-old summary and only fell 788k to 469k.
  const tap = canCompact ? " Tap /compact, and once more if the window stays high." : "";
  return o.from === "measured"
    ? { head: "auto-compact has stopped here", note: `It last ran at ${fmtTokens(o.lineTok)} and ${now}${tap} Auto-compact may stay off until you close and resume the session.` }
    : { head: "past the auto-compact setting", note: `The setting is ${formatTokenWindow(o.lineTok)} and ${now}${tap} Auto-compact may not run until you close and resume the session.` };
}
