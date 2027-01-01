/**
 * What a person can do about an item: the one button on its row, and everything on its page.
 *
 * Nothing here sends anything. Which message (or door) each id ends in; `durable` = kept for later
 * when the desktop is away, everything else with a message needs the link:
 *
 *   start       intent.run {id}                      durable   activity/actions.ts `runNow`/`sendNow`
 *   inTurn      intent.update {id, patch:{manual:false}}  durable   lets its turn or its time start it
 *   again       intent.requeue {id, failedAt}        durable   BacklogSheet `runAgain`; failedAt = settledAt
 *   redo        backlog.fire {id}                              BacklogSheet `onFire`
 *   edit        nav.openSend(seedFromIntent); a build rule: nav.openBuild   actions.ts `edit`
 *   retarget    intent.retarget, or retargetQueued for words   actions.ts `retarget`
 *   dropTime    intent.update {id, patch:{trigger:{kind:"idle"}}}  BacklogSheet `onDropClock`
 *   letPast     intent.waive {id, rung:"budget", on:true}      BacklogSheet; holdBudget = on:false
 *   first       backlog.reorder {ids}                          BacklogSheet `onReorder`, this id in front
 *   check       backlog.check {id}                             BacklogSheet `onCheck`
 *   validate    backlog.validate {id}                          BacklogSheet `onValidate`
 *   continue    backlog.continue {id}                          BacklogSheet `onContinue`
 *   done        backlog.done {id}                              BacklogSheet `onDone`
 *   stop        build.cancel {runId}                           actions.ts `cancel` on a live build
 *   callOff     intent.cancel {id}                             actions.ts `cancel` on a parked opening
 *   remove      backlog.remove {id}; a rule: schedule.remove {id}   BacklogSheet `onRemove`, actions.ts
 *   putAway     backlog.archive {id, archived:true}            BacklogSheet `onArchive`
 *   bringBack   backlog.archive {archived:false}
 *                                                              or `fileHere` / `bringBack` for words of this phone
 *   bringFirst  the same, on the item this one comes after (`facts.behindAway`)
 *   pause       schedule.setEnabled {id, enabled:false}        resume = enabled:true
 *   skipNext    schedule.skipNext {id}                         features/schedule
 *   answer      nav.open("questions")                          actions.ts `answer`
 *   signin      nav.attach(facts.sessionId), its sign-in bar
 *   open        nav.attach(facts.sessionId)                    actions.ts `open`
 *   holder      nav.attach(facts.holder), or the item `holder.itemId`
 *   retryNet    session.netRetryNow {id: facts.sessionId}      netRetryCfg.ts
 *   download    startDownload(artifacts), no message           actions.ts `download`
 *   openRule    nav.openScheduleCut([row.fromSchedule.id])     actions.ts `openSchedule`
 *   openBuild   nav.openBuild(repo); a finished build cannot be run by its id (requeue.ts `runNow`)
 *   followUp    nav.open("fanout")                             actions.ts `sendNow` on a sweep
 *   openPace    nav.open("weekburn")
 *   openPeer    its session on the other desktop               features/peers
 *   sendNow, hold, fix, confirmDone, discard                   the queue's own verbs, actions.ts "queue"
 */
import type { Intent } from "@waterplane/shared";
import { budgetWaived, intentPaused, isAgentWithdrawn, isProposed, ruleRecurs } from "@waterplane/shared";
import { refireOffered, retimeEligible } from "../backlogFilter.ts";
import { isSettled } from "./group.ts";
import type { WaitingItem } from "./types.ts";
import { LINK, answer, primary, verb, type Extra, type WaitingVerb } from "./verbKit.ts";
import { wordsButton, wordsVerbs } from "./wordsVerbs.ts";

export const NO_LINK = "The desktop is not connected.";

const intentOf = (it: WaitingItem): Intent | null => (it.row?.subject.source === "intent" ? it.row.subject.intent : null);

/** A second tap on start would only do it twice; a change on its way stands in the way of nothing. */
const tapped = (it: WaitingItem): boolean => !!it.facts.asked && it.facts.asked !== "change";
const TAPPED = "You tapped it already; it goes out when the desktop is back.";

/** A verb that is lost without the desktop says so; a reason of its own goes first. */
const withLink = (v: WaitingVerb, online: boolean): WaitingVerb =>
  v.needsLink && !online && !v.blocked ? { ...v, blocked: NO_LINK } : v;

/** Asked on the button: a second agent would work in the same files as the first. */
export const BUSY_ASK = "Another agent is working in this checkout. Start a second one beside it?";
const beside = (it: WaitingItem): Extra => (it.facts.busy ? { confirm: BUSY_ASK } : {});

const open = (x: Extra = {}) => verb("open", "open the session", x);
const signin = verb("signin", "sign in", { tone: "primary" });
/** The item it comes after was put away: nothing starts this one until that one is back. */
const bringFirst = verb("bringFirst", "bring it back", { ...LINK, tone: "primary" });
const retarget = (x: Extra = {}) => verb("retarget", "choose a session", { ...LINK, ...x });

/** May it go again, and how: in its turn (work), or right away (a build, a rule, an opening). */
function againVerb(it: WaitingItem): WaitingVerb | null {
  if (it.facts.mayHaveRun || it.facts.again !== "yes") return null;
  return it.kind === "work" ? verb("again", "again", { tone: "primary" }) : verb("start", "again", { tone: "primary", again: true, ...beside(it) });
}

// ── The one button ──────────────────────────────────────────────────────────

function tapButton(it: WaitingItem): WaitingVerb | null {
  const { facts } = it;
  if (it.kind === "words") return facts.sessionOpen ? verb("open", "open", { tone: "primary" }) : null;
  if (tapped(it)) return null;
  if (facts.question) return answer;
  if (facts.signedOut) return facts.sessionOpen ? signin : null;
  const i = intentOf(it);
  // A sweep's head is over once its repos have their own items: those cannot be started from it.
  if (!i || isSettled(i)) return null;
  if (it.facts.behindAway) return bringFirst;
  if (needsSession(it, i)) return retarget({ tone: "primary" });
  if (!i.manual && i.blockReason === "sessionBudget" && facts.sessionOpen) return verb("open", "open", { tone: "primary" });
  return verb("start", "start", { tone: "primary", ...beside(it) });
}

/** A rule that is due and held by its session: the way out. */
function heldRuleButton(it: WaitingItem): WaitingVerb | null {
  const { facts } = it;
  if (it.kind !== "rule" || tapped(it)) return null;
  if (facts.question) return facts.sessionOpen ? answer : null;
  if (facts.signedOut) return facts.sessionOpen ? signin : null;
  const i = intentOf(it);
  if (!i || it.nextAt != null || i.manual || intentPaused(i)) return null;
  if (needsSession(it, i)) return retarget({ tone: "primary" });
  return i.blockReason === "sessionBudget" && facts.sessionOpen ? verb("open", "open", { tone: "primary" }) : null;
}

/** The one button on the row, or none: then the tap on the row itself opens its page. */
export function rowVerb(it: WaitingItem): WaitingVerb | null {
  const v = ((): WaitingVerb | null => {
    switch (it.group) {
      case "tap": return tapButton(it);
      case "unsent": return wordsButton(it);
      case "running": return it.facts.signedOut ? (it.facts.sessionOpen ? signin : null) : it.facts.question ? answer
        : it.facts.netStalled ? verb("retryNet", "try again now", { ...LINK, tone: "primary" }) : null;
      case "self": return it.facts.holderAsks && it.facts.holder ? verb("holder", it.facts.holder.label, { tone: "primary" }) : null;
      case "repeats": return heldRuleButton(it);
      case "notrun":
        if (tapped(it)) return null;
        if (it.facts.mayHaveRun) return it.facts.sessionOpen ? verb("open", "open", { tone: "primary" }) : null;
        // It would open without its files: said in full on the page, never behind a bare "again".
        return it.kind === "launch" && intentOf(it)?.missing?.length ? null : againVerb(it);
      default: return null;
    }
  })();
  return v && withLink(v, it.facts.online);
}

// ── The page ────────────────────────────────────────────────────────────────

const REMOVE = { ...LINK, tone: "danger" } as const;
const remove = (what: string) => verb("remove", "remove", { ...REMOVE, confirm: `Remove ${what} for good?` });
const away = (it: WaitingItem): WaitingVerb =>
  it.putAway ? verb("bringBack", "bring back", it.facts.filedHere && !intentOf(it)?.archived ? {} : LINK) : verb("putAway", "put away", LINK);

/** What the session of a running or finished item offers. */
function sessionVerbs(it: WaitingItem): WaitingVerb[] {
  const { facts } = it;
  return [
    ...(facts.question && facts.sessionOpen ? [answer] : []),
    ...(facts.signedOut && facts.sessionOpen ? [signin] : []),
    ...(facts.netStalled ? [verb("retryNet", "try the connection again now", LINK)] : []),
    // Looking is the only way to know whether it ran, so that leads.
    ...(facts.sessionOpen ? [open(facts.mayHaveRun ? { tone: "primary" } : {})] : []),
  ];
}

/** It waits for nothing but another session. */
const needsSession = (it: WaitingItem, i: Intent): boolean =>
  (it.group === "tap" || (it.group === "repeats" && it.nextAt == null)) && !i.manual && i.blockReason === "sessionGone";

/** Before it has started: tap, by itself, and a prompt rule. */
function startVerbs(it: WaitingItem, i: Intent): WaitingVerb[] {
  const gone = needsSession(it, i);
  const asked = tapped(it) ? TAPPED : undefined;
  const first = it.facts.behindAway ? [bringFirst] : [];
  return [
    ...first,
    gone ? retarget({ tone: "primary" })
      : verb("start", it.kind === "launch" ? "open it without the files" : "start now", { tone: first.length ? "plain" : "primary", ...beside(it), ...(asked ? { blocked: asked } : {}) }),
    ...(it.facts.question ? [{ ...answer, tone: "plain" as const }] : []),
    ...(it.facts.signedOut && it.facts.sessionOpen ? [{ ...signin, tone: "plain" as const }] : []),
    ...(i.manual && it.kind === "work" && !asked ? [verb("inTurn", "let it start by itself")] : []),
    ...(it.facts.sessionOpen && it.group === "tap" && !i.manual ? [open()] : []),
    ...(it.facts.holder ? [verb("holder", it.facts.holder.label)] : []),
  ];
}

function workVerbs(it: WaitingItem, i: Intent): WaitingVerb[] {
  const b = it.backlog;
  const checks = [verb("check", "check whether it is already done", LINK), verb("validate", "check the result", LINK)];
  const gone = remove(isProposed(i) ? "this suggestion" : "this");
  const goOn = verb("continue", "continue in a session", LINK);
  // Before it is over, "continue" is about a verdict Claude already gave.
  const judged = b?.checkStatus || b?.validateStatus ? [goOn] : [];
  switch (it.group) {
    case "tap":
    case "self": {
      const waived = budgetWaived(i, it.facts.now);
      return [
        ...startVerbs(it, i), verb("edit", "edit"),
        ...(i.trigger.kind === "at" && (!b || retimeEligible(b)) ? [verb("dropTime", "without a time", LINK)] : []),
        ...(waived ? [verb("holdBudget", "wait for the usage budget again", LINK)]
          : i.blockReason === "budget" ? [verb("letPast", "let it run past the budget", LINK)] : []),
        ...(it.group === "self" && it.nextAt == null ? [verb("first", "start this one first", LINK)] : []),
        checks[0]!, ...judged, verb("done", "mark it done", LINK), away(it), gone,
      ];
    }
    case "running":
      return [...primary(sessionVerbs(it), ["answer", "signin", "open"]), ...checks, ...judged, verb("done", "mark it done", LINK)];
    case "notrun":
      return [...failedVerbs(it, i), verb("edit", "edit"), ...sessionVerbs(it), ...checks, goOn, verb("done", "mark it done", LINK), away(it), gone];
    default: {
      // Ended another way than it was meant to, or done: the same words once more, now.
      const called = i.state === "canceled" ? (isAgentWithdrawn(i) ? "agent" as const : "other" as const) : undefined;
      const redo = isSettled(i) && !it.facts.mayHaveRun && it.facts.again !== "closed"
        && refireOffered(b ?? { status: i.state === "done" ? "done" : "failed", ...(called ? { calledOff: called } : {}) });
      return [
        ...(redo ? [verb("redo", "do it again", { ...LINK, tone: "primary", ...beside(it) })] : []),
        verb("edit", "edit"), ...sessionVerbs(it), ...checks, goOn, away(it), gone,
      ];
    }
  }
}

/** Again, or the sentence why not with the way out beside it. */
function failedVerbs(it: WaitingItem, i: Intent): WaitingVerb[] {
  const { facts } = it;
  if (tapped(it)) return [verb("again", "try again", { blocked: TAPPED })];
  if (facts.mayHaveRun) return [];
  if (facts.again === "closed") {
    return [verb("again", "try again", { blocked: "The session it was meant for is closed. Choose another one first." }), retarget({ tone: "primary" })];
  }
  const v = againVerb(it);
  if (!v) return [];
  return [{ ...v, label: it.kind === "launch" && i.missing?.length ? "open it without the files" : "try again" }];
}

function buildVerbs(it: WaitingItem, i: Intent): WaitingVerb[] {
  const files = i.result?.artifacts?.length ?? 0;
  const from = it.row?.fromSchedule ? [verb("openRule", "open the rule that started it")] : [];
  if (it.group === "running") return [verb("stop", "stop it", { ...REMOVE, confirm: "Stop this build?" }), ...sessionVerbs(it), ...from];
  if (it.group === "tap" || it.group === "self") return [...startVerbs(it, i), ...from, away(it), remove("this build")];
  return [
    ...(files ? [verb("download", files === 1 ? "download what it made" : `download ${files} files`, it.group === "notrun" ? {} : { tone: "primary" })] : []), // what failed has one next step: try again
    ...(it.group === "notrun" ? failedVerbs(it, i) : [verb("openBuild", "build it again")]), ...sessionVerbs(it),
    ...from, away(it), remove("this build"),
  ];
}

function ruleVerbs(it: WaitingItem, i: Intent): WaitingVerb[] {
  const gone = remove("this rule");
  if (it.group === "running") return sessionVerbs(it);
  // A one-off that has run: edited, it is a new item; a build's is set up again in its Build sheet.
  if (it.group === "finished") return [i.payload.kind === "build" ? verb("openBuild", "build it again") : verb("edit", "edit"), away(it), gone];
  if (it.group === "notrun") return [...failedVerbs(it, i), ...sessionVerbs(it), verb("edit", "edit"), away(it), gone];
  const comesBack = i.trigger.kind === "at" && ruleRecurs(i.trigger.rule);
  const paused = intentPaused(i);
  return [
    needsSession(it, i) ? retarget({ tone: "primary" }) : verb("start", comesBack ? "run it once now" : "start now", {
      tone: "primary", ...beside(it), ...(tapped(it) ? { blocked: TAPPED } : {}),
    }),
    ...(it.group === "tap" || it.group === "repeats" ? sessionVerbs(it) : []),
    paused ? verb("resume", "resume", LINK) : verb("pause", "pause", LINK),
    ...(comesBack && !paused && it.nextAt != null ? [verb("skipNext", "skip the next time", LINK)] : []),
    verb("edit", "edit"), gone,
  ];
}

function sweepVerbs(it: WaitingItem, i: Intent | null): WaitingVerb[] {
  const opened = it.run?.targets.some((t) => t.sessionId) ?? false;
  return [
    ...(i && (it.group === "tap" || it.group === "self") && !isSettled(i) ? [verb("start", "start now", { tone: "primary" }), verb("callOff", "call it off", { ...REMOVE, confirm: "Call this off?" })] : []),
    ...(opened ? [verb("followUp", "send them a follow-up")] : []),
    // Never "remove": it would take the head and leave its repos' items behind.
    ...(i && (it.group === "notrun" || it.group === "finished") ? [away(it)] : []),
  ];
}

function launchVerbs(it: WaitingItem, i: Intent): WaitingVerb[] {
  if (it.group === "running") return primary(sessionVerbs(it), ["answer", "signin", "open"]);
  if (it.group === "tap" || it.group === "self") return [...startVerbs(it, i), verb("callOff", "call it off", { ...REMOVE, confirm: "Call this off? The session will not open." })];
  return [...(it.group === "notrun" ? failedVerbs(it, i) : []), ...sessionVerbs(it), away(it), remove("this")];
}

/** Everything the item's page offers, main verb marked `primary`. A `blocked` one is shown as its sentence. */
export function pageVerbs(it: WaitingItem): WaitingVerb[] {
  const i = intentOf(it);
  const list = ((): WaitingVerb[] => {
    switch (it.kind) {
      case "words": return wordsVerbs(it);
      case "peer": return [
        ...(it.peer?.peerSessionId && it.peer.peerBase ? [verb("openPeer", `open its session on ${it.peer.peer}`, { tone: "primary" })] : []),
        ...(it.facts.sessionOpen ? [verb("open", "open the session that sent it")] : []),
      ];
      case "pace": return [verb("openPace", "change it", { tone: "primary" })];
      case "sweep": return sweepVerbs(it, i);
      case "check": return it.group === "running" || !i ? sessionVerbs(it) : [...sessionVerbs(it), ...(isSettled(i) ? [away(it)] : startVerbs(it, i))];
      case "build": return i ? buildVerbs(it, i) : [];
      case "rule": return i ? ruleVerbs(it, i) : [];
      case "launch": return i ? launchVerbs(it, i) : [];
      case "work": return i ? workVerbs(it, i) : [];
    }
  })();
  return list.map((v) => withLink(v, it.facts.online));
}
