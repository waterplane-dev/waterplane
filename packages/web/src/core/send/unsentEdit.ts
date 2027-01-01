/**
 * **The Send sheet opened ON a message still on this phone**: what it says, where it goes and when, read off the
 * queue's own row, and what a save of it does. Pure (`unsentEdit.test.mjs`); the effects are `settleEdit.ts`.
 *
 * Changed words alone stay the SAME message: rewritten in place, under its own ackId. Any other change is a new send
 * through `dispatchIntent` that replaces the row, as every rewrite of an unsent message was before.
 */
import type { Intent, LaunchOpts, SessionInfo } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox";
import { editChanges, editTouched, inboxRefs, itemSteps, sendBlocker, sendLabel, targetOf, whenOf, type OpenedOn, type SendIntent, type SendNames, type SendSeed, type SendTarget, type UnsentEdit } from "../../sendIntent.ts";
import { seedRewriteRefusal } from "../../relayedRow.ts";
import { isEditableEntry, opensInSheet } from "../queue/outboxEntry.ts";
import { mayHaveRun, typedNotSent } from "../queue/phase.ts";
import { seedFromSchedule } from "./sendSeeds.ts";

/** What the row will do, as the sheet's answers. `null`: it holds no words of a person's (a file, an answer, a build). */
function readRow(e: OutboxEntry): (OpenedOn & { scheduleId?: string }) | null {
  if (!opensInSheet(e)) return null;
  if (e.mode === "backlog") {
    return {
      prompts: [...(e.steps ?? [e.text])],
      target: e.targetSessionId ? { kind: "session", sessionId: e.targetSessionId, cwd: e.cwd } : {
        kind: "repo", cwd: e.cwd,
        ...(e.resume ? { resume: true } : {}), ...(typeof e.closeWhenDone === "boolean" ? { closeWhenDone: e.closeWhenDone } : {}),
        ...(e.flagWhenDone ? { flagWhenDone: true } : {}), ...(e.budget ? { budget: e.budget } : {}), ...(e.launch ? { launch: e.launch } : {}),
      },
      when: { kind: e.hold ? "held" : e.fire ? "now" : "idle" },
    };
  }
  if (e.mode !== "op") {
    return {
      prompts: [e.text],
      // Chained behind an open that has not landed: its session has no id yet.
      target: e.pendingCreate ? { kind: "repo", cwd: e.cwd } : { kind: "session", sessionId: e.sessionId, cwd: e.cwd },
      when: { kind: e.holdUntilIdle ? "idle" : "now" },
    };
  }
  const op = e.op;
  if (op?.t === "session.create") {
    return {
      prompts: [op.prompt ?? ""], sequential: !!e.serial, when: { kind: "now" },
      target: { kind: "repo", cwd: op.cwd, ...(op.resume ? { resume: true } : {}), ...(op.budget ? { budget: op.budget } : {}), ...(op.launch ? { launch: op.launch } : {}) },
    };
  }
  if (op?.t === "fanout.run" && "dirs" in op) {
    return {
      prompts: [op.text], sequential: false, when: { kind: "now" },
      target: { kind: "repos", dirs: op.dirs, ...(op.budget ? { budget: op.budget } : {}), ...(op.launch ? { launch: op.launch as LaunchOpts } : {}), ...(op.flagWhenDone ? { flagWhenDone: true } : {}) },
    };
  }
  if (op?.t === "intent.post" && op.intent.payload.kind === "prompt") {
    // A draft is the row's own fields; what is absent reads as it does on a row.
    const row = { target: { kind: "repo" }, ...op.intent } as Intent;
    return { prompts: [...itemSteps(row)], target: targetOf(row), when: whenOf(row) };
  }
  if (op?.t === "schedule.save" && op.entry.action.kind !== "build") {
    const s = seedFromSchedule(op.entry);
    return s.target && s.when ? { prompts: s.prompts ?? [""], target: s.target, when: s.when, scheduleId: op.entry.id } : null;
  }
  return null;
}

/**
 * The seed for one unsent message, or null for a row without words. A session that closed is re-aimed at its repo, as
 * it always was; with no list of sessions to look in (`known`) nothing says it closed, so it keeps its own.
 */
export function seedFromUnsent(e: OutboxEntry, sessions: readonly SessionInfo[], known: boolean, o: { repair?: boolean } = {}): SendSeed | null {
  const row = readRow(e);
  if (!row) return null;
  const { scheduleId, ...was } = row;
  const t = was.target;
  const gone = t.kind === "session" && known && !sessions.some((s) => s.id === t.sessionId && s.running);
  const target: SendTarget = gone ? { kind: "repo", cwd: t.cwd } : t;
  const opened: OpenedOn = { ...was, target }, sends = gone || e.status === "failed";
  return {
    ...opened, cwdHint: e.cwd || ("cwd" in target ? target.cwd : null), ackId: e.ackId, repair: !!o.repair, openAfter: true,
    ...(scheduleId ? { scheduleId } : {}),
    origin: e.status === "failed" ? "This one never went" : "Not sent yet",
    edit: { kind: "unsent", id: e.ackId, was: opened, ...(sends ? { sends: true } : {}) },
    // The row holds the words until they are saved or sent.
    boxKeeps: true,
  };
}

/** It goes nowhere by itself and cannot have run: unchanged words may be sent again. */
export function resendable(edit: UnsentEdit, outbox: readonly OutboxEntry[], now: number): boolean {
  const e = outbox.find((x) => x.ackId === edit.id);
  return !!edit.sends && !!e && !mayHaveRun(e, now) && !typedNotSent(e);
}

/** What a save does: nothing, the same message with other words, or a new send in its place. */
export function unsentSave(i: SendIntent, edit: UnsentEdit, e: OutboxEntry | undefined): "nothing" | "words" | "send" {
  const c = editChanges(i, edit);
  if (edit.sends) return "send";
  if (!editTouched(c)) return "nothing";
  if (c.when || c.target || c.budget || c.details.length || !e || !isEditableEntry(e)) return "send";
  const steps = i.prompts.filter((p) => p.trim()), named = inboxRefs(edit.was.prompts.join("\n"));
  // A file named only now has to arrive before the words: the send path puts it ahead of them, a rewrite would not.
  return (steps.length === 1 || e.mode === "backlog") && inboxRefs(steps.join("\n")).every((f) => named.includes(f)) ? "words" : "send";
}

export const UNSENT_GOING = "This message is being sent right now, so it can't be changed.";
export const UNSENT_TAP = "Several repos can't wait for your tap. Pick one repo, or another time.";
export const UNSENT_BACK = "The background link is handing this message back. Try again in a moment.";
export const UNSENT_SAVED = "Saved. The same message, and it has not been sent yet.";

/** Why it can't be saved. `rule` is the rule an unsent rule save is about. */
export function unsentBlocker(i: SendIntent, edit: UnsentEdit, outbox: readonly OutboxEntry[], preview: number | null, rule: Intent | null): string | null {
  const e = outbox.find((x) => x.ackId === edit.id);
  // The words may be running already: saved again, they would run twice.
  const ran = seedRewriteRefusal(edit.id, outbox) ?? (e?.status === "pending" ? UNSENT_GOING : null);
  if (ran) return ran;
  if (unsentSave(i, edit, e) === "nothing") return null;
  return i.when.kind === "held" && i.target.kind === "repos" ? UNSENT_TAP : sendBlocker(i, preview, rule);
}

export const unsentLabel = (i: SendIntent, edit: UnsentEdit, outbox: readonly OutboxEntry[], names: SendNames, preview: number | null): string =>
  (unsentSave(i, edit, outbox.find((x) => x.ackId === edit.id)) !== "send" || i.when.kind === "held" ? "Save" : sendLabel(i, names, preview));
