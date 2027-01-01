import type { BlockReason, Intent, Lifecycle, SendBlockReason, SessionInfo } from "@waterplane/shared";
import type { OutboxEntry } from "../outbox";

/**
 * What can be done with words that are still on this phone. An id and not a handler: this module is pure, and the
 * caller knows which message each one sends. What the desktop holds gets its verbs from `waiting/verbs.ts`.
 */
export type ActivityActionId =
  | "sendNow"
  /** Park it until the agent has finished, or un-park it. */
  | "hold"
  /** Keep the words, change where they go. */
  | "retarget"
  | "edit"
  /** Rewrite it AND fix the files it names: a message naming a dead upload cannot go out again at all. */
  | "fix"
  /** Answer the question its session is sitting on. */
  | "answer"
  | "open"
  | "discard"
  /** A person, not the desktop's own check, says this one ran. */
  | "confirmDone";

export interface ActivityAction {
  id: ActivityActionId;
  label: string;
  /** Why it cannot be pressed, and the ONLY way to disable it: a control that is off says so in words. */
  disabledReason?: string;
}

/** The original object, so that a handler never looks it up again. */
export type ActivitySubject =
  /** Words this phone is still holding. */
  | { source: "queue"; entry: OutboxEntry }
  /** A durable row on the desktop. */
  | { source: "intent"; intent: Intent };

export interface ActivityRow {
  /** Unique across both sources: a launch's id IS the ackId of the create that asked for it. */
  key: string;
  /** The source's own id: ackId or intent id. */
  id: string;
  state: Lifecycle;
  /** Why it waits, in the shared words; null also when none of them is honest (a send between two tries). */
  blockReason: BlockReason | null;
  /** What it is: the words, clipped, or the name of the rule or build. */
  title: string;
  /** The words in full. Null when it has none (a build, a file, an answer). */
  fullText: string | null;
  /**
   * The text whose file mentions this row is about. Not `fullText`: an upload's words are the label `file · 1000….jpg`,
   * which names no path. Null when it can name no file at all.
   */
  attachText: string | null;
  /** The repo its words were written for. */
  cwd: string | null;
  sessionId: string | null;
  /** The last thing that happened to it. */
  at: number;
  createdAt: number;
  /** Words on this phone only; empty for what the desktop holds. */
  actions: ActivityAction[];
  subject: ActivitySubject;
  /** The rule that started this build run. Absent = none did, or it is gone; never guessed. */
  fromSchedule?: { id: string; name: string };
  /** When the person put this row away on this phone. A mark, never a delete. */
  dismissedAt?: number;
  /** When a person said this one ran, where the desktop could not tell. */
  confirmedDoneAt?: number;
}

/** `outbox.ts`'s rules, handed in: that module patches a browser global at load, so a pure one may not import it. */
export interface ActivityDeps {
  isEditableEntry: (e: OutboxEntry) => boolean;
  /** Is this the op that OPENS a session? */
  isCreateOp: (e: OutboxEntry) => boolean;
  /** Folder → the name a person reads. */
  repoName: (cwd: string) => string;
}

export interface ActivityInput {
  now: number;
  /** A socket is open. */
  online: boolean;
  deps: ActivityDeps;
  outbox?: readonly OutboxEntry[];
  /** ackId → what held it back, from `selectSendable().blocked`: said by the ladder that decided, never worked out twice. */
  queueBlocked?: ReadonlyMap<string, SendBlockReason>;
  /** Lanes whose session is gone, as the queue says: it waits for a session list from the CURRENT connection. */
  goneLanes?: ReadonlySet<string>;
  /** All deferred work the desktop holds. */
  intents?: readonly Intent[];
  sessions?: readonly SessionInfo[];
  /** Row key → when it was put away (`waiting/activityDismiss.ts`). */
  dismissed?: ReadonlyMap<string, number>;
  /** Row key → when a person said it ran (`waiting/activityDone.ts`). */
  confirmedDone?: ReadonlyMap<string, number>;
}
