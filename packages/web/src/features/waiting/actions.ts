/**
 * What every verb of a waiting item does. `waiting/verbs.ts` says which verbs an item has, why one cannot run now and
 * what to ask first; this sends. One receipt per tap, in the words of the screen. `sendActions.ts` holds the
 * messages with more to them than one line.
 *
 * Only what the desktop takes safely at any later time is kept while it is away (start, again, let it start by itself);
 * the rest is refused in words, since an hour later it would be about something that has moved on.
 */
import { intentKind, ruleRecurs, type ClientMessage, type Intent, type IntentKind, type SessionInfo } from "@waterplane/shared";
import { discardUnsent, downloadMade, openUnsent, removeRule, requeueIntent, startIntent } from "./sendActions";
import { scheduleRuleLabel } from "../../backlogFilter";
import { markSent } from "../../kit";
import { netRetryNow } from "../../netRetryCfg";
import type { OutboxEntry } from "../../outbox";
import { openPeerJob } from "../../peersSlot";
import { isRelayedLive } from "../../relayedRow";
import { core } from "../../sdk";
import { itemEditable } from "../../sendIntent";
import { bringBack, confirmDone, fileHere, pageVerbs, tapAbout, type WaitingItem, type WaitingVerb, type WaitingVerbId } from "../../waiting";
import { autoNow, findItem, waitingNow } from "./data";
import { showItemPage } from "./nav";
import { canDropTime } from "./pickLogic";

export const OFFLINE = "The desktop is not connected, so nothing was changed.";

/** `kit/tapState` key of "starting…", for the seconds until the desktop's list says so itself. The list's rows read the same one. */
export const startingKey = (itemKey: string): string => `waiting:${itemKey}`;
const STARTING_MS = 12_000;

const intentOf = (it: WaitingItem): Intent | null => (it.row?.subject.source === "intent" ? it.row.subject.intent : null);
const entryOf = (it: WaitingItem): OutboxEntry | null => (it.row?.subject.source === "queue" ? it.row.subject.entry : null);
const live = (frame: ClientMessage, done: string): boolean => core().conn.liveSend(frame, done, OFFLINE);
const say = (text: string): false => { core().say.toast(text); return false; };

/** The last tap on it that came to nothing goes with the next one: two words on one item would contradict each other. */
function dropFailedTap(id: string): void {
  const q = core().queue;
  for (const e of q.entries) if (e.status === "failed" && tapAbout(e) === id) q.verbs.removeQueued(e.ackId);
}
/** What moves it on. A door or a question to Claude leaves the last answer where it stands. */
const MOVES: ReadonlySet<WaitingVerbId> = new Set(["start", "inTurn", "again", "redo", "dropTime", "first", "done", "callOff", "remove", "putAway", "bringBack", "pause", "resume", "continue"]);

/** A verb of something the desktop holds. Gone in the moment of the tap: said, never thrown. */
const onIntent = (f: (i: Intent, it: WaitingItem) => boolean) => (it: WaitingItem): boolean => {
  const i = intentOf(it);
  return i ? f(i, it) : say("This one is gone.");
};
const onWords = (f: (e: OutboxEntry, it: WaitingItem) => boolean) => (it: WaitingItem): boolean => {
  const e = entryOf(it);
  return e ? f(e, it) : say("This one is gone.");
};

/** What happens with the session of one that runs, once it is done. The desktop takes it in any state and starts nothing for it. */
export function setAtEnd(id: string, patch: { closeWhenDone?: boolean; flagWhenDone?: boolean }): boolean {
  core().say.track("action:waiting.atEnd");
  return live({ t: "backlog.update", id, ...patch }, patch.flagWhenDone !== undefined
    ? patch.flagWhenDone ? "Its session gets the follow-up flag when it is done." : "Its session gets no follow-up flag."
    : patch.closeWhenDone ? "Its session closes when it is done." : "Its session stays open when it is done.");
}

// ── Starting ────────────────────────────────────────────────────────────────

export function startWords(i: Intent, kind: IntentKind, offline: boolean): string {
  if (offline) return "Kept on this phone. It starts when the desktop is back.";
  if (kind === "build") return "Starting the build.";
  if (kind === "fanout") return "Starting it in its repos.";
  if (kind === "launch" && i.missing?.length) return "Opening it now, without the files it waited for.";
  return i.trigger.kind === "at" && ruleRecurs(i.trigger.rule) ? "Running it once now. Its times stay as they are." : "Starting it now.";
}

const start = onIntent((i, it) => {
  startIntent(i, (kind, offline) => startWords(i, kind, offline));
  markSent(startingKey(it.key), STARTING_MS);
  return true;
});

const again = onIntent((i, it) => {
  const offline = requeueIntent(i.id, i.settledAt);
  core().say.toast(offline ? "Kept on this phone. It goes back in line when the desktop is back." : "Back in line. It starts when its turn comes.");
  markSent(startingKey(it.key), STARTING_MS);
  return true;
});

/** The item last sent off by a message the desktop answers only when it says no. */
const sentOff = { key: "" };
/** The desktop's no to that one comes as a sentence, which the app shows: the item stops saying "starting…". */
export function onHostWords(text: string): void {
  if (!sentOff.key || !/^run now: /.test(text)) return;
  markSent(startingKey(sentOff.key), 0);
  sentOff.key = "";
}

/** A verb whose work opens in a session the app then shows. */
const opensSession = (frame: (id: string) => ClientMessage, done: string) => onIntent((i, it) => {
  if (!live(frame(i.id), done)) return false;
  sentOff.key = it.key;
  core().nav.followFire(i.id);
  markSent(startingKey(it.key), STARTING_MS);
  return true;
});

const letItStart = (i: Intent): boolean =>
  core().queue.queueOp({ t: "intent.update", id: i.id, patch: { manual: false } }, `intent:${i.id}`, i.label || i.title || "let it start by itself", { cwd: i.cwd });
/** Said with the truth about the switch: with it off, nothing starts whatever an item says. */
const inTurnWords = (n: number, offline: boolean): string => {
  const one = n === 1, kept = offline ? "Kept on this phone. " : "";
  if (autoNow() === false) return `${kept}Starting by itself is switched off, so ${one ? "it waits" : "they wait"} for your tap, or until you switch it on.`;
  if (offline) return `${kept}${one ? "It starts by itself" : "They start one after another"} once the desktop is back.`;
  return one ? "It starts by itself now, when its turn comes." : `${n} start one after another in each repo.`;
};

/** In front of everything else in its repo that goes as soon as it can. The rows trade their own places on the desktop. */
function first(it: WaitingItem): boolean {
  const list = waitingNow();
  const rest = [...list.items, ...list.aside].filter((o) => o.id !== it.id && o.kind === "work" && o.group === "self" && o.nextAt == null && o.repo === it.repo);
  return live({ t: "backlog.reorder", ids: [it.id, ...rest.map((o) => o.id)] }, "It is the next one in its repo.");
}

/** These, in this order, in the places they have now. */
export const runInOrder = (ids: string[]): boolean => live({ t: "backlog.reorder", ids }, "They start in this order now.");

// ── Doors ───────────────────────────────────────────────────────────────────

export function openSessionById(id: string | null | undefined): boolean {
  const c = core(), s = id ? c.world.sessions.find((x) => x.id === id) : undefined;
  if (!s) return say("That session is not open any more.");
  c.nav.attach(s);
  return true;
}
const openIts = (it: WaitingItem): boolean => openSessionById(it.facts.sessionId);

function openBuildRule(i: Intent): boolean {
  const c = core(), rule = c.world.schedules.find((x) => x.id === i.id), repo = c.world.repoForCwd(i.cwd);
  // Never the Send sheet: a prompt saved under this id would REPLACE the build.
  if (!rule) return say("This rule is not in the desktop's list yet. Try again in a moment.");
  if (!repo) return say("This rule's repo is not listed on this phone, so it can't be changed here.");
  c.nav.openBuild(repo, { schedule: rule });
  return true;
}

/** The Send sheet on it, which is the one editor there is: words, place, time. What is over opens as a new item. */
function edit(it: WaitingItem): boolean {
  const e = entryOf(it);
  if (e) return openUnsent(e, false);
  const i = intentOf(it);
  if (!i) return say("This one is gone.");
  if (i.payload.kind === "build") return intentKind(i) === "schedule" ? openBuildRule(i) : openBuildOf(i);
  const seed = core().send.seedFromIntent(i);
  // What is over is not saved over, whatever the desktop would still accept: no `edit`, so nothing is a change to it.
  core().nav.openSend(it.group === "finished" && seed.scheduleId
    ? { ...seed, scheduleId: undefined, when: undefined, edit: undefined, boxKeeps: true,
        origin: `${it.outcome === "done" ? "This has run" : "This one is finished"}. Sending makes a new item, and the old one stays as it is.` }
    : seed);
  return true;
}

/** The Build sheet of its repo, on this very run when one is named: its whole output stands there. */
function openBuildOf(i: Intent, run?: string): boolean {
  const c = core(), repo = c.world.repoForCwd(i.cwd);
  if (!repo) return say("Its repo is not listed on this phone.");
  if (run) c.nav.openBuild(repo, { run }); else c.nav.openBuild(repo);
  return true;
}
export const openBuildRun = onIntent((i) => openBuildOf(i, i.id));

function holder(it: WaitingItem): boolean {
  const h = it.facts.holder;
  const item = h?.itemId ? findItem(h.itemId) : null;
  if (!item) return openSessionById(h?.sessionId);
  openItem(item);
  return true;
}

// ── Putting away, removing ──────────────────────────────────────────────────

const ruleGone = (waiting: number): string => (waiting ? "Removed, with the run of it that was not sent yet." : "Removed.");

const remove = onIntent((i) => (intentKind(i) === "schedule" ? removeRule(i.id, OFFLINE, ruleGone) : live({ t: "backlog.remove", id: i.id }, "Removed.")));

const away = onIntent((i) => live({ t: "backlog.archive", id: i.id, archived: true }, "Put away. It is under Finished."));

function back(it: WaitingItem): boolean {
  const i = intentOf(it);
  if (i?.archived && !live({ t: "backlog.archive", id: i.id, archived: false }, "Back in the list.")) return false;
  if (it.facts.filedHere) bringBack([it.key]);
  if (!i?.archived) core().say.toast("Back in the list.");
  return true;
}

/** One entry per verb: a verb nobody handles does not compile. */
const DO: Record<WaitingVerbId, (it: WaitingItem) => boolean> = { // closed: `WaitingVerbId` is the app's own
  start, again,
  inTurn: onIntent((i) => { core().say.toast(inTurnWords(1, letItStart(i))); return true; }),
  redo: opensSession((id) => ({ t: "backlog.fire", id }), "Starting it once more."),
  edit,
  // The sheet's To is the picker, for words on this phone and for an item alike; a failed one has to be posted anew.
  retarget: edit,
  dropTime: onIntent((i) => live({ t: "intent.update", id: i.id, patch: { trigger: { kind: "idle" } } }, "Its time is gone. It starts when its turn comes.")),
  letPast: onIntent((i) => live({ t: "intent.waive", id: i.id, rung: "budget", on: true }, "It no longer waits for the usage budget.")),
  holdBudget: onIntent((i) => live({ t: "intent.waive", id: i.id, rung: "budget", on: false }, "It waits for the usage budget again.")),
  first,
  check: onIntent((i) => live({ t: "backlog.check", id: i.id }, "Checking whether this is already done.")),
  validate: onIntent((i) => live({ t: "backlog.validate", id: i.id }, "Checking the result.")),
  continue: opensSession((id) => ({ t: "backlog.continue", id }), "Opening a session with this as its start."),
  done: onIntent((i) => live({ t: "backlog.done", id: i.id }, "Marked as done.")),
  stop: onIntent((i) => live({ t: "build.cancel", runId: i.id }, "Stopping the build.")),
  callOff: onIntent((i) => live({ t: "intent.cancel", id: i.id }, intentKind(i) === "launch" ? "Called off. The session will not open." : "Called off.")),
  remove,
  putAway: (it) => {
    if (!entryOf(it)) return away(it);
    fileHere([it.key]);
    core().say.toast("Put away with its words. It is under Finished.");
    return true;
  },
  bringBack: back,
  bringFirst: (it) => {
    const first = it.facts.behindAway ? findItem(it.facts.behindAway) : null;
    return first ? back(first) : say("That one is not in the list any more.");
  },
  pause: onIntent((i) => live({ t: "schedule.setEnabled", id: i.id, enabled: false }, "Paused.")),
  resume: onIntent((i) => live({ t: "schedule.setEnabled", id: i.id, enabled: true }, "On again.")),
  skipNext: onIntent((i) => live({ t: "schedule.skipNext", id: i.id }, "The next time is skipped. The one after stays.")),
  answer: (it) => {
    core().nav.open("questions");
    // A reply to one question cannot answer another, so its words stay where they are.
    if (it.kind === "words") core().say.toast("Answer it here. Your words go to that session after it.");
    return true;
  },
  signin: openIts, open: openIts, holder,
  retryNet: (it) => {
    const id = it.facts.sessionId;
    if (!id) return say("That session is not open any more.");
    if (core().conn.status !== "open") return say(OFFLINE);
    netRetryNow(id);
    return true;
  },
  download: onIntent(downloadMade),
  openRule: (it) => {
    const from = it.row?.fromSchedule;
    if (!from) return say("That rule is gone.");
    core().nav.openScheduleCut([from.id], scheduleRuleLabel(from.name));
    return true;
  },
  openBuild: onIntent((i) => openBuildOf(i)),
  followUp: () => { core().nav.open("fanout"); return true; },
  openPace: () => { core().nav.open("weekburn"); return true; },
  openPeer: (it) => (it.peer ? openPeerJob(it.peer) : say("That job is gone.")),
  // The queue says itself what came of these.
  sendNow: onWords((e, it) => { core().queue.verbs.sendQueuedNow(e.ackId); markSent(startingKey(it.key), STARTING_MS); return true; }),
  hold: onWords((e) => {
    core().queue.verbs.toggleHoldQueued(e.ackId);
    core().say.toast(e.holdUntilIdle ? "It no longer waits for the agent." : "It waits until the agent has finished.");
    return true;
  }),
  fix: onWords((e) => openUnsent(e, true)),
  confirmDone: (it) => { confirmDone([it.key]); core().say.toast("Filed as done, on your word."); return true; },
  discard: onWords((e) => { const gone = discardUnsent(e); if (gone) core().say.toast("Deleted."); return gone; }),
};
export const HANDLED = Object.keys(DO) as WaitingVerbId[];

/** `verb.blocked` and `verb.confirm` are the caller's to respect before it calls. True: something was sent or opened. */
export function doVerb(item: WaitingItem, verb: Pick<WaitingVerb, "id">): boolean {
  core().say.track(`action:waiting.${verb.id}`);
  const ok = DO[verb.id](item);
  if (ok && MOVES.has(verb.id) && item.facts.refused) dropFailedTap(item.id);
  return ok;
}

/** Claude's own suggestion of what to do next, by its place in that list; it starts a session. */
export function doNextStep(item: WaitingItem, step: number): boolean {
  core().say.track("action:waiting.nextStep");
  return opensSession((id) => ({ t: "backlog.nextStep", id, step }), "Starting the next step.")(item);
}

/** Close one automatic session so that something else can start: the one session close, which says what it closed. */
export function closeForRoom(s: SessionInfo): void {
  core().say.track("action:waiting.closeForRoom");
  core().nav.closeSession(s);
}

// ── Opening an item ─────────────────────────────────────────────────────────

/** Does it open as its own draft, in the Send sheet? Everything that has not run and has words to change. */
function opensAsDraft(it: WaitingItem): boolean {
  const e = entryOf(it);
  if (e) return it.group === "unsent" && !it.facts.mayHaveRun && !isRelayedLive(e) && core().send.seedFromUnsent(e) !== null;
  const i = intentOf(it);
  return !!i && (it.kind === "work" || it.kind === "rule") && i.payload.kind === "prompt" && itemEditable(i)
    && (it.group === "tap" || it.group === "self" || it.group === "repeats");
}

/** A tap on the item itself. */
export function openItem(item: WaitingItem): void {
  if (item.kind === "pace") { core().nav.open("weekburn"); return; }
  const e = entryOf(item);
  if (!opensAsDraft(item)) { showItemPage(item.key); return; }
  // What gave up is opened with a look at the files it names.
  if (e) openUnsent(e, e.status === "failed"); else edit(item);
}

// ── Several at once ─────────────────────────────────────────────────────────

/** Those of `items` whose own page offers the verb now: a bulk tap does nothing that one tap could not. */
const ready = (items: readonly WaitingItem[], id: WaitingVerbId): WaitingItem[] => items.filter((it) => pageVerbs(it).some((v) => v.id === id && !v.blocked));
const left = (n: number, all: number): string => (n === all ? "" : all - n === 1 ? " 1 stayed as it was." : ` ${all - n} stayed as they were.`);
const count = (n: number, what: string, all: number): string => `${n} ${what}.${left(n, all)}`;
const online = (): boolean => core().conn.status === "open" || say(OFFLINE);

/** Delete for good. A message the background link wrote asks on its own page, so it stays. */
export function removeMany(items: readonly WaitingItem[]): boolean {
  if (!online()) return false;
  const c = core(), v = c.queue.verbs;
  const held = ready(items, "remove"), words = ready(items, "discard").filter((it) => !isRelayedLive(entryOf(it)!));
  const rules = held.filter((it) => intentKind(intentOf(it)!) === "schedule"), rows = rules.flatMap((it) => v.scheduleQueueRows(it.id));
  const n = held.length + words.length;
  if (!n) return say("None of these can be removed here.");
  const frames: ClientMessage[] = held.map((it) => (rules.includes(it) ? { t: "schedule.remove", id: it.id } : { t: "backlog.remove", id: it.id }));
  const done = count(n, "removed", items.length);
  if (frames.length ? !c.conn.liveSendAll(frames, done, OFFLINE) : (c.say.toast(done), false)) return false;
  v.dropScheduleQueue(rows);
  for (const it of words) v.removeQueued(it.id);
  for (const it of held) dropFailedTap(it.id);
  return true;
}

export function putAwayMany(items: readonly WaitingItem[]): boolean {
  if (!online()) return false;
  const on = ready(items, "putAway");
  if (!on.length) return say("None of these can be put away.");
  const here = on.filter((it) => entryOf(it)), far = on.filter((it) => !entryOf(it)), done = count(on.length, "put away, under Finished", items.length);
  if (far.length && !core().conn.liveSendAll(far.map((it) => ({ t: "backlog.archive", id: it.id, archived: true })), done, OFFLINE)) return false;
  fileHere(here.map((it) => it.key));
  if (!far.length) core().say.toast(done);
  return true;
}

export function bringBackMany(items: readonly WaitingItem[]): boolean {
  const on = ready(items, "bringBack"), far = on.filter((it) => intentOf(it)?.archived), here = on.filter((it) => it.facts.filedHere);
  if (!on.length) return core().conn.status === "open" ? say("None of these was put away.") : say(OFFLINE);
  const done = count(on.length, "back in the list", items.length);
  if (far.length && !core().conn.liveSendAll(far.map((it) => ({ t: "backlog.archive", id: it.id, archived: false })), done, OFFLINE)) return false;
  bringBack(here.map((it) => it.key));
  if (!far.length) core().say.toast(done);
  return true;
}

/**
 * Two or more never start at once: what waits for a tap may start by itself from now on, what failed goes back in
 * line, and the desktop takes them one after another in each repo. Kept while it is away, as one tap is.
 */
export function startInTurnMany(items: readonly WaitingItem[]): boolean {
  const tap = ready(items, "inTurn"), failed = ready(items, "again"), n = tap.length + failed.length;
  if (!n) return say("None of these can wait in line. Start them one by one.");
  let offline = false;
  for (const it of tap) offline = letItStart(intentOf(it)!) || offline;
  for (const it of failed) offline = requeueIntent(it.id, intentOf(it)!.settledAt) || offline;
  for (const it of [...tap, ...failed]) dropFailedTap(it.id);
  core().say.toast(`${inTurnWords(n, offline)}${left(n, items.length)}`);
  return true;
}

/** Take the time off and leave the words. A missed one comes back to life with it; one that may have run never does. */
export function dropTimeMany(items: readonly WaitingItem[]): boolean {
  const on = items.filter(canDropTime);
  if (!on.length) return say("None of these has a time to take off.");
  const one = on.length === 1, then = autoNow() === false ? `${one ? "waits" : "wait"} until you start ${one ? "it" : "them"}` : `${one ? "starts when its" : "start when their"} turn comes`;
  return core().conn.liveSendAll(on.map((it) => ({ t: "intent.update", id: it.id, patch: { trigger: { kind: "idle" } } })),
    `${one ? "1 has" : `${on.length} have`} no time now and ${then}.${left(on.length, items.length)}`, OFFLINE);
}
