/**
 * The one list's shapes: what goes into `waitingItems` and what every screen reads out of it.
 * Types only, so no cycle can start here.
 */
import type { BacklogItem, FanoutRun, PeerJobLocalState, WeekBurnStatus } from "@waterplane/shared";
import type { ActivityInput, ActivityRow } from "../activity/activityTypes.ts";

/** The six groups, in the order the screen draws them. All but `finished` are "open". */
export type WaitingGroup = "notrun" | "tap" | "running" | "self" | "repeats" | "finished";

/** Where an item is: a group, or still on this phone (`unsent`, never counted as open). */
export type WaitingPlace = WaitingGroup | "unsent";

/** What the item IS, which decides its verbs. `words` = an entry of this phone's send queue. */
export type WaitingKind = "work" | "launch" | "rule" | "sweep" | "build" | "check" | "words" | "peer" | "pace";

/** A job sent to another desktop, as plain data: the peers feature hands its rows over, never a component. */
export interface WaitingPeerJob {
  peer: string;
  jobId: string;
  state: PeerJobLocalState;
  label?: string;
  /** When it was sent, and when this side saw it settle. */
  since: number;
  endedAt?: number;
  /** The asking repo's folder on this desktop. */
  cwd: string;
  /** The session that sent it; absent once it is gone. */
  sessionId?: string;
  asker?: string;
  /** The other desktop's sentence when it refused, failed or could not be reached. */
  detail?: string;
  /** Nothing more will happen to it. */
  closed?: boolean;
  /** Where its session is on the other desktop, when that is known. */
  peerSessionId?: string;
  peerBase?: string;
  /** Finished words for the item's page (`peerJobRowFacts`). */
  cost?: string | null;
  tokens?: string | null;
  costNote?: string | null;
}

export interface WaitingInput extends ActivityInput {
  /** The backlog's items by id: the typed name, and what the backlog predicates read. */
  backlog?: ReadonlyMap<string, BacklogItem>;
  peerJobs?: readonly WaitingPeerJob[];
  /** `GET /api/weekburn`; null = not read, so no item. */
  pace?: WeekBurnStatus | null;
  /** "Let items start by themselves"; null = not read, then only the desktop's own verdict speaks. */
  auto?: boolean | null;
  /** When the usage budget frees up, if the reading said (`BudgetVerdict.resumeAt`). */
  budgetUntil?: number | null;
  /** `core.world.cwdVisible`. Absent = every repo is shown. */
  cwdVisible?: (cwd: string) => boolean;
  /** Did the person hide that repo? What is not visible for another reason is outside the one repo the start page is set to. */
  cwdHidden?: (cwd: string) => boolean;
}

/** How a finished item ended: the three chips of Finished. */
export type WaitingOutcome = "done" | "calledoff" | "notrun";

/** What the verbs need to know about the world, read once per item so they take the item alone. */
export interface WaitingFacts {
  now: number;
  online: boolean;
  /** The session it runs in or is aimed at, and whether that one is still open. */
  sessionId: string | null;
  sessionOpen: boolean;
  /** That session sits on a question / is signed out / lost its connection. */
  question: boolean;
  signedOut: boolean;
  netStalled: boolean;
  /** This phone already holds a tap for it that the desktop has not had yet: start it, put it back in line, let it
   *  start by itself (`turn`), or a changed time or place (`change`, which stands in the way of nothing). */
  asked: "start" | "again" | "turn" | "change" | null;
  /** The desktop's no to the last tap on it, as its line says it; gone with the next tap. */
  refused: string | null;
  /** Only the switched-off setting holds it: it waits for a tap, or it is a repeating rule that does not run. */
  switchedOff: boolean;
  /** May a failed item go back in line: `closed` = not until it has another session. */
  again: "yes" | "closed" | "no";
  /** Its words may already have run: never offer to send them again. */
  mayHaveRun: boolean;
  /** Filed on this phone only (`activityDismiss.ts`), not put away on the desktop. */
  filedHere: boolean;
  /** An agent is at work in the checkout this would start a second one in. */
  busy?: boolean;
  /** The item it comes after, which was put away before it ran: that one has to come back first. */
  behindAway?: string;
  /** That session waits for a person: the row's button opens it (R-sessions-034). */
  holderAsks?: "answer" | "signin";
  /** The session it waits behind (`holderOffer`). */
  holder: { sessionId: string; itemId?: string; label: string } | null;
}

export interface WaitingItem {
  /** Unique over the whole list: the activity row's key, or `sweep:` / `peer:` / `pace`. */
  key: string;
  /** The id its messages carry. */
  id: string;
  kind: WaitingKind;
  group: WaitingPlace;
  /** Its repo's folder; null = none, or more than one. `repos` is every repo it counts for. */
  repo: string | null;
  repos: readonly string[];
  /** One line of text, not cut. */
  title: string;
  line: string;
  /** The line with nothing of the desktop's words cut out; set only where `line` had to cut them. */
  full?: string;
  createdAt: number;
  /** The latest thing that happened to it. */
  at: number;
  /** When it starts next, if a time is set and still ahead. */
  nextAt: number | null;
  /** Its place among those that go when something frees up (the desktop's run order). */
  order: number;
  /** Set exactly when `group` is `finished`. */
  outcome?: WaitingOutcome;
  /** It was put away by hand, whatever its outcome. */
  putAway: boolean;
  facts: WaitingFacts;
  /** Null for what the activity list has no row for: peer jobs, usage pace, a repeating sweep's run. */
  row: ActivityRow | null;
  backlog?: BacklogItem;
  run?: FanoutRun;
  peer?: WaitingPeerJob;
  pace?: WeekBurnStatus;
  /** Rows of the uploads its words name; they are part of this item. */
  files: readonly ActivityRow[];
}

export interface WaitingList {
  items: WaitingItem[];
  unsent: WaitingItem[];
  /** The items of repos the person hides, or outside the one the start page is set to: on no list and in no count, but there for what names one (a notification, a number, its repo's own page). */
  aside: WaitingItem[];
  /** Open items in repos the person hides. */
  hidden: number;
  /** Open items left out only because the start page is set to one repo. */
  elsewhere: number;
}
