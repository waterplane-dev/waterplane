/**
 * What may be done to a backlog item and how it is said, for whoever draws one: the one list (`waiting/`), the Send
 * sheet, the start page. One function per question, so a number and the items it opens are never two readings.
 *
 * The desktop decides for real; these are the same questions asked of what it sent. Pure: no DOM, no React.
 * `tools/backlogpins.test.mjs` pins the export list.
 */
import type { BacklogItem, SessionInfo } from "@waterplane/shared";
import { netStalledOf, typedName, waitedSessionName } from "@waterplane/shared";

/** The refusal with the link down: the backlog lives on the desktop, so nothing changed. Adding one still works. */
export const BL_OFFLINE = "no connection — the backlog lives on the desktop, so nothing here changed. Adding still queues.";

/** A rule as a sentence names it. */
export const scheduleRuleLabel = (name: string): string => `the schedule “${name}”`;

// ── What kind of ending ─────────────────────────────────────────────────────

/**
 * A CALLED OFF item is not one that FAILED. The wire keeps a cancelled one at `status: "failed"` for older phones, so
 * whatever means "this went wrong" asks here and never reads `status` raw.
 */
export const isFailedRow = (it: Pick<BacklogItem, "status" | "calledOff">): boolean => it.status === "failed" && !it.calledOff;

/** May it start once more? What a person or an assessment called off, yes; a draft its own agent withdrew, no: that
 *  agent posted the version that was meant to run. */
export const refireOffered = (it: Pick<BacklogItem, "status" | "calledOff">): boolean =>
  it.status === "done" || (it.status === "failed" && it.calledOff !== "agent");

/** The items "go through these" can form an opinion about. */
export const assessableInCut = (items: readonly Pick<BacklogItem, "id" | "status" | "archived" | "calledOff">[]): string[] =>
  items.filter((it) => !it.archived && (it.status === "queued" || isFailedRow(it))).map((it) => it.id);

// ── Run it again ────────────────────────────────────────────────────────────

export const RUN_AGAIN_LABEL = "run it again";

/**
 * May a failed one go back in line, words and place kept (`intent.requeue`)? The desktop accepts that only of what is
 * still failed, so a tap that arrives an hour late is either what the person meant or not applied at all.
 *
 * - `held-closed`: the session it names has ended. Nothing re-aims it, so it would wait for ever: say so, offer nothing.
 * - With a clock it needs another time, and one put away comes back first: `none`.
 */
export function runAgainState(it: Pick<BacklogItem, "status" | "at" | "archived" | "targetSessionId" | "calledOff">, liveSessionIds: ReadonlySet<string>): "offered" | "held-closed" | "none" {
  if (it.status !== "failed" || it.calledOff || it.at || it.archived) return "none";
  if (it.targetSessionId && !liveSessionIds.has(it.targetSessionId)) return "held-closed";
  return "offered";
}

// ── Another time for several ────────────────────────────────────────────────

/** Can it take another time? One edge for the boxes, the count on the button and what the tap sends. A failed one only
 *  when it had a time (else it is *run it again*), and never one that was called off. */
export function retimeEligible(it: BacklogItem): boolean {
  if (it.archived || it.status === "running" || it.status === "done") return false;
  return it.status !== "failed" || (!!it.at && !it.calledOff);
}

export const retimeToast = (n: number, when: string): string =>
  n === 1 ? `re-timed — the same row, now ${when}` : `re-timed ${n} — the same rows, now ${when}`;

/** …and when the new time is none: they leave everything that counts set times, so this says where they went and what holds them. */
export function retimeQueuedToast(n: number, when: string, repos: string[], heldUntil?: string | null): string {
  const head = n === 1 ? `re-timed — now ${when}` : `re-timed ${n} — now ${when}`;
  const where = repos.length === 1 ? ` in ${repos[0]}` : repos.length > 1 ? " in each repo" : "";
  const off = `. No set time: ${n === 1 ? "it goes" : "they go"} when something frees up${where}`;
  return `${head}${off}${heldUntil ? ` — waits for the budget until ${heldUntil}` : ""}.`;
}

/** Under the When editor, for a time that is none. */
export const retimeOffClockNote = (n: number): string => n === 1
  ? "No set time: it goes when its repo is free."
  : "No set time: they go when their repo is free, one after another.";

/** What the repo's chip says beyond its count when the BUDGET holds some of it; empty when nothing is held. */
export const queuedChipHeld = (n: number, held: number): string => held <= 0 ? "" : held >= n ? " · budget" : ` · ${held} budget`;

// ── Words on one item ───────────────────────────────────────────────────────

/** The label a person typed. Adding one fills `label` with the first 40 characters of its text, and that is no name. */
export const realLabel = (it: BacklogItem): string | null => typedName(it.label, it.text, 40);

/**
 * The way to the session an item waits behind (`holderSessionId`); null when it does not wait, or that one is gone. Is
 * the item running in there stuck on a lost connection, then the way on is THAT item (`itemId`, R-connection-024).
 */
export function holderOffer(
  it: Pick<BacklogItem, "status" | "holderSessionId">,
  sessions: readonly Pick<SessionInfo, "id" | "running" | "title" | "tabTitle" | "firstPrompt" | "prompt" | "awaitingInput" | "asking" | "netRetry">[],
  items: readonly Pick<BacklogItem, "id" | "status" | "sessionId">[] = [],
): { sessionId: string; label: string; itemId?: string } | null {
  const s = it.status === "queued" && it.holderSessionId ? sessions.find((x) => x.id === it.holderSessionId && x.running) : undefined;
  if (!s) return null;
  const stalled = items.find((x) => x.sessionId === s.id && netStalledOf({ state: x.status, sessionId: x.sessionId }, [s]));
  if (stalled) return { sessionId: s.id, itemId: stalled.id, label: "show the stalled item" };
  const raw = waitedSessionName(s) ?? "the session";
  const name = raw.length > 32 ? `${raw.slice(0, 31)}…` : raw;
  const asks = s.awaitingInput || s.asking || (s.prompt && s.prompt.kind !== "trust");
  return { sessionId: s.id, label: `${asks ? "answer in" : "open"} '${name}'` };
}
