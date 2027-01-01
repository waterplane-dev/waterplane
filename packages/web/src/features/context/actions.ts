/**
 * Every writer of the context feature's store, and the one thing it sends.
 */
import { replanPromptText, type RepoTarget, type SessionInfo } from "@waterplane/shared";
import { core, markCmd } from "../../sdk";
import { markSent } from "../../kit";
import { compactToast, contextFallbackToast, replanBlockedToast, replanDoneToast } from "./logic";
import { explainCostPrompt } from "../../explainCost";
import { compactSeen, ctxSid } from "./store";

/**
 * Open the context sheet for ONE session — the launcher row's cost tile.
 *
 * Deliberately no `attach`: the sheet reads its series by id over HTTP, so
 * the numbers on a row open without spawning or switching to anything, and
 * the list is still there behind the sheet when it closes. Tapping the rest
 * of the row is how you enter the conversation, and that is the larger half.
 */
export function openContextFor(s: Pick<SessionInfo, "id">): void {
  const c = core();
  c.say.track("action:session.context");
  ctxSid.set(s.id);
  c.nav.open("context");
}

/** Open the context sheet on the ATTACHED session — the header chip. */
export function openContext(): void {
  ctxSid.set(null);
  core().nav.open("context");
}

/**
 * `nav.openContext(id)`: a session by id, or (null) the sheet already open for another session, else the attached one.
 * Null with a non-attached session's sheet already open keeps ITS session (the tokens sheet's door closes
 * itself and must land back on the conversation it was reached from). An id nobody lists falls
 * back to the attached session AND says so.
 */
export function openContextById(id: string | null): void {
  const c = core();
  if (id === null && ctxSid.get() !== null) return; // a sheet for another session is open underneath
  const s = id ? c.world.sessions.find((x) => x.id === id) : undefined;
  if (s) { openContextFor(s); return; }
  openContext();
  if (id) c.say.toast(contextFallbackToast(c.world.active ? c.world.sessionRowTitle(c.world.active) : null));
}

export function closeContext(): void {
  ctxSid.set(null);
  core().nav.close("context");
}

/**
 * The door to the repo readings sheet's agents region, whose first card is what this repo and this
 * desktop WILL put in every turn, beside what this conversation's first request did carry. The context sheet is NOT
 * closed — Back returns to it.
 */
export function openSetupFromContext(repoId: string): void {
  const c = core();
  c.say.track("action:ctx.setup");
  c.nav.openSetup(repoId, { region: "agents" });
}

/** The door to the all-sessions token screen. The context sheet stays under it. */
export function openTokensFromContext(): void {
  const c = core();
  c.say.track("action:ctx.tokens");
  c.nav.open("tokens");
}

/** The sheet's fresh-session door: close it (dropping whose sheet it was) and
 *  open a new session in the subject's repo. */
export function freshFromContext(repo: RepoTarget): void {
  closeContext();
  core().nav.openRepo(repo);
}

/** A compaction of a large window takes minutes; the button comes back earlier when the chart shows one (`ContextSheet`). */
const COMPACT_SENT_MS = 5 * 60_000;
/** As long as the card can go on naming the agent that was just stopped. */
const REPLAN_SENT_MS = 3 * 60_000;
export const replanKey = (sessionId: string): string => `replan:${sessionId}`;

/**
 * The other door out of an expensive conversation, and the one the panel's own
 * ledger can put a figure on. Same durable path as the header chip
 * (`runHeaderCmd`) — the outbox and an ackId, never a bare socket write — but
 * aimed at SUBJECT, which is not necessarily the attached session: a launcher
 * row's cost tile opens this graph without attaching, and `/compact` typed
 * into the conversation behind the list is the one failure this button could
 * have. The sheet stays open, so the button itself says what became of it
 * (`useCmdState`): the effect lands in a session that may not even be on screen.
 */
export function compactSubject(subject: SessionInfo, newest?: number): void {
  const c = core();
  c.say.track("action:ctx.compact");
  if (!c.queue.submitInput(subject.id, subject.cwd, "/compact", "command")) return;
  markCmd(subject.id, "/compact", COMPACT_SENT_MS);
  compactSeen.set((m) => ({ ...m, [subject.id]: newest }));
  c.compose.pushHistory("/compact");
  c.say.toast(compactToast(c.conn.status === "open", c.world.sessionRowTitle(subject)));
}

/**
 * The third door: a NEW session in the subject's directory, started with a
 * prompt that explains what made the subject expensive and proposes fixes —
 * and implements none of them until asked. Through the launch core's
 * `startSessionWithPrompt`, so the create and its prompt are one durable op.
 * Returns false when there is no conversation id to point the prompt at (the
 * sheet shows that as a sentence, never a button that would guess).
 */
export function explainCostOf(subject: SessionInfo, title: string): boolean {
  const prompt = explainCostPrompt({ title, cwd: subject.cwd, claudeSessionId: subject.claudeSessionId, model: subject.model });
  if (!prompt) return false;
  const c = core();
  c.say.track("action:ctx.explainCost");
  closeContext();
  c.nav.startSessionWithPrompt(subject.cwd, `cost of ${title}`, [prompt]);
  return true;
}

/**
 * "Interrupt and re-plan" for a large running subagent: Esc now, then a prompt
 * through the queue (an ackId, the one send path) asking the main agent to
 * stop the agent if it is still going and re-spawn the rest narrower.
 *
 * The Esc is a live key: with the socket down it is refused in a sentence and
 * the prompt is NOT queued either, because a re-plan prompt without the
 * interrupt would land on a turn that is still running the expensive agent.
 * Aimed at SUBJECT, never the attached session. Nothing here runs by itself.
 */
export function replanSubject(subject: SessionInfo, title: string): void {
  const c = core();
  c.say.track("action:ctx.replan");
  const sp = subject.contextSpark;
  const sent = c.conn.liveSend({ t: "session.input", id: subject.id, data: "\x1b" }, replanDoneToast(title), replanBlockedToast(title));
  if (!sent) return;
  if (c.queue.submitInput(subject.id, subject.cwd, replanPromptText(sp?.liveAgentTok ?? 0, sp?.liveAgentType), "prompt")) markSent(replanKey(subject.id), REPLAN_SENT_MS);
}
