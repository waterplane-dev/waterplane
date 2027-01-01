import { sessionWall, type BlockReason, type Lifecycle, type SendBlockReason } from "@waterplane/shared";
import { CONFIRMING_WHY } from "../sendConfirm.ts";
import { isFailedPhase, isUnconfirmed, rowPhase } from "../core/queue/phase.ts";
import { opensInSheet } from "../core/queue/outboxEntry.ts";
import { laneStateOf } from "../core/queue/serialStates.ts";
import type { OutboxEntry } from "../outbox";
import { isRelayedLive, isRelayedStuck, RELAYED_REMOVE_LABEL, relayedWhy } from "../relayedRow.ts";
import { act, clip, entryProse, queueRowKey } from "./activityPieces.ts";
import type { ActivityAction, ActivityDeps, ActivityInput, ActivityRow } from "./activityTypes.ts";

/**
 * The queue's own block reasons onto the shared ones. Most are one shape, "the lane in front of you is taken", which is
 * `sessionBusy` there. `backoff` maps to nothing, on purpose: a send between two tries is not blocked on the account,
 * the session or a switch, and naming it as the nearest neighbour would claim that it is.
 */
const QUEUE_BLOCK: Record<SendBlockReason, BlockReason | null> = {
  gate: "gate",
  budget: "budget",
  sessionBudget: "sessionBudget",
  sessionGone: "sessionGone",
  serial: "serial",
  held: "sessionBusy",
  lane: "sessionBusy",
  inflight: "sessionBusy",
  pendingCreate: "sessionBusy",
  backoff: null, uploadFailed: "filesMissing",
};

/** Why "try again" is not the move, per recorded verdict (none = it is). */
const STUCK_WHY: Record<NonNullable<OutboxEntry["failState"]>, string | undefined> = {
  unconfirmed: "it was typed into the session and the desktop could not read the screen back — it may have run. Sending it again could run it twice: open the session and look, or rewrite it to send a fresh copy.",
  unsubmitted: "the words are already sitting in that session's composer — open it and press Return. Sending again would leave two copies.",
  stale: "the desktop refused this one because the question it answers is gone, and it remembers refusing it — a re-send is answered with the same no. Answer the question that is up now.",
  refused: "the desktop answered no and remembers it, so this exact message can only be refused again — rewrite it to send it as a new one.",
  other: undefined,
};

/** `STUCK_WHY` sentences saying "rewrite it": false on a stuck relayed row (`relayedWhy` instead). */
const TELLS_REWRITE: Partial<Record<NonNullable<OutboxEntry["failState"]>, true>> = { unconfirmed: true, refused: true };

type Kind = "prompt" | "answer" | "upload" | "action";
function queueKind(e: OutboxEntry, deps: ActivityDeps): Kind {
  if (e.answer) return "answer";
  if (e.mode === "upload") return "upload";
  if (e.mode === "op") return deps.isCreateOp(e) ? "prompt" : "action";
  return "prompt";
}

/** Why it waits, for a queued one: null when nothing holds it, `""` when something does that none of the shared words names. */
function heldBy(e: OutboxEntry, input: ActivityInput): BlockReason | "" | null {
  // Not a failure, and it does not expire: it has not reached the desktop at all.
  if (!input.online) return "offline";
  if ((e.mode ?? "input") === "input" && input.goneLanes?.has(e.sessionId)) return "sessionGone";
  const blocked = input.queueBlocked?.get(e.ackId);
  if (!blocked) return null;
  if (blocked === "held") {
    // One boolean covers several situations (mid-turn, a question, a limit, signed out, the net retry), and most of
    // them never clear on their own, so which one it is gets said.
    const s = input.sessions?.find((x) => x.id === e.sessionId);
    const wall = s ? sessionWall({ ...laneStateOf(s), turnActive: undefined }) : null;
    if (wall === "limit" || wall === "auth" || wall === "net") return wall;
    if (s?.awaitingInput || (s?.prompt && s.prompt.kind !== "trust")) return "awaitingAnswer";
  }
  return QUEUE_BLOCK[blocked] ?? "";
}

const LOCKED = "already on its way";

/** What can be done with the words, each with the reason when it cannot. */
function wordActions(e: OutboxEntry, kind: Kind, o: { confirming: boolean; needsAnswer: boolean; gone: boolean; online: boolean; deps: ActivityDeps }): ActivityAction[] {
  const { confirming, online, deps } = o;
  // Rewriting a FAILED one retires it and posts a fresh ackId (`retireSendSource`), which is the way out of a verdict
  // the desktop remembers. Never for a row the background link wrote that nobody said never ran: that would be a new
  // ackId for words that may have run.
  const editable = !isRelayedLive(e) && opensInSheet(e) && (deps.isEditableEntry(e) || (e.status === "failed" && kind === "prompt"));
  const parked = e.mode === "upload" || e.mode === "op" || !!e.answer;
  const locked = e.status === "pending" ? LOCKED : undefined;
  // "Try again" sends the SAME ackId, and the desktop answers a known one with the verdict it recorded and types
  // nothing. So where it remembers a verdict the tap could only bring that same no; and for `unconfirmed` and
  // `unsubmitted` the words MAY be in the session already, which is how a prompt runs twice.
  const stuckSend = e.status !== "failed" ? undefined
    : confirming ? CONFIRMING_WHY
    : e.failState ? (isRelayedStuck(e) && TELLS_REWRITE[e.failState] ? relayedWhy(e) : STUCK_WHY[e.failState])
    : undefined;
  const out: ActivityAction[] = [
    // Sending into an open question box answers the box with your prompt, so this comes first.
    ...(o.needsAnswer ? [act("answer", "answer the question")] : []),
    // A failed one may be tapped without the link: reviving it puts it back in this phone's queue.
    act("sendNow", e.status === "failed" ? "try again" : "send now",
      locked ?? stuckSend ?? (!online && e.status !== "failed" ? "no connection yet — it goes out when the link is back" : undefined)),
    act("hold", e.holdUntilIdle ? "send without waiting" : "wait for the agent",
      locked ?? (parked ? "this one is an action or a file, not text — there is no turn to wait for" : undefined)),
    act("retarget", "aim it elsewhere", locked
      ?? (e.answer ? "an answer names one question box in one session — it cannot go anywhere else"
        : e.mode === "upload" ? "a file goes to the repo inbox its path names"
        : e.mode === "op" ? "this one is an action — its payload already names its own subject"
        : undefined)),
    act("edit", "rewrite it", editable ? undefined : locked
      ?? (isRelayedLive(e) ? relayedWhy(e)
        : e.answer ? "an answer is the option you tapped, not text"
        : e.mode === "upload" ? "a file has no words to rewrite"
        : "this one is an action, not text")),
    act("fix", "fix its files & send", !opensInSheet(e) ? "there are no words on this row to rewrite" : isRelayedLive(e) ? relayedWhy(e) : undefined),
    // Only for the one verdict it answers: typed in, and the screen could not be read back.
    ...(isUnconfirmed(e) ? [act("confirmDone", "save as done", confirming ? CONFIRMING_WHY : locked)] : []),
    // A stuck one of the background link gets no receipt: this is its way out, asked first (`removeRelayedStuck`).
    act("discard", isRelayedStuck(e) ? RELAYED_REMOVE_LABEL : "discard", locked ?? (isRelayedLive(e) && !isRelayedStuck(e) ? relayedWhy(e) : undefined)),
  ];
  if (e.sessionId && !e.sessionId.startsWith("create:")) out.push(act("open", "open the session", o.gone ? "that session is gone" : undefined));
  return out;
}

/** One entry of this phone's send queue. */
export function queueRow(e: OutboxEntry, input: ActivityInput): ActivityRow {
  const { deps, now, online } = input;
  const kind = queueKind(e, deps);
  const phase = rowPhase(e, now);
  // `pending` is `starting`: the bytes are on the wire, the turn has not begun. What the desktop is still asking about
  // is `running`, never a failure: calling it one offers "try again", the one tap that can run a prompt twice.
  const confirming = phase === "confirming";
  const held = e.status === "queued" ? heldBy(e, input) : null;
  const state: Lifecycle = confirming ? "running" : phase === "sending" ? "starting" : isFailedPhase(phase) ? "failed" : held != null ? "blocked" : "queued";
  const prose = entryProse(e);
  const words = kind === "upload" || kind === "answer" ? null : prose;
  return {
    key: queueRowKey(e.ackId), id: e.ackId, state, blockReason: held || null,
    title: clip(kind === "answer" && e.answer ? `${e.answer.label} — ${e.answer.question}` : prose),
    fullText: words,
    // An upload's words are a label, not a path; the path is on its `upload`.
    attachText: kind === "upload" ? e.upload?.relPath ?? null : words || null,
    cwd: e.cwd || null, sessionId: e.sessionId.startsWith("create:") ? null : e.sessionId,
    at: e.failedAt ?? e.sentAt ?? e.ts, createdAt: e.ts,
    actions: wordActions(e, kind, { confirming, needsAnswer: held === "awaitingAnswer", online, deps, gone: (e.mode ?? "input") === "input" && !!input.goneLanes?.has(e.sessionId) }),
    subject: { source: "queue", entry: e },
  };
}
