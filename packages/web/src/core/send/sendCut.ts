/**
 * **A chain or a sweep the queue refused PART-WAY** (`dispatchIntent`'s
 * session and one-at-a-time sweep arms, `useSend.tsx`).
 *
 * Both arms queue one row per step (or per repo) in a loop, and `queueBacklog`
 * can say no on the k-th row although `guardChain` passed every step before the
 * first was sent: the refusal reads the queue, and the loop's own rows can
 * change it — a row added past `OUTBOX_CAP` FAILS the oldest live row, which
 * may be the upload a later step names. So the refusal is only knowable
 * mid-loop, and the arm has to say what it has already done.
 *
 * It used to toast "its words are still in the box" and return false: the
 * sheet kept the WHOLE chain while steps 1..k were already queued, so the next
 * Send queued them a second time. Now:
 *   • nothing queued yet ⇒ `false`, and the box keeps every word (true);
 *   • k queued ⇒ the rows stay queued, and the box keeps ONLY what was not —
 *     the remaining steps (a chain) or the remaining repos (a sweep). A chain
 *     whose first step went NOW keeps the rest on `when it's free`, so a later
 *     Send files them behind the steps already pinned rather than typing step
 *     k+1 into the session ahead of them.
 * The caller retires what the sheet was opened from (`seedAfterCut`): its words
 * are now in the queue and the box, and nowhere else.
 *
 * Pure: no React, no socket, no storage (`sendCut.test.mjs`).
 */
import type { SendIntent, SendSeed, SendTarget, SendWhen } from "../../sendIntent.ts";

/** What stays in the Send sheet after a part-way refusal: only what was NOT queued. */
export interface SendKeep {
  prompts: string[];
  target: SendTarget;
  when: SendWhen;
}

/** `dispatchIntent`'s answer: true = all of it went, false = none (the box keeps it all), a keep = part. */
export type DispatchResult = boolean | SendKeep;

/** What the arm says, and what it returns. */
export interface SendCut {
  said: string;
  result: false | SendKeep;
}

const span = (from: number, to: number): string => (from === to ? `step ${from}` : `steps ${from}–${to}`);

/**
 * A chain into a session refused at step `queued + 1` (1-based) of `steps`.
 * `queued` counts the steps already in the queue, the first one included when
 * it went now through `submitInput`.
 */
export function chainCut(i: SendIntent, steps: readonly string[], queued: number): SendCut {
  if (queued <= 0) return { said: "that chain could not be kept — nothing was sent; its words are still in the box", result: false };
  const n = steps.length;
  const rest = steps.slice(queued);
  const wasNow = i.when.kind !== "idle";
  return {
    said: `${span(1, queued)} of ${n} kept; ${span(queued + 1, n)} could not be — only ${rest.length > 1 ? "those are" : "that is"} left in the box`
      + (wasNow ? ", set to when it's free so the order holds" : ""),
    result: { prompts: rest, target: i.target, when: wasNow ? { kind: "idle" } : i.when },
  };
}

/** A one-at-a-time sweep refused at repo `queued + 1` of `dirs`. Every repo carries the whole chain. */
export function sweepCut(i: SendIntent, steps: readonly string[], dirs: readonly string[], queued: number): SendCut {
  if (queued <= 0 || i.target.kind !== "repos") return { said: "that sweep could not be kept — nothing was sent; its words are still in the box", result: false };
  const left = dirs.length - queued;
  return {
    said: `in the backlog of ${queued} of ${dirs.length} repos; the other ${left} could not be — the box now aims only at ${left > 1 ? "those" : "that one"}`,
    result: { prompts: [...steps], target: { ...i.target, dirs: dirs.slice(queued) }, when: i.when },
  };
}

/**
 * The seed after a part-way send: its sources are retired by the caller, so it
 * may no longer name them — a second Send must not retire them again, and
 * `onPosted` (which clears the compose box the sheet came from) must not run a
 * second time over words typed since.
 */
export function seedAfterCut(seed: SendSeed, keep: SendKeep): SendSeed {
  // The words too, not only the source: the sheet falls back to `seed.prompts` when it remounts on
  // an empty draft slot, and the whole chain coming back would queue steps 1..k a second time.
  return { ...seed, prompts: [...keep.prompts], target: keep.target, when: keep.when, ackId: undefined, onPosted: undefined, edit: undefined };
}
