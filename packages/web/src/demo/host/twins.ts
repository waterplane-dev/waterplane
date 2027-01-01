/**
 * A backlog item, a rule and a session that waits for its files are each an INTENT seen as a row: the real host keeps
 * one record and sends both lists. A scenario may write only the row, so its other half is made here, for everything
 * on the phone that reads the durable record (the editor, the Backlog).
 */
import {
  cleanIntentRow, DEFAULT_GRACE_MIN, nextFireAt, ORIGIN_SCHEDULE_BUILD, ORIGIN_SCHEDULE_SWEEP, ORIGIN_SCHEDULE_WORK, ruleRecurs,
  type BacklogItem, type HostMessage, type Intent, type IntentPatch, type ItemDetailsPatch, type LaunchIntent, type ScheduleEntry, type ScheduleRule,
} from "@waterplane/shared";
import type { Desk, DemoModel } from "./model.ts";

const STATE = { queued: "queued", running: "running", done: "done", failed: "failed" } as const;

/** The next time a rule comes round; a rule with none (a pace nobody has read) has no time, never a wrong one. */
const nextOf = (rule: ScheduleRule, now: number): number | null => { try { return nextFireAt(rule, now); } catch { return null; } };

/** The desktop keeps the follow-up flag on the record only; the demo keeps it on the row its record is made from. */
export type Flagged = BacklogItem & { flagWhenDone?: boolean };

function twinOf(it: BacklogItem, now: number): Intent | null {
  return cleanIntentRow({
    id: it.id, cwd: it.repoDir, createdAt: it.createdAt, order: it.order, payload: { kind: "prompt", steps: [it.text] },
    target: it.targetSessionId ? { kind: "session", sessionId: it.targetSessionId } : { kind: "repo", fresh: true },
    trigger: it.at ? { kind: "at", rule: it.at.rule, graceMin: it.at.graceMin } : { kind: "idle" },
    state: STATE[it.status], label: it.label, headline: it.headline, headlineBy: it.headlineBy, category: it.category, estimate: it.estimate, value: it.value,
    manual: it.manual, auto: true, serial: it.targetSessionId ? undefined : true, pinned: it.autoFire || undefined, resume: it.resume, closeWhenDone: it.closeWhenDone, flagWhenDone: (it as Flagged).flagWhenDone, sessionId: it.sessionId,
    ...(it.at && it.status === "queued" ? { nextAt: it.at.nextAt ?? nextOf(it.at.rule, now) } : {}),
    startedAt: it.startedAt, settledAt: it.finishedAt, ...(it.finishedAt ? { result: { at: it.finishedAt, ok: it.status === "done" } } : {}),
  }, now);
}

/** A rule's record, as the host's `scheduleToIntent` makes it. */
function ruleTwin(e: ScheduleEntry, now: number): Intent | null {
  const a = e.action, paused = !e.enabled && ruleRecurs(e.rule);
  const what = a.kind === "build" ? { cwd: a.repoDir, payload: { kind: "build", buildId: a.buildId, params: a.params }, target: { kind: "shell" }, origin: ORIGIN_SCHEDULE_BUILD }
    : a.kind === "fanout" ? { cwd: a.dirs[0], payload: { kind: "prompt", steps: [a.text] }, target: { kind: "repos", dirs: a.dirs }, launch: a.launch, origin: ORIGIN_SCHEDULE_SWEEP }
    : { cwd: a.repoDir, payload: { kind: "prompt", steps: a.steps?.length ? a.steps : [a.text] }, target: { kind: "repo", fresh: true }, label: a.label, auto: a.autoFire !== false, launch: a.launch, origin: ORIGIN_SCHEDULE_WORK };
  return cleanIntentRow({
    id: e.id, createdAt: e.createdAt, title: e.name, state: e.running ? "running" : "queued", ...what,
    trigger: { kind: "at", rule: e.rule, graceMin: e.graceMin, keepAfterRun: e.keepAfterRun, ...(paused ? { paused } : {}) },
    nextAt: e.enabled ? e.nextAt ?? nextOf(e.rule, now) : null, lastOccurrence: e.lastOccurrence, ...(e.lastResult ? { result: e.lastResult } : {}),
  }, now);
}

const OPENING = { waiting: "queued", opening: "starting", done: "done", failed: "failed", canceled: "canceled" } as const;
/** A new session that waits for the files its words name. */
function launchTwin(l: LaunchIntent, now: number): Intent | null {
  return cleanIntentRow({
    id: l.id, cwd: l.cwd, createdAt: l.createdAt, title: l.title, payload: { kind: "prompt", steps: [l.prompt] }, target: { kind: "repo", fresh: true },
    trigger: { kind: "files", needs: l.needs, deadlineAt: l.deadlineAt }, state: OPENING[l.state], missing: l.missing, sessionId: l.sessionId,
    settledAt: l.settledAt, ...(l.settledAt ? { result: { at: l.settledAt, ok: l.state === "done", detail: l.reason } } : {}),
  }, now);
}

export function backlogFrame(m: DemoModel): Extract<HostMessage, { t: "backlog.list" }> {
  return { t: "backlog.list", items: m.backlog?.items ?? [], auto: m.backlog?.auto ?? false, idleMs: m.backlog?.idleMs ?? 60_000 };
}

export function intentsFrame(m: DemoModel, now: number, own: Intent[] = m.intents ?? []): Extract<HostMessage, { t: "intent.list" }> {
  const has = new Set(own.map((i) => i.id));
  const made = [...(m.backlog?.items ?? []).map((it) => twinOf(it, now)), ...(m.schedules ?? []).map((e) => ruleTwin(e, now)), ...(m.launches ?? []).map((l) => launchTwin(l, now))];
  return { t: "intent.list", edits: true, intents: [...own, ...made.filter((i): i is Intent => !!i && !has.has(i.id))] };
}

/** Both lists, after anything changed an item. */
export function sayBacklog(d: Desk): void {
  d.broadcast(backlogFrame(d.m));
  d.broadcast(intentsFrame(d.m, d.now()));
}

/** An edited item: the change on both halves. False when it is not one that waits. */
export function patchItem(d: Desk, id: string, p: IntentPatch, details?: ItemDetailsPatch): boolean {
  const it = (d.m.backlog?.items ?? []).find((x) => x.id === id);
  const own = (d.m.intents ??= []);
  let row = own.find((x) => x.id === id);
  if (!row && it) { const made = twinOf(it, d.now()); if (made) { own.push(made); row = made; } }
  if (!row || (row.state !== "queued" && row.state !== "blocked")) return false;
  const { closeWhenDone, flagWhenDone, launch, trigger, ...rest } = p;
  Object.assign(row, Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)));
  if (trigger) row.trigger = trigger;
  if (closeWhenDone !== undefined) row.closeWhenDone = closeWhenDone ?? undefined;
  if (flagWhenDone !== undefined) row.flagWhenDone = flagWhenDone ?? undefined;
  if (launch !== undefined) row.launch = launch ?? undefined;
  // `""` clears, absent says nothing; a name a person saves is theirs.
  const said = Object.fromEntries(Object.entries(details ?? {}).map(([k, v]) => [k, v || undefined]));
  const named = { ...said, ...(details?.headline !== undefined ? { headlineBy: details.headline ? "hand" as const : undefined } : {}) };
  Object.assign(row, named);
  if (it) {
    const t = row.trigger;
    const at = t.kind === "at" ? { rule: t.rule, graceMin: t.graceMin ?? DEFAULT_GRACE_MIN, nextAt: nextOf(t.rule, d.now()) } : undefined;
    Object.assign(it, {
      ...(row.payload.kind === "prompt" ? { text: row.payload.steps[0] ?? it.text } : {}), repoDir: row.cwd, label: row.label, headline: row.headline, headlineBy: row.headlineBy, category: row.category, estimate: row.estimate, value: row.value,
      manual: row.manual || undefined,
      targetSessionId: row.target.kind === "session" ? row.target.sessionId : undefined, at,
    });
  }
  sayBacklog(d);
  return true;
}
