/**
 * The one line under an item's title: why it stands where it does, or when it goes. Short and plain,
 * no word this list does not use elsewhere, and no number or cause nobody reported.
 */
import type { BlockReason, Intent, SessionInfo } from "@waterplane/shared";
import {
  blockOf, clockText, describeHours, intentPaused, isAgentPosted, netStalledOf, peerOfOrigin, proposerOf,
  sessionWaits, shellsSummary, waitedSessionName,
} from "@waterplane/shared";
import type { ActivityRow } from "../activity/activityTypes.ts";
import { hostSaidNotRun, mayHaveRun, rowPhase, typedNotSent } from "../core/queue/phase.ts";
import type { OutboxEntry } from "../outbox";
import { autoOff, behindAway, timeAhead, waitsForHours } from "./group.ts";
import { ago, since, when } from "./times.ts";
import { cadence } from "./cadence.ts";
import type { WaitingFacts, WaitingGroup, WaitingInput, WaitingOutcome, WaitingPlace } from "./types.ts";
import { holderStuck } from "./hold.ts";
import { cut, endNotSeen, localWhy, saidNothing, whyNot } from "./whyNot.ts";

/** What each group is called, everywhere it is named. */
export const GROUP_NAME: Record<WaitingGroup, string> = {
  notrun: "Did not run", tap: "Waits for your tap", running: "Running",
  self: "Starts by itself", repeats: "Repeats", finished: "Finished",
};
// closed: keyed by this folder's own `WaitingOutcome`, which never crosses the wire
export const OUTCOME_NAME: Record<WaitingOutcome, string> = { done: "done", calledoff: "called off", notrun: "did not run" };

export const NAME_MAX = 32;
export const quoted = (name: string): string => `‘${cut(name, NAME_MAX)}’`;

export interface LineWorld {
  now: number;
  input: WaitingInput;
  repoName: (cwd: string) => string;
}

const sessionOf = (w: LineWorld, id: string | null | undefined): SessionInfo | undefined => id ? w.input.sessions?.find((s) => s.id === id) : undefined;

/** The session in a sentence; "its session" when nothing names it. */
function sessionWords(s: SessionInfo | undefined): string {
  const name = s ? waitedSessionName(s) : undefined;
  return name ? quoted(name) : "its session";
}

/** It would start by itself, were that not switched off: known here before the desktop has said so. */
export const heldOff = (i: Intent, auto: boolean | null | undefined): boolean => autoOff(i, auto) || i.blockReason === "gate";

/** The session an item that has not started is about: the one the desktop blames, else the one it is aimed at. */
export const aimedAt = (i: Intent): string | null => i.blockSessionId ?? (i.target.kind === "session" ? i.target.sessionId : null);

// ── Waits for your tap ──────────────────────────────────────────────────────

function tapLine(i: Intent, w: LineWorld): string {
  const s = sessionOf(w, aimedAt(i));
  if (i.manual) {
    const by = proposerOf(i.origin);
    if (by) return `suggested by ${cut(by, NAME_MAX)}`;
    const est = i.estimate?.split("·")[0]?.trim();
    const worth = [i.value ? `${i.value} value` : "", est ?? ""].filter(Boolean).join(", ");
    return (!i.rescued && worth) || addedLine(i, w.now);
  }
  if (intentPaused(i)) return "paused";
  const first = behindAway(i, w.input.intents);
  if (first) return `waits for ${quoted((i.trigger.kind === "after" && i.trigger.title) || first.headline || first.label || first.title || "another item")}, which was put away`;
  // While the switch is known to be off, the band above says so once; a row says only what is its own.
  if (heldOff(i, w.input.auto)) return w.input.auto === false ? ownLine(i, w) : "starting by itself is switched off";
  switch (i.blockReason) {
    case "sessionGone": return "its session was closed";
    case "awaitingAnswer": return `${sessionWords(s)} waits for your answer`;
    case "auth": return `${sessionWords(s)} is signed out`;
    case "sessionBudget": return "its session's budget is used up";
    default: return addedLine(i, w.now);
  }
}

function ownLine(i: Intent, w: LineWorld): string {
  const at = timeAhead(i, w.now);
  return at != null ? `set for ${when(at, w.now)}, will not start then` : addedLine(i, w.now);
}

function addedLine(i: Intent, now: number): string {
  if (i.rescued) return `rescued ${ago(i.rescued.at, now)}`;
  const peer = peerOfOrigin(i.origin);
  const by = peer ? ` from ${cut(peer, NAME_MAX)}` : isAgentPosted(i) ? " by an agent" : "";
  return `added${by} ${ago(i.createdAt, now)}`;
}

// ── Starts by itself ────────────────────────────────────────────────────────

/** When what it waits for is over, per reason. Null = the reason alone says nothing; look at the trigger. */
function reasonLine(r: BlockReason | undefined, i: Intent, w: LineWorld): string | null {
  const s = sessionOf(w, aimedAt(i));
  switch (r) {
    case "serial": {
      const stuck = holderStuck(i, w.input.sessions);
      if (!stuck) return `when ${w.repoName(i.cwd)} is free`;
      const holder = sessionWords(sessionOf(w, i.blockSessionId));
      return stuck === "net" ? "behind a stalled item: connection lost" : `${holder} waits for your ${stuck === "answer" ? "answer" : "sign-in"} first`;
    }
    case "sessionBusy": return `when ${sessionWords(s)} is free`;
    // These four put an item under "Waits for your tap"; a rule stays under "Repeats", so its line says them here.
    case "sessionGone": return "its session was closed";
    case "awaitingAnswer": return `${sessionWords(s)} waits for your answer`;
    case "auth": return `${sessionWords(s)} is signed out`;
    case "sessionBudget": return "its session's budget is used up";
    case "limit": {
      const at = s?.limit?.resetAt;
      return `when the usage limit resets${at && at > w.now ? `, ${when(at, w.now)}` : ""}`;
    }
    case "budget": {
      const at = w.input.budgetUntil;
      return `over the usage budget${at && at > w.now ? ` until ${when(at, w.now)}` : ""}`;
    }
    case "filesMissing": return "when its files have arrived";
    case "localModel": return localWhy(i.blockDetail) ?? "when the local model is free";
    case "net": return `when the connection of ${sessionWords(s)} is back`;
    case "hostBusy": return "when nothing else is running";
    case "noSlot": return "when a place is free";
    case "offline": return "when the desktop is back";
    default: return null;
  }
}

function triggerLine(i: Intent, w: LineWorld): string {
  const t = i.trigger;
  if (t.kind === "after") return t.title ? `after ${quoted(t.title)}` : "after another item";
  if (t.kind === "files") return "when its files have arrived";
  if (t.kind === "budget") return "when the usage budget allows it";
  if (t.kind === "at") {
    if (t.rule.kind === "window" && i.nextAt == null) return "waits for the first usage reading";
    const hours = describeHours(t.rule);
    return hours ? `between ${hours.replace("–", " and ")}` : "as soon as it can";
  }
  if (i.target.kind === "session") return `when ${sessionWords(sessionOf(w, i.target.sessionId))} is free`;
  return i.target.kind === "repo" && i.payload.kind === "prompt" ? `when ${w.repoName(i.cwd)} is free` : "as soon as it can";
}

/** A start time, and why it is later than the one that was set. */
const startWords = (at: number, i: Intent, w: LineWorld): string => `${when(at, w.now)}${waitsForHours(i) ? ", when its hours open" : ""}`;

export function selfLine(i: Intent, w: LineWorld): string {
  const at = timeAhead(i, w.now);
  return at != null ? startWords(at, i, w) : reasonLine(i.blockReason, i, w) ?? triggerLine(i, w);
}

// ── Repeats ─────────────────────────────────────────────────────────────────

function repeatsLine(i: Intent, w: LineWorld): string {
  if (i.trigger.kind !== "at") return selfLine(i, w);
  if (intentPaused(i)) return "paused";
  const often = cadence(i.trigger.rule);
  // Before the next time: switched off, the desktop does not run it then.
  if (heldOff(i, w.input.auto)) return `starting by itself is switched off, ${often}`;
  const at = timeAhead(i, w.now);
  if (at != null) return `next ${startWords(at, i, w)}, ${often}`;
  return `${selfLine(i, w)}, ${often}`;
}

// ── Running ─────────────────────────────────────────────────────────────────

/** A quiet session whose helpers still work; the same edge as `attention.ts`. */
function inBackground(s: SessionInfo, now: number): boolean {
  if (!s.idle) return false;
  if (s.agents?.length) return true;
  return s.shellList ? shellsSummary(s.shellList, now).working > 0 : !!s.shells;
}

function runningLine(i: Pick<Intent, "state" | "sessionId" | "startedAt">, w: LineWorld): string {
  const s = sessionOf(w, i.sessionId);
  if (s) {
    if (netStalledOf({ state: i.state, sessionId: s.id }, [s])) return "connection lost, all tries used";
    if (s.netRetry) return "connection lost, trying again";
    const b = blockOf(s);
    // Once signed in again the block's own words say where it stands ("signed in again — continue?").
    if (b?.kind === "auth") return b.phase !== "needsYou" && b.detail ? b.detail : `${sessionWords(s)} is signed out`;
    if (b?.kind === "spend") return `${sessionWords(s)} is out of credit`;
    if (b?.kind === "limit") return b.resetAt && b.resetAt > w.now ? `waits for the usage limit, until ${when(b.resetAt, w.now)}` : "waits for the usage limit";
    if (sessionWaits(s)) return "waits for your answer";
    if (inBackground(s, w.now)) return "waits for its background work";
  }
  if (i.state === "starting" || !i.startedAt) return "starting now";
  return `since ${since(i.startedAt, w.now)}`;
}

// ── Settled ─────────────────────────────────────────────────────────────────

export function finishedLine(outcome: WaitingOutcome, at: number, now: number): string {
  return `${OUTCOME_NAME[outcome]} ${ago(at, now)}`;
}

export const notRunLine = (detail: string | null | undefined, at: number, now: number): string => `${whyNot(detail)}, ${ago(at, now)}`;

// ── One door per source ─────────────────────────────────────────────────────

/** A tap on an item that is still on this phone, said on the item: it is not one more thing that waits. */
export const ASKED_LINE: Record<NonNullable<WaitingFacts["asked"]>, string> = {
  start: "starts when the desktop is back",
  again: "goes back in line when the desktop is back",
  turn: "starts by itself once the desktop is back",
  change: "your change goes out when the desktop is back",
};

/** The same once that tap has failed: what the desktop said, or that it never got there. */
export const refusedLine = (e: OutboxEntry, max = 50): string =>
  hostSaidNotRun(e) ? `the desktop said no: ${cut(e.reason ?? "no reason given", max)}` : "your tap did not reach the desktop";

export function intentLine(i: Intent, p: { group: WaitingGroup; outcome?: WaitingOutcome }, w: LineWorld): string {
  // closed: `WaitingGroup` is this folder's own
  switch (p.group) {
    case "finished":
      return i.archived && !i.settledAt ? `put away before it ran, added ${ago(i.createdAt, w.now)}`
        : `${finishedLine(p.outcome ?? "done", i.settledAt ?? i.createdAt, w.now)}${i.state === "done" && endNotSeen(i.result?.detail) ? ", its end was not seen" : ""}`;
    case "notrun": return notRunLine(i.result?.detail, i.settledAt ?? i.createdAt, w.now);
    case "running": return runningLine(i, w);
    case "repeats": return repeatsLine(i, w);
    case "tap": return tapLine(i, w);
    case "self": return selfLine(i, w);
  }
}

/** An entry of the send queue. `row.blockReason` is the flusher's own verdict, in the shared words. `whole`: the
 *  desktop's own words are not cut, for the page that has room for them. */
export function wordsLine(row: ActivityRow, group: WaitingPlace, outcome: WaitingOutcome | undefined, w: LineWorld, whole = false): string {
  if (row.subject.source !== "queue") return "";
  const e = row.subject.entry, theirs = (text: string, max: number) => cut(text, whole ? Infinity : max);
  if (group === "running") return "typed in, the desktop is checking that it runs";
  if (group === "finished") return finishedLine(outcome ?? "notrun", row.confirmedDoneAt ?? row.at, w.now);
  if (mayHaveRun(e, w.now)) return typedNotSent(e) ? `typed in, but never sent, ${ago(row.at, w.now)}` : "may have run already, look in its session";
  if (e.status === "failed") {
    return rowPhase(e, w.now) === "failed-final" ? `the desktop said no: ${theirs(e.reason ?? "no reason given", 50)}` : `could not be sent, ${ago(row.at, w.now)}`;
  }
  if (e.status === "pending") return "on its way";
  const s = sessionOf(w, e.sessionId);
  // R-queue-029: refused and waiting to try again, in the desktop's own words.
  if (e.status === "queued" && e.retryAt && e.retryAt > w.now && e.waitReason && !saidNothing(e.waitReason) && row.blockReason !== "offline") {
    return `the desktop said: ${theirs(e.waitReason, 60)}, trying again at ${clockText(e.retryAt)}`;
  }
  switch (row.blockReason) {
    case "offline": return "goes out when the desktop is back";
    case "sessionGone": return "its session was closed";
    case "awaitingAnswer": return `${sessionWords(s)} waits for your answer`;
    case "auth": return `${sessionWords(s)} is signed out`;
    case "filesMissing": return "the picture it names was not sent";
    case "sessionBudget": return "its session's budget is used up";
    case "limit": return s?.limit?.resetAt && s.limit.resetAt > w.now ? `when the usage limit resets, ${when(s.limit.resetAt, w.now)}` : "when the usage limit resets";
    case "net": return `when the connection of ${sessionWords(s)} is back`;
    case "budget": return "over the usage budget";
    case "serial": return `when ${w.repoName(e.cwd)} is free`;
    case "sessionBusy": return e.pendingCreate ? "when its session has opened" : `when ${sessionWords(s)} is free`;
    default: return e.retryAt && e.retryAt > w.now ? `trying again at ${clockText(e.retryAt)}` : "goes out next";
  }
}
