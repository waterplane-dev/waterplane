/**
 * Which group an item is in: the one place that decides it. First match wins, in this order:
 * settled, moving now, a rule that comes back, waits for a person, and everything else goes by itself.
 */
import type { BlockReason, Intent, SessionInfo } from "@waterplane/shared";
import { hoursOpenFrom, intentPaused, ruleRecurs } from "@waterplane/shared";
import type { OutboxEntry } from "../outbox";
import { carriesWords, mayHaveRun, rowPhase, typedNotSent } from "../core/queue/phase.ts";
import type { WaitingGroup, WaitingInput, WaitingOutcome, WaitingPlace } from "./types.ts";

/** How long a failure asks for attention before it is history. */
export const RECENT_MS = 7 * 86_400_000;
/** An ordinary send is on the wire for a moment; only one that stays there is worth a line. */
export const IN_FLIGHT_MS = 10_000;

/** The groups that count as open, in screen order. */
export const OPEN_GROUPS: readonly Exclude<WaitingGroup, "finished">[] = ["notrun", "tap", "running", "self", "repeats"];

/** Who moves an item blocked for this reason: a person, or the desktop on its own. */
export const REASON_GROUP: Record<BlockReason, "tap" | "self"> = {
  gate: "tap",
  sessionGone: "tap",
  awaitingAnswer: "tap",
  auth: "tap",
  sessionBudget: "tap",
  offline: "self",
  budget: "self",
  sessionBusy: "self",
  limit: "self",
  net: "self",
  filesMissing: "self",
  notYet: "self",
  serial: "self",
  hostBusy: "self",
  noSlot: "self",
  localModel: "self",
};

/** A set time lifts these no more than waiting does: the desktop asks them before it looks at the clock. */
const NO_TIME_LIFTS: ReadonlySet<BlockReason> = new Set<BlockReason>(["gate", "sessionGone"]);

export interface Placed<G extends WaitingPlace = WaitingPlace> { group: G; outcome?: WaitingOutcome }
export const finished = (outcome: WaitingOutcome): Placed<"finished"> => ({ group: "finished", outcome });

export const isSettled = (i: Pick<Intent, "state">): boolean => i.state === "done" || i.state === "failed" || i.state === "canceled";

/** Failed: on the list for a week, unless the person put it away. */
export function failedAt(at: number, now: number, putAway: boolean): Placed<WaitingGroup> {
  return putAway || now - at >= RECENT_MS ? finished("notrun") : { group: "notrun" };
}

/** Held because starting by itself is switched off, also before the desktop has said so. */
export function autoOff(i: Pick<Intent, "auto" | "pinned">, auto: boolean | null | undefined): boolean {
  return auto === false && i.auto === true && !i.pinned;
}

/** An agent at work in that checkout: any item starting or running there, or a live session in mid-turn. */
export function busyInCheckout(cwd: string, intents: readonly Pick<Intent, "id" | "cwd" | "state">[], selfId: string, sessions: readonly Pick<SessionInfo, "cwd" | "running" | "turnActive">[] = []): boolean {
  return !!cwd && (intents.some((r) => r.id !== selfId && r.cwd === cwd && (r.state === "starting" || r.state === "running"))
    || sessions.some((s) => s.running && s.turnActive === true && s.cwd === cwd));
}

/** When its set time lets it start: outside the rule's run hours that is when they open, not the time itself. */
const startsAt = (i: Pick<Intent, "trigger" | "nextAt">): number | null =>
  i.trigger.kind === "at" && typeof i.nextAt === "number" ? hoursOpenFrom(i.trigger.rule, i.nextAt) ?? i.nextAt : null;

/** A start by a set time that is still ahead. */
export const timeAhead = (i: Pick<Intent, "trigger" | "nextAt">, now: number): number | null => {
  const at = startsAt(i);
  return at != null && at > now ? at : null;
};

/** Its start is later than its set time, because of the run hours. */
export const waitsForHours = (i: Pick<Intent, "trigger" | "nextAt">): boolean => (startsAt(i) ?? 0) > (i.nextAt ?? Infinity);

/** One piece of work the desktop holds. Not for a sweep at work: `sweep.ts`. `behindAway`: the item it comes after was
 *  put away before it ran, so nothing starts this one until that one is back. */
export function intentGroup(i: Intent, o: { now: number; putAway: boolean; auto?: boolean | null; behindAway?: boolean }): Placed<WaitingGroup> {
  if (i.state === "failed") return failedAt(i.settledAt ?? i.createdAt, o.now, o.putAway);
  if (i.state === "done") return finished("done");
  if (i.state === "canceled") return finished("calledoff");
  if (i.state === "starting" || i.state === "running") return { group: "running" };
  // Put away before it ran: the desktop will not start it, so it waits for nothing.
  if (i.archived) return finished("calledoff");
  if (i.trigger.kind === "at" && ruleRecurs(i.trigger.rule)) return { group: "repeats" };
  if (i.manual || intentPaused(i) || autoOff(i, o.auto) || o.behindAway) return { group: "tap" };
  const r = i.blockReason;
  if (r && NO_TIME_LIFTS.has(r)) return { group: "tap" };
  if (timeAhead(i, o.now) != null) return { group: "self" };
  // A reason a newer desktop added reads as "by itself": never a tap nobody can make sense of.
  return { group: (r && (REASON_GROUP as Partial<Record<string, "tap" | "self">>)[r]) ?? "self" };
}

/** The item a wordless operation is about: it is a tap on that item, never an item of its own. */
export function tapAbout(e: OutboxEntry): string | null {
  const op = e.mode === "op" && !carriesWords(e) ? e.op : undefined;
  return op && "id" in op && typeof op.id === "string" ? op.id : null;
}

/**
 * An entry of this phone's send queue; null = not shown. `filed` = put away here, `confirmed` = the
 * person said it did run.
 */
export function wordsGroup(e: OutboxEntry, o: { now: number; filed: boolean; confirmed: boolean }): Placed | null {
  if (o.confirmed) return finished("done");
  const phase = rowPhase(e, o.now);
  if (phase === "sending") return o.now - (e.sentAt ?? e.ts) > IN_FLIGHT_MS ? { group: "unsent" } : null;
  if (phase === "waiting" || phase === "retrying") return { group: "unsent" };
  // The desktop is still finding out, and types it again itself if it never ran: nothing for a person yet.
  if (phase === "confirming") return { group: "running" };
  if (typedNotSent(e)) return failedAt(e.failedAt ?? e.ts, o.now, o.filed);
  if (o.filed) return finished("notrun");
  return { group: mayHaveRun(e, o.now) ? "tap" : "unsent" };
}

/** Is "use up the week" set up: it repeats, was picked for this week, or is at work. */
export function paceSetUp(p: WaitingInput["pace"]): boolean {
  return !!p && p.available && (p.prefs.recurring || p.pickedThisWeek || p.running.length > 0);
}

/** The item this one comes after, when that was put away before it ran: the desktop starts neither until it is back. */
export function behindAway(i: Intent, intents: readonly Intent[] | undefined): Intent | undefined {
  const t = i.trigger;
  return t.kind === "after" ? intents?.find((x) => x.id === t.id && !!x.archived && (x.state === "queued" || x.state === "blocked")) : undefined;
}
