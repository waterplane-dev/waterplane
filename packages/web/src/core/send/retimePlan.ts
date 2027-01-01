/**
 * **The pure half of `retimeMany`** (`useSend.tsx`): one new WHEN for many rows
 * that exist, as the frames to send, the one receipt to say, and the slot ask
 * to expect. The hook keeps the two effects — `expectSlotAsk` and the
 * `liveSendAll` that sends `frames` with `toast` — in the order it always had.
 *
 * Pure: no React, no socket. Each argument is what the hook read at the same
 * moment (its render's `intents`, `usage`, the queue's `budget`).
 */
import { describeRule, repoShown, type BudgetVerdict, type ClientMessage, type Intent, type IntentPatch, type RepoTarget, type UsageInfo } from "@waterplane/shared";
import { RETIME_NOW_SEG, budgetHeldIds, fmtWhen, previewOf, whenWords, type SendWhen } from "../../sendIntent.ts";
import { retimeQueuedToast, retimeToast } from "../../backlogFilter.ts";
import { baseName } from "../../format.ts";
import { holdPatch } from "./editPlan.ts";

export interface RetimeCtx {
  intents: readonly Intent[];
  usage: UsageInfo | null;
  budget: { verdict: BudgetVerdict } | null;
  repoForCwd(cwd: string): RepoTarget | null;
}

export interface RetimePlan {
  frames: ClientMessage[];
  toast: string;
  /** The slot check's ask, or null when the move carries no clock. */
  slotAsk: { id: string; cwd: string } | null;
}

/** The trigger every re-timed row gets. `held` is the edit sheet's answer alone; the bulk editor does not draw it. */
export function retimeTrigger(w: SendWhen): IntentPatch["trigger"] {
  return w.kind === "at"
    ? { kind: "at", rule: w.rule, graceMin: w.graceMin }
    : w.kind === "after"
      ? { kind: "after", id: w.id, onlyIfOk: w.onlyIfOk, title: w.title }
      : { kind: w.kind === "now" ? "now" : "idle" };
}

export function retimePlan(ids: string[], w: SendWhen, ctx: RetimeCtx): RetimePlan {
  const { intents, usage, budget, repoForCwd } = ctx;
  const trigger = retimeTrigger(w);
  const words = w.kind === "at" ? describeRule(w.rule) : w.kind === "now" ? RETIME_NOW_SEG : whenWords(w, previewOf(w, usage ?? undefined));
  // With no clock the rows move from the clock list to their repo's ⌛ chip,
  // and the receipt says so — four rows re-timed to "now" read as gone.
  const repoNames = [...new Set(ids.flatMap((id) => {
    const cwd = intents.find((x) => x.id === id)?.cwd;
    const repo = cwd ? repoForCwd(cwd) : null;
    const name = repo ? repoShown(repo) : cwd ? baseName(cwd) : "";
    return name ? [name] : [];
  }))];
  // The *held until* clause only when the budget holds one of THESE rows — a
  // row already let past it (`pastBudget`) is not waiting for it.
  const held = budget?.verdict.blocked && budgetHeldIds(ids, intents).length > 0
    ? (budget.verdict.resumeAt ? fmtWhen(budget.verdict.resumeAt) : "it clears") : null;
  const toast = w.kind === "at" ? retimeToast(ids.length, words) : retimeQueuedToast(ids.length, words, repoNames, held);
  // The slot check's ask: once the list carries the new clock, the moved rows
  // may run beside others (`slotAskStore.ts`). They share one clock, so the
  // first row's slot is all of theirs.
  const firstCwd = w.kind === "at" ? intents.find((x) => x.id === ids[0])?.cwd : undefined;
  const firstId = ids[0];
  const slotAsk = firstCwd && firstId ? { id: firstId, cwd: firstCwd } : null;
  const frames: ClientMessage[] = ids.map((id) => ({
    t: "intent.update", id,
    patch: {
      trigger, ...(w.kind === "at" ? holdPatch(w) : {}),
      // A held item given a time is let go, or it would keep waiting for a tap under a receipt that says when it starts.
      ...(intents.find((x) => x.id === id)?.manual ? { manual: false, pinned: true } : {}),
    },
  }));
  return { frames, toast, slotAsk };
}
