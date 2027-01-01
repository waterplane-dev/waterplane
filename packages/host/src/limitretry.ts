/**
 * **When to try a limit-blocked session again — and when to stop.**
 *
 * Lifted out of `SessionManager` as a pure decision for the reason
 * `sessionSearch.ts` was: what it answers is arithmetic
 * over four numbers, the failure it had was invisible on a screen, and the
 * sentence worth having when it rots is "this cadence gives up before the reset
 * it is waiting for" rather than "the session never came back".
 *
 * ── The failure this replaces ────────────────────────────────────────────────
 *
 * A WEEKLY wall was scheduled as *now + 5 s, then every ten minutes*, bounded by
 * an attempts cap of 24. The 5 s had a good argument behind it — a weekly
 * banner prints a bare clock time with no date, so the reset it resolves to is
 * the wrong day, and a plan that has just been upgraded serves immediately, so
 * probing is worth one attempt. The cadence behind it did not: twenty-four
 * attempts ten minutes apart is under four hours, and a weekly window resets
 * DAYS later. Every weekly wall therefore ran out of attempts on the same
 * afternoon, emitted `gaveup`, and the conversation stayed shut until somebody
 * reopened it by hand — while the phone had been told it would come back.
 *
 * Three rules replace it, and each one is a thing that was being conflated:
 *
 *  1. **A DATED reset is trusted, weekly or not.** What is unreliable is a bare
 *     time scraped off a screen, not the instant the CLI recorded in its own log
 *     (`limitlog.ts`'s `resetsAt`). Those were being thrown away together.
 *  2. **Waiting is not churn.** With no dated reset the delay WIDENS —
 *     `LADDER_MS` — instead of hammering a flat cadence: a few quick probes for
 *     the cases that resolve immediately, then hours between attempts, which is
 *     the right rate for something that resets next week.
 *  3. **Patience is a CLOCK, not a count.** The attempts cap is a churn guard
 *     and says nothing about how long a wall may last; `giveUpMs` is the bound
 *     that means what "stop waiting" should mean. A session may now wait out a
 *     weekly window and still stop rather than retrying for ever.
 *
 * A fourth came later (owner, 2026-10-31): **a weekly wall's bare clock time is
 * a LOWER BOUND, re-armed daily** (`daily`). A weekly notice that prints only
 * "7pm" names the earliest moment the window can lift; the day is unknown. It
 * used to be thrown away, leaving only the blind ladder. It is now waited for
 * as the next occurrence of that time, and an attempt there that finds the wall
 * still standing re-arms at the SAME time the next day: one attempt per day at
 * the earliest possible reset, never a loop.
 *
 * A fifth (owner, 2026-12-31): **no attempt before a reset somebody knows**
 * (`known`). The ladder used to run underneath a dated reset more than six hours
 * away, to notice an early lift; a wall dated 18:00 was asked four times that
 * morning. The ladder is now only for a wall whose end nobody knows.
 */

import { nextLocalOccurrence } from "@waterplane/shared";

/**
 * The widening delay, by attempt index, when nobody has dated the reset.
 *
 * The first rung is short on purpose (an upgraded plan, or a banner left over
 * from a wall that has already lifted, both answer immediately); the last is the
 * cap, and it is the one that has to be small enough that the reset is not
 * missed by much and large enough that a week costs tens of attempts rather than
 * hundreds. Six hours puts the worst case at a quarter-day late on a window
 * measured in days.
 */
export const LADDER_MS: readonly number[] = [
  5_000,
  60_000,
  5 * 60_000,
  30 * 60_000,
  2 * 3_600_000,
  6 * 3_600_000,
];

export interface LimitRetryInput {
  /** Attempts already spent on THIS block (`SessionLimit.attempts`). */
  attempts: number;
  /**
   * The reset as an INSTANT, or null when nobody could date one.
   *
   * A dated instant from the CLI's own log belongs here whether the window is
   * weekly or five-hourly. A weekly notice's bare clock time belongs here too,
   * resolved by the detector to its next occurrence. `known` says which it is.
   */
  resetAt: number | null;
  /**
   * How far `resetAt` can be trusted. Set ⇒ no attempt is ever made before it.
   *
   *  - `dated`: an instant the CLI's own log (or a backend's channel) recorded.
   *  - `daily`: a weekly wall's BARE clock time (no date) — the earliest the window can
   *    lift, on an unknown day. A time already past rolls to its next local occurrence,
   *    so a wall still up at 7pm costs one attempt and is asked again at 7pm tomorrow.
   *
   * Absent: a time read some other way, which may be wrong; the ladder runs under it.
   * The patience clock, the attempts cap and the host-wide hold-off apply to all three.
   */
  known?: "dated" | "daily";
  /** When this block started (`SessionLimit.blockedSince`). */
  blockedSince: number;
  now: number;
  /** Host-wide hold-off: a resume that came back still blocked proves the wall
   *  is up for the ACCOUNT, so no session's next attempt may precede it. */
  holdUntil?: number;
  /** Fire this long after the reset instant, so a clock a second fast does not
   *  spend an attempt on a wall that is still up. */
  buffer: number;
  /**
   * The FIRST rung, when something needs it shorter than five seconds.
   *
   * A knob for the same reason every other timing in this subsystem has one: an
   * e2e cannot sit out a real cadence, and a test that waits for the production
   * delay is a test nobody runs. Absent means `LADDER_MS[0]`; it never affects
   * the rungs after it, so a shortened probe cannot turn the backoff into the
   * flat cadence this module replaced.
   */
  probeMs?: number;
  /**
   * The whole ladder, when a caller has its own.
   *
   * `probeMs`'s argument, one rung further: a test about the SECOND wall cannot
   * sit out a minute any more than one about the first can sit out five
   * seconds. Absent means `LADDER_MS`, which is the only value production ever
   * passes — an override short enough to be sat out is short enough to be the
   * flat cadence this module exists to replace, so it belongs to tests.
   */
  ladder?: readonly number[];
  /** Churn guard. It bounds how MANY times we try, never how long we wait. */
  maxAttempts: number;
  /** Patience. Past this much of one continuous block, stop. */
  giveUpMs: number;
}

export type LimitRetry =
  | { kind: "at"; at: number; why: "probe" | "reset" | "backoff" }
  | { kind: "giveup"; why: string };

/**
 * The next attempt for one blocked session, or the reason there is no next one.
 *
 * `why` on the `at` branch is what the log and the tests read: *probe* is the
 * one cheap early try, *reset* is an instant somebody actually recorded, and
 * *backoff* is the widening wait for a wall nobody dated.
 */
export function nextLimitAttempt(i: LimitRetryInput): LimitRetry {
  // Patience first: a block that has lasted longer than anybody means by "it
  // comes back at the reset" is over, whatever the attempt count says. Stated
  // in whole hours because that is the unit the sentence is read in.
  const blockedFor = i.now - i.blockedSince;
  if (i.blockedSince > 0 && blockedFor >= i.giveUpMs) {
    return { kind: "giveup", why: `blocked for ${Math.round(blockedFor / 3_600_000)}h — longer than this desktop waits out a usage limit` };
  }
  if (i.attempts >= i.maxAttempts) {
    return { kind: "giveup", why: `${i.attempts} attempts on one block — stopping rather than retrying for ever` };
  }
  const floor = Math.max(i.now, i.holdUntil ?? 0);
  // **A reset somebody KNOWS is waited for, however far away, and nothing is typed
  // before it** (owner, 2026-12-31). No early probe and no ladder underneath: each
  // `continue` before the reset is a turn in the conversation the wall has already
  // answered. A wall that lifts early (an upgraded plan) is the person's "resume now".
  if (i.known && i.resetAt != null) {
    const target = i.resetAt + i.buffer;
    // A bare time already past means its next local occurrence: the attempt that fired at
    // today's 7pm and came back blocked gets TOMORROW's 7pm, never an instant that fires at once.
    const at = i.known === "daily" ? nextLocalOccurrence(target, i.now) : target;
    if (at > i.now) return { kind: "at", at: Math.max(floor, at), why: "reset" };
    // A dated instant already past was tried and did not lift: nobody knows any more, so the ladder.
  }
  // Nobody is sure. The ladder checks in, and a reset of unknown origin is waited for only
  // inside the ladder's slowest rung; further out it may simply be wrong (a five-hour notice
  // left in the scrollback resolves to tomorrow), so the ladder runs underneath it.
  const ladder = i.ladder?.length ? i.ladder : LADDER_MS;
  const rung = i.attempts === 0 && i.probeMs != null && i.probeMs > 0
    ? i.probeMs
    : ladder[Math.min(i.attempts, ladder.length - 1)];
  const horizon = ladder[ladder.length - 1];
  // Both exist (the ladder is never empty); a missing rung waits for nothing rather than guess one.
  if (rung === undefined || horizon === undefined) return { kind: "giveup", why: "no retry ladder" };
  const rungAt = i.now + rung;
  const target = i.resetAt != null ? i.resetAt + i.buffer : null;
  const useReset = target != null && target > i.now && (target <= rungAt || target - i.now <= horizon);
  const at = Math.max(floor, useReset ? (target as number) : rungAt);
  return { kind: "at", at, why: useReset ? "reset" : i.attempts === 0 ? "probe" : "backoff" };
}

/**
 * What a session that has just been REOPENED into a wall should count as: the
 * block it was carrying, or a fresh one.
 *
 * Here rather than inline in `markLimitBlocked` because it is the rule that
 * silently defeated everything above it. A reopened conversation re-blocks
 * seconds later, and "a block beginning" zeroed `attempts` and stamped
 * `blockedSince` now — so across a resurrection the backoff restarted at its
 * shortest rung and the patience clock restarted at zero, every time. A weekly
 * wall then reopened the conversation for days, hundreds of processes deep, and
 * neither bound was ever reached because neither was ever more than one reopen
 * old.
 *
 * Stale carries are dropped rather than trusted: a session that came back,
 * worked for a week and met a NEW wall must not adopt the old one's clock and
 * give up on arrival.
 */
export interface CarriedBlock {
  attempts: number;
  blockedSince: number;
  /** When the carry was written — i.e. when the reopen happened. */
  at: number;
}

export function adoptCarriedBlock(
  carried: CarriedBlock | undefined | null,
  now: number,
  carryMs: number,
): { attempts: number; blockedSince: number; carried: boolean } {
  if (carried && now - carried.at <= carryMs && carried.blockedSince > 0) {
    return { attempts: carried.attempts, blockedSince: carried.blockedSince, carried: true };
  }
  return { attempts: 0, blockedSince: now, carried: false };
}
