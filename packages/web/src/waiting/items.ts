/**
 * Every piece of waiting work as one list, each in exactly one group. The rows are `activityRows`'s;
 * this adds the group, the one line and what the verbs need, and joins what that list does not hold:
 * jobs on other desktops, "use up the week", and the runs of a repeating sweep.
 */
import type { BacklogItem, FanoutRun, Intent, IntentKind } from "@waterplane/shared";
import { blockOf, fanoutRuns, intentKind, intentPaused, isTimedWorkRow, itemHeadline, netStalledOf, queuesBacklogItem, ruleRecurs, sessionWaits, padOriginAt } from "@waterplane/shared";
import { activityRows } from "../activityRows.ts";
import type { ActivityRow } from "../activity/activityTypes.ts";
import { holderOffer, runAgainState } from "../backlogFilter.ts";
import { mayHaveRun } from "../core/queue/phase.ts";
import { uploadOwners } from "../core/queue/uploadOwner.ts";
import type { OutboxEntry } from "../outbox";
import type { DurableOp } from "../sdk/coreapi";
import { asideCounts } from "./counts.ts";
import { autoOff, behindAway, busyInCheckout, intentGroup, isSettled, paceSetUp, tapAbout, timeAhead, wordsGroup, type Placed } from "./group.ts";
import { ASKED_LINE, aimedAt, heldOff, intentLine, refusedLine, wordsLine, type LineWorld } from "./line.ts";
import { agentMarked, holderStuck } from "./hold.ts";
import { PACE_TITLE, paceLine } from "./pace.ts";
import { peerGroup, peerLine } from "./peer.ts";
import { sweepLine, sweepPlace } from "./sweep.ts";
import { ago } from "./times.ts";
import type { WaitingFacts, WaitingGroup, WaitingInput, WaitingItem, WaitingKind, WaitingList, WaitingPlace } from "./types.ts";
import { failedMayHaveRun, failedUnsent } from "./whyNot.ts";

const KIND: Record<IntentKind, WaitingKind> = {
  launch: "launch", schedule: "rule", fanout: "sweep", build: "build", assess: "check", work: "work", other: "work",
};

/** Queued operations nobody thinks of as work: they only tidy names or carry a tap on. */
const HOUSEKEEPING: Record<DurableOp["t"], boolean> = {
  "backlog.name": true, "signin.continue": true,
  "session.create": false, "fanout.run": false, "fanout.followup": false, "build.run": false, "schedule.save": false,
  "schedule.run": false, "intent.run": false, "intent.post": false, "intent.update": false, "intent.requeue": false,
};
const housekeeping = (e: OutboxEntry): boolean => e.mode === "op" && !!e.op && (HOUSEKEEPING as Partial<Record<string, boolean>>)[e.op.t] === true;

const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();

interface World extends LineWorld {
  live: ReadonlySet<string>;
  backlogs: readonly BacklogItem[];
  /** Item id → the last tap on it that is still on this phone. */
  taps: ReadonlyMap<string, OutboxEntry>;
}

const ASKED: Partial<Record<NonNullable<OutboxEntry["op"]>["t"], NonNullable<WaitingFacts["asked"]>>> = { "intent.run": "start", "schedule.run": "start", "intent.requeue": "again" };
function askedOf(e: OutboxEntry | undefined): WaitingFacts["asked"] {
  if (!e?.op || e.status === "failed") return null;
  return ASKED[e.op.t] ?? (e.op.t === "intent.update" && e.op.patch.manual === false ? "turn" : "change");
}

function worldOf(input: WaitingInput): World {
  const taps = new Map<string, OutboxEntry>();
  for (const e of input.outbox ?? []) { const id = tapAbout(e); if (id) taps.set(id, e); }
  return {
    now: input.now, input, taps, repoName: input.deps.repoName,
    live: new Set((input.sessions ?? []).filter((s) => s.running).map((s) => s.id)),
    backlogs: [...(input.backlog?.values() ?? [])],
  };
}

const NO_FACTS = { question: false, signedOut: false, netStalled: false, asked: null, refused: null, switchedOff: false, again: "no", mayHaveRun: false, filedHere: false, holder: null } as const;

function sessionFacts(w: World, id: string | null): Pick<WaitingFacts, "now" | "online" | "sessionId" | "sessionOpen"> {
  return { now: w.now, online: w.input.online, sessionId: id, sessionOpen: !!id && !!w.input.sessions?.some((s) => s.id === id) };
}

/** What the desktop refuses to put back every time (`requeue.ts` `wouldNotRun`): a spent time it keeps, files whose
 *  deadline passed, a chain whose first item cannot come again. */
function stopsAgain(i: Intent, w: World): boolean {
  const t = i.trigger;
  if (t.kind === "at") return i.nextAt === null && !ruleRecurs(t.rule) && !isTimedWorkRow(i);
  if (t.kind === "files") return t.deadlineAt <= w.now && !!i.missing?.length;
  if (t.kind !== "after") return false;
  const first = w.input.intents?.find((x) => x.id === t.id);
  return !first || first.state === "canceled" || (first.state === "failed" && !!t.onlyIfOk) || (first.trigger.kind === "at" && ruleRecurs(first.trigger.rule));
}

/** `runAgainState`, asked about the row itself: re-queueing takes a passed time off, so none counts here. */
function againOf(i: Intent, kind: WaitingKind, w: World): WaitingFacts["again"] {
  if (i.state !== "failed" || kind === "sweep" || kind === "check") return "no";
  if (stopsAgain(i, w)) return "no";
  const s = runAgainState({ status: "failed", targetSessionId: i.target.kind === "session" ? i.target.sessionId : undefined }, w.live);
  return s === "offered" ? "yes" : s === "held-closed" ? "closed" : "no";
}

const signInOwed = (s: Parameters<typeof blockOf>[0]): boolean => {
  const b = blockOf(s);
  return b?.kind === "auth" && b.phase === "needsYou";
};

function intentFacts(i: Intent, kind: WaitingKind, group: WaitingGroup, filedHere: boolean, w: World): WaitingFacts {
  const started = group === "running" || isSettled(i);
  const at = sessionFacts(w, started ? i.sessionId ?? null : aimedAt(i) ?? i.sessionId ?? null);
  const s = at.sessionId ? w.input.sessions?.find((x) => x.id === at.sessionId) : undefined;
  // What holds it, only when that is what put it in front of the person, or holds a rule that is due.
  const due = group === "repeats" && timeAhead(i, w.now) == null;
  const reason = (group === "tap" || due) && !i.manual && !intentPaused(i) && !autoOff(i, w.input.auto) ? i.blockReason : undefined;
  const why = i.state === "failed" ? i.result?.detail : undefined;
  const tap = group === "running" || group === "finished" ? undefined : w.taps.get(i.id);
  const b = w.input.backlog?.get(i.id);
  const waitsBehind = group === "self" && timeAhead(i, w.now) == null;
  const stuck = waitsBehind ? holderStuck(i, w.input.sessions) : null, asks = stuck === "net" ? null : stuck;
  return {
    ...at,
    question: group === "running" ? !!s && sessionWaits(s) : reason === "awaitingAnswer",
    // Signed in again, it waits for a "continue" in the session: nothing is left to sign in to.
    signedOut: group === "running" ? !!s && signInOwed(s) : reason === "auth",
    netStalled: group === "running" && !!s && !!netStalledOf({ state: i.state, sessionId: s.id }, [s]),
    asked: askedOf(tap),
    refused: tap?.status === "failed" ? refusedLine(tap) : null,
    switchedOff: (group === "tap" || group === "repeats") && !i.manual && !intentPaused(i) && heldOff(i, w.input.auto),
    again: againOf(i, kind, w),
    mayHaveRun: failedMayHaveRun(why) || (failedUnsent(why) && at.sessionOpen),
    filedHere,
    // A build is no agent, and a rule that only adds an item starts nothing.
    busy: i.target.kind === "repo" && kind !== "build" && group !== "running" && !queuesBacklogItem(i) && busyInCheckout(i.cwd, w.input.intents ?? [], i.id, w.input.sessions),
    ...(asks ? { holderAsks: asks } : {}), holder: asks ? { sessionId: i.blockSessionId!, label: asks === "answer" ? "answer" : "sign in" }
      : b && waitsBehind ? holderOffer(b, w.input.sessions ?? [], w.backlogs) : null,
  };
}

/** The name somebody gave it, also while the backlog has not been read (offline, or a place it does not list). */
function givenName(i: Intent, kind: WaitingKind, b: BacklogItem | undefined): string | null {
  if (b) return itemHeadline(b);
  if (kind !== "work" || i.payload.kind !== "prompt") return null;
  return itemHeadline({ text: i.payload.steps[0] ?? "", ...(i.label ? { label: i.label } : {}), ...(i.headline ? { headline: i.headline } : {}) });
}

function intentItem(row: ActivityRow, i: Intent, run: FanoutRun | undefined, files: readonly ActivityRow[], w: World): WaitingItem {
  const kind = KIND[intentKind(i)];
  // Filed on this phone counts once it is over: something that will still start must not read as finished.
  const filedHere = row.dismissedAt != null && isSettled(i);
  const putAway = !!i.archived || filedHere;
  const o = { now: w.now, putAway, auto: w.input.auto };
  const sweep = kind === "sweep" && run ? sweepPlace(run, w.input.intents ?? [], o) : null;
  const lead = sweep?.next ?? i;
  const first = behindAway(i, w.input.intents);
  const p: Placed<WaitingGroup> = row.confirmedDoneAt != null ? { group: "finished", outcome: "done" }
    : sweep ?? intentGroup(i, { ...o, behindAway: !!first });
  const b = w.input.backlog?.get(i.id);
  const facts = { ...intentFacts(i, kind, p.group, filedHere, w), ...(first && p.group === "tap" && !i.manual && !intentPaused(i) ? { behindAway: first.id } : {}) };
  const repos = sweep ? run!.targets.map((t) => t.dir) : i.target.kind === "repos" ? i.target.dirs : i.cwd ? [i.cwd] : [];
  const no = facts.refused && !(facts.asked && !w.input.online) ? w.taps.get(i.id) : undefined;
  const full = no && refusedLine(no, Infinity);
  return {
    key: row.key, id: i.id, kind, group: p.group, ...(p.outcome ? { outcome: p.outcome } : {}), putAway,
    ...placeOf(repos), title: oneLine(givenName(i, kind, b) || row.title),
    line: agentMarked(facts.asked && !w.input.online ? ASKED_LINE[facts.asked]
      : facts.refused ? `${facts.refused}${p.group === "notrun" ? `, ${ago(w.taps.get(i.id)?.failedAt ?? w.now, w.now)}` : ""}` : sweep ? sweepLine(run!, sweep, w) : intentLine(i, p, w), lead, p.group),
    ...(full && full !== facts.refused ? { full } : {}),
    createdAt: i.createdAt, at: sweep && !sweep.next ? run!.finishedAt ?? run!.startedAt : notedAt(i) ?? row.at, nextAt: timeAhead(i, w.now), order: i.order ?? i.createdAt,
    facts, row, ...(b ? { backlog: b } : {}), ...(run ? { run } : {}), files,
  };
}

/** A note moved off the Pad stands at the day it was written until it starts: below what already waited. */
const notedAt = (i: Intent): number | null => (i.startedAt || isSettled(i) ? null : padOriginAt(i.origin) || null);

const placeOf = (dirs: readonly string[]): Pick<WaitingItem, "repo" | "repos"> => {
  const repos = [...new Set(dirs)];
  return { repos, repo: repos.length === 1 ? repos[0]! : null };
};

/** A run nobody holds a parent for: each occurrence of a repeating sweep. Without this its failures show nowhere. */
function runItem(run: FanoutRun, w: World): WaitingItem | null {
  const q = sweepPlace(run, w.input.intents ?? [], { now: w.now, putAway: false, auto: w.input.auto });
  if (!q) return null;
  return {
    key: `sweep:${run.id}`, id: run.id, kind: "sweep", group: q.group, ...(q.outcome ? { outcome: q.outcome } : {}), putAway: false,
    ...placeOf(run.targets.map((t) => t.dir)), title: oneLine(run.text) || "a prompt to several repos",
    line: sweepLine(run, q, w),
    createdAt: run.startedAt, at: run.finishedAt ?? run.startedAt, nextAt: null, order: run.startedAt,
    facts: { ...sessionFacts(w, null), ...NO_FACTS }, row: null, run, files: [],
  };
}

function wordsItem(row: ActivityRow, e: OutboxEntry, files: readonly ActivityRow[], w: World): WaitingItem | null {
  // Put away is about that failure: words that went out again and failed again ask again.
  const filed = row.dismissedAt != null && row.dismissedAt >= (e.failedAt ?? 0);
  const p = wordsGroup(e, { now: w.now, filed, confirmed: row.confirmedDoneAt != null });
  if (!p) return null;
  const line = wordsLine(row, p.group, p.outcome, w), full = wordsLine(row, p.group, p.outcome, w, true);
  return {
    key: row.key, id: row.id, kind: "words", group: p.group, ...(p.outcome ? { outcome: p.outcome } : {}),
    putAway: p.group === "finished" && filed,
    ...placeOf(row.cwd ? [row.cwd] : []), title: oneLine(row.title), line, ...(full !== line ? { full } : {}),
    createdAt: row.createdAt, at: row.at, nextAt: null, order: row.createdAt,
    facts: {
      ...sessionFacts(w, row.sessionId), ...NO_FACTS,
      question: row.blockReason === "awaitingAnswer", signedOut: row.blockReason === "auth",
      mayHaveRun: mayHaveRun(e, w.now), filedHere: filed,
    },
    row, files,
  };
}

function joinedItems(w: World): WaitingItem[] {
  const out: WaitingItem[] = [];
  for (const j of w.input.peerJobs ?? []) {
    const p = peerGroup(j, w.now);
    out.push({
      key: `peer:${j.peer}:${j.jobId}`, id: j.jobId, kind: "peer", group: p.group, ...(p.outcome ? { outcome: p.outcome } : {}), putAway: false,
      ...placeOf(j.cwd ? [j.cwd] : []), title: oneLine(j.label ?? "") || `a job on ${j.peer}`, line: peerLine(j, p, w.now),
      createdAt: j.since, at: j.endedAt ?? j.since, nextAt: null, order: j.since,
      facts: { ...sessionFacts(w, j.sessionId ?? null), ...NO_FACTS }, row: null, peer: j, files: [],
    });
  }
  const pace = w.input.pace;
  if (pace && paceSetUp(pace)) {
    const startAt = pace.plan?.startAt ?? null;
    out.push({
      key: "pace", id: "pace", kind: "pace", group: "repeats", putAway: false, ...placeOf([...pace.prefs.repos, ...pace.running.map((r) => r.repoDir)]), title: PACE_TITLE, line: paceLine(pace, w.now),
      createdAt: pace.prefs.weekOf ?? w.now, at: pace.prefs.weekOf ?? w.now, nextAt: startAt && startAt > w.now ? startAt : null, order: 0,
      facts: { ...sessionFacts(w, null), ...NO_FACTS }, row: null, pace, files: [],
    });
  }
  return out;
}

const RANK: Record<WaitingPlace, number> = { unsent: 0, notrun: 1, tap: 2, running: 3, self: 4, repeats: 5, finished: 6 };

/** Group by group; what starts next first where things start, newest first everywhere else. */
function order(a: WaitingItem, b: WaitingItem): number {
  if (a.group !== b.group) return RANK[a.group] - RANK[b.group];
  if (a.group === "self" || a.group === "repeats") {
    // Without a time it goes as soon as it can, so before everything with one.
    const d = (a.nextAt ?? 0) - (b.nextAt ?? 0) || a.order - b.order;
    if (d) return d;
  }
  return b.at - a.at || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

/** The one call every number, row, filter and door about waiting work comes from. */
export function waitingItems(input: WaitingInput): WaitingList {
  const w = worldOf(input);
  const rows = activityRows(input);
  const intents = input.intents ?? [];
  const held = new Set(intents.map((i) => i.id));

  // Every upload under the message that names it, lane by lane as the Backlog does.
  const lanes = new Map<string, OutboxEntry[]>();
  for (const e of input.outbox ?? []) lanes.set(e.sessionId, [...(lanes.get(e.sessionId) ?? []), e]);
  const owner = new Map<string, string>();
  for (const lane of lanes.values()) for (const [upload, msg] of uploadOwners(lane)) owner.set(upload, msg);
  const filesOf = new Map<string, ActivityRow[]>();
  for (const r of rows) {
    const o = r.subject.source === "queue" ? owner.get(r.id) : undefined;
    if (o) filesOf.set(o, [...(filesOf.get(o) ?? []), r]);
  }

  const runs = new Map(fanoutRuns(intents, Number.MAX_SAFE_INTEGER).map((r) => [r.id, r]));
  const all: WaitingItem[] = [];
  const unsent: WaitingItem[] = [];
  for (const row of rows) {
    if (row.subject.source === "intent") all.push(intentItem(row, row.subject.intent, runs.get(row.id), filesOf.get(row.id) ?? [], w));
  }
  const place = new Map(all.map((it) => [it.id, it.group]));
  for (const row of rows) {
    if (row.subject.source !== "queue") continue;
    const e = row.subject.entry;
    // The desktop holds the same piece of work already: its row is the later word on it.
    if (owner.has(e.ackId) || held.has(e.ackId) || housekeeping(e)) continue;
    // A tap on an item is said by that item. One that failed on an item which has moved on since has nobody to say it.
    const at = place.get(tapAbout(e) ?? "");
    if (at && (e.status !== "failed" || (at !== "running" && at !== "finished"))) continue;
    const it = wordsItem(row, e, filesOf.get(row.id) ?? [], w);
    if (it) (it.group === "unsent" ? unsent : all).push(it);
  }
  for (const run of runs.values()) if (!held.has(run.id)) { const it = runItem(run, w); if (it) all.push(it); }
  all.push(...joinedItems(w));

  const shown = (it: WaitingItem) => !input.cwdVisible || !it.repos.length || it.repos.some(input.cwdVisible);
  const items = all.filter(shown).sort(order);
  const aside = all.filter((it) => !shown(it)).sort(order);
  return { items, unsent: unsent.sort(order), aside, ...asideCounts(aside, input.cwdHidden) };
}
