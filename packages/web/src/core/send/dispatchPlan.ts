/**
 * **The pure half of `dispatchIntent`** (`useSend.tsx`): the frames, drafts
 * and sentences each arm builds, with none of its sends.
 *
 * Every send, guard, `track` and slot ask stays in the hook, in the order it
 * always ran; this file only computes what those calls are handed. Ids are
 * minted by the hook (at the moment they always were) and passed in, so nothing
 * here can mint a second one. `wireLaunch` is the hook's own gate, handed
 * over: a launch reaches the wire only through it (`sendlaunch.test.mjs` reads
 * this file for that).
 *
 * Pure: no React, no socket, no storage. Imports carry `.ts` for `node --test`
 * (`dispatchPlan.test.mjs`).
 */
import { whenAt } from "../../waiting/times.ts";
import type { ClientMessage, Intent, IntentDraft, IntentPatch, IntentTarget, LaunchOpts } from "@waterplane/shared";
import { flagWhenDoneOf, type SendIntent, type SendTarget, type SendWhen } from "../../sendIntent.ts";
import { derivedNames } from "./editPlan.ts";

type Wire = (o: LaunchOpts) => LaunchOpts;
type AtWhen = Extract<SendWhen, { kind: "at" }>;
type AfterWhen = Extract<SendWhen, { kind: "after" }>;
type SessionTarget = Extract<SendTarget, { kind: "session" }>;

/** The chain as it is sent: trimmed, blanks dropped; its head and the 40-char label. */
export function sendSteps(prompts: readonly string[]): { steps: string[]; first: string; label: string } {
  const steps = prompts.map((p) => p.trim()).filter(Boolean);
  const first = steps[0] ?? "";
  return { steps, first, label: first.slice(0, 40) };
}

export const kindOf = (t: string) => (t.trimStart().startsWith("/") ? "command" as const : "prompt" as const);

/** ` · N turns` for a chain, nothing for one prompt. */
const turns = (n: number): string => (n > 1 ? ` · ${n} turns` : "");

/**
 * `IntentPatch` carries no budget, so a changed one rides `backlog.update`, sent BEFORE the patch: the patch can
 * start the row, and a started one is born with the cap it had. Empty when it did not change, and for a session,
 * whose budget is its own.
 */
export function budgetFrames(i: SendIntent, editing: Intent): ClientMessage[] {
  if (i.target.kind !== "repo" && i.target.kind !== "repos") return [];
  const asked = i.target.budget ?? null;
  return JSON.stringify(asked) === JSON.stringify(editing.budget ?? null) ? [] : [{ t: "backlog.update", id: editing.id, budget: asked }];
}

/** The `intent.update` patch that re-decides the schedule the sheet was opened ON (a backlog item is `editPlan.ts`'s). */
export function editPatchOf(i: SendIntent, steps: string[], editing: Intent, wireLaunch: Wire): IntentPatch {
  return {
    // The whole decision, not just the trigger: the words may have been
    // rewritten in the same breath as the time. Every field is an ABSOLUTE
    // value (`IntentPatch`), so a replay lands the same row in the same state.
    payload: { kind: "prompt", steps },
    trigger: i.when.kind === "after"
      ? { kind: "after", id: i.when.id, onlyIfOk: i.when.onlyIfOk, title: i.when.title }
      // A clock reaches this route only aimed at a SESSION (`whenRoute`).
      : i.when.kind === "at"
        ? { kind: "at", rule: i.when.rule, graceMin: i.when.graceMin }
        : { kind: i.when.kind === "now" ? "now" : "idle" },
    target: i.target.kind === "session" ? { kind: "session", sessionId: i.target.sessionId } : { kind: "repo" },
    cwd: i.target.kind === "session" ? i.target.cwd : i.target.kind === "repo" ? i.target.cwd : undefined,
    resume: i.target.kind === "repo" ? !!i.target.resume : undefined,
    // Absolute like every field here: `null` is "follow the global" — the
    // seed carried the row's own answer in, so an untouched choice re-sends it.
    closeWhenDone: i.target.kind === "repo" ? i.target.closeWhenDone ?? null : undefined,
    // Absolute too: `null` clears a tick the seed carried in and was taken off.
    flagWhenDone: i.target.kind === "repo" ? flagWhenDoneOf(i.target, i.when) ?? null : undefined,
    // The *model* row, absolute like the rest: `null` is "back on the
    // defaults", and the seed carried the row's own launch in, so an
    // untouched choice re-sends it. Gated like every create (`wireLaunch`).
    launch: i.target.kind === "repo" ? (i.target.launch ? wireLaunch(i.target.launch) : null) : undefined,
    holdForHost: i.when.kind === "at" ? !!i.when.waitUntilFree : undefined,
    // A name somebody gave it is not this form's to change.
    ...derivedNames(editing, steps[0] ?? ""),
  };
}

/** ── at a wall-clock time, AIMED AT A SESSION: the `intent.post` draft. */
export function clockSessionDraft(t: SessionTarget, w: AtWhen, steps: string[], label: string, id: string): IntentDraft {
  return {
    id,
    cwd: t.cwd,
    payload: { kind: "prompt", steps },
    target: { kind: "session", sessionId: t.sessionId },
    trigger: { kind: "at", rule: w.rule, graceMin: w.graceMin },
    holdForHost: w.waitUntilFree || undefined,
    // A row aimed at one session by hand is exempt from the global
    // auto-fire switch and never from the account's budget.
    auto: true,
    pinned: true,
    label,
  };
}

/** `at` is `previewOf(when)`: null while the window it waits for has no reading. */
export function clockSessionToast(offline: boolean, steps: number, at: number | null): string {
  const chain = turns(steps);
  const when = at != null ? whenAt(at, Date.now()) : "when its window opens";
  return offline
    ? `Not sent yet${chain} — it reaches the desktop when the link is back, then waits for ${when}`
    : `It starts by itself${chain}: ${when} — it goes to that session, or to its conversation reopened if the session has gone`;
}

/**
 * Re-saving a row that HAD a cap with the field blanked is a CLEAR, and
 * only `null` says so: `schedule.save` upserts, and an absent budget there
 * keeps the stored one (an older bundle never heard of budgets).
 */
export function scheduleCleared(editing: Intent | null, target: SendTarget): { budget?: null } {
  return editing?.budget && !(target.kind === "repo" || target.kind === "repos" ? target.budget : undefined)
    ? { budget: null } : {};
}

/** What a saved schedule SAYS: a plain toast, or a receipt whose Open lands on that repo's list or on the group the new item is in. */
export type ScheduleNote =
  | { kind: "toast"; text: string }
  | { kind: "receipt"; text: string; open: "backlog" | "schedules" };

/**
 * **Where it actually lands, said at the moment of saving.** A one-off
 * aimed at ONE repo is a row in that repo's backlog wearing a clock
 * (`isTimedWorkRow`), not a schedule card; a rule that RECURS and a SWEEP
 * keep the sentence they always had. `where` is ` in <repo>` for a timed
 * one-off, empty otherwise.
 */
export function scheduleNote(o: { sweep: boolean; steps: number; timed: boolean; offline: boolean; where: string; nextAt: number | null | undefined }): ScheduleNote {
  const chain = turns(o.steps);
  if (o.sweep && o.steps > 1) return { kind: "toast", text: `the first step starts at its time — a sweep is ONE prompt, so the other ${o.steps - 1} were dropped` };
  if (o.timed) return {
    kind: "receipt",
    text: o.offline
      ? `Not sent yet${chain}. It is saved to the backlog when the link is back.`
      : `It starts by itself${o.where}${chain}: ${o.nextAt != null ? whenAt(o.nextAt, Date.now()) : "when its window opens"}. It is in the backlog.`,
    // The row is a backlog row: Open lands on that repo's backlog.
    open: "backlog",
  };
  if (o.offline) return { kind: "toast", text: `not sent yet${chain} — the schedule is saved when the link is back` };
  return {
    kind: "receipt",
    text: o.nextAt != null
      ? `It starts by itself${chain}: ${whenAt(o.nextAt, Date.now())}.`
      : `It starts by itself${chain}, once the first usage reading is in (about a minute).`,
    // Open lands on the group the new item is in, so it is in view.
    open: "schedules",
  };
}

/** Defence behind `sendBlocker`'s refusal: a chained sweep would drop every step after the first. */
export const sweepChainRefusal = (steps: number): string =>
  `a sweep is ONE prompt — the other ${steps - 1} step${steps === 2 ? "" : "s"} would be dropped, so nothing was sent`;

/**
 * ── after another item: the chained row's draft, and the lane its upload
 * guard and queue entry use. `id` is the hook's mint — the at-most-once key for
 * the row's whole LIFE.
 */
export function chainDraftOf(i: SendIntent, w: AfterWhen, steps: string[], label: string, id: string, wireLaunch: Wire): { draft: IntentDraft; cwd: string; lane: string } {
  const cwd = i.target.kind === "repos" ? i.target.dirs[0] ?? "" : i.target.cwd;
  const target: IntentTarget = i.target.kind === "session"
    ? { kind: "session", sessionId: i.target.sessionId }
    : i.target.kind === "repos"
      ? { kind: "repos", dirs: i.target.dirs }
      // Bare `{kind:"repo"}`, normalised to `fresh: true` by `cleanTarget`.
      : { kind: "repo" };
  const draft: IntentDraft = {
    // Client-minted, and the at-most-once key for the row's whole LIFE.
    id,
    cwd,
    // The whole chain, delivered one turn at a time by `deliverChain`.
    payload: { kind: "prompt", steps },
    target,
    trigger: { kind: "after", id: w.id, onlyIfOk: w.onlyIfOk, title: w.title },
    // `backlogDraft`'s reading of the same two flags.
    serial: i.target.kind === "session" ? undefined : true,
    auto: true,
    pinned: i.target.kind === "session" ? true : undefined,
    resume: i.target.kind === "repo" ? i.target.resume : undefined,
    closeWhenDone: i.target.kind === "repo" ? i.target.closeWhenDone : undefined,
    flagWhenDone: flagWhenDoneOf(i.target, i.when),
    // Born with its cap (`Intent.budget`); a session target has no field for one.
    budget: i.target.kind === "repo" || i.target.kind === "repos" ? i.target.budget : undefined,
    ...((i.target.kind === "repos" || i.target.kind === "repo") && i.target.launch ? { launch: wireLaunch(i.target.launch) } : {}),
    label,
  };
  const lane = i.target.kind === "session" ? i.target.sessionId : cwd;
  return { draft, cwd, lane };
}

export function chainToast(offline: boolean, steps: number, title: string | undefined): string {
  const chain = turns(steps);
  const waits = title ? `“${title}”` : "the item before it";
  return offline
    ? `Not sent yet${chain} — it reaches the desktop when the link is back, then waits for ${waits}`
    : `It starts by itself${chain} — after ${waits} finishes`;
}

/** A live session's receipt. `queued` = some step went offline, or the link is not open now. */
export function sessionSendToast(queued: boolean, idle: boolean, steps: number): string {
  const rest = steps > 1 ? ` · ${steps - 1} more after it` : "";
  return queued ? `not sent yet — it reaches the desktop when the link is back${rest}`
    : idle ? `on the desktop — it starts by itself when this session is free${rest}`
      : `sent${rest}`;
}

/** A repo, *when it's free*: one backlog item carrying the whole chain. */
export function repoIdleToast(offline: boolean, steps: number): string {
  const chain = turns(steps);
  return offline ? `Not sent yet${chain} · it reaches the desktop when the link is back`
    // The same clause the button used ("when this repo is free").
    : `It starts by itself${chain} · a new session when this repo is free`;
}

/** A sweep, all at once: the fan-out's own message. `cols`/`rows`: the size its sessions open at. */
export function sweepOp(t: Extract<SendTarget, { kind: "repos" }>, when: SendWhen, text: string, launch: LaunchOpts, size: { cols: number; rows: number }) {
  return {
    t: "fanout.run" as const, dirs: t.dirs, text, launch, ...(t.budget ? { budget: t.budget } : {}),
    ...(flagWhenDoneOf(t, when) ? { flagWhenDone: true } : {}), cols: size.cols, rows: size.rows,
  };
}

/** A sweep, all at once (the fan-out). */
export function sweepNowToast(offline: boolean, steps: number, dirs: number): string {
  if (steps > 1) return `a sweep is ONE prompt — the other ${steps - 1} steps were dropped`;
  return offline ? "not sent yet — the sweep runs when the link is back" : `fanning out to ${dirs} repo${dirs === 1 ? "" : "s"}`;
}

/** A sweep, one at a time: one item per REPO, each carrying the whole chain. */
export function sweepQueuedToast(offline: boolean, added: number, steps: number): string {
  const chain = steps > 1 ? ` · ${steps} turns each` : "";
  return offline ? `Not sent yet · ${added} repo${added === 1 ? "" : "s"}${chain} when the link is back`
    : `In the backlog of ${added} repo${added === 1 ? "" : "s"}${chain} — one at a time in each`;
}
