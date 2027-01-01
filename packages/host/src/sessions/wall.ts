import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { LimitResumeMode, SessionLimit } from "@waterplane/shared";
import { stripAnsi } from "../prompt.js";
import { detectLimitText, STOP_WAIT_RE } from "../limit.js";
import { readLimitLog, type LimitLogVerdict } from "../limitlog.js";
import { spendRetry } from "../spendwall.js";
import { logMtime, transcriptPath } from "../transcript.js";
import { adoptCarriedBlock, nextLimitAttempt } from "../limitretry.js";
import type { Session, SessionCore } from "./core.js";
import {
  IDLE_PING_MS, LIMIT_RESET_BUFFER_MS, LIMIT_LOG_UNKNOWN, LIMIT_MAX_ATTEMPTS, LIMIT_GIVEUP_MS,
  LIMIT_CARRY_MS, LIMIT_PROBE_MS, LIMIT_LADDER_MS, SERVING_TURN_MS,
} from "./knobs.js";
import { LIMIT_HELD_DRAFT, logTag } from "@waterplane/shared";
import { hostStateDir } from "../branddirs.js";
import { readJsonGuarded, writeJsonAtomic } from "../jsonstore.js";
import { derive } from "../backends/derive.js";
import { liveSourceFor } from "../livesources.js";
import { continueBlockerNow, draftReader, ownMenuOption, writeContinue } from "../recover/recoverwrite.js";
import { haltRefusal } from "../halt.js";
import { endGiveUp, giveUpOnce } from "../recover/giveuplatch.js";
import type { Provider } from "@waterplane/shared";
import type { Clock } from "../waitclock.js";
import { arm, cancel as cancelTimer, clockOf, pending } from "./timers.js";

/** The gate for a `SessionLimit` existing at all; in `usagesources.ts` because `tmux.ts` asks it
 *  too and a slice never imports a slice. */
export { hasAccountLimit } from "../usagesources.js";

/** A source's answer to "is THIS session blocked by the account?" (`UsageSource.wall`). */
export interface SourceWall { blocked: boolean; resetAt?: number; why: string }

/** A source wall, vetted: a boolean `blocked`, a finite positive `resetAt` or none. Else null. */
function vetWall(v: unknown): SourceWall | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.blocked !== "boolean") return null;
  const out: SourceWall = { blocked: o.blocked, why: typeof o.why === "string" ? o.why.slice(0, 300) : "" };
  if (typeof o.resetAt === "number" && Number.isFinite(o.resetAt) && o.resetAt > 0) out.resetAt = o.resetAt;
  return out;
}

const isSourceProvider = (p: Provider): boolean => (p as { source?: unknown }).source === true;
const screenName = (p: Provider): string | null => {
  const n = (p as { screen?: unknown }).screen;
  return typeof n === "string" ? n : null;
};

/**
 * The account wall, per session: the auto-continue config (the global switch,
 * the per-session override, and the resume queue's release mode — persisted
 * together in `.waterplane/limit.json`), reading a block off the screen and the CLI's
 * own log, and the ladder of continue attempts that lifts it.
 *
 * The resume queue (`resume.ts`) decides WHEN a due attempt may type; this
 * slice decides whether one is due at all. Everything the queue owns is
 * reached through `core`, never held here.
 */
export class WallSlice {
  private get clock(): Clock { return clockOf(this.core); }
  /** Global auto-continue-on-usage-limit switch (persisted; per-session overridable). */
  private autoContinueOn = true;
  private readonly limitCfgPath: string;
  /** How many of them may run at once, and on what grouping. Persisted beside
   *  the global auto-continue switch. */
  resumeMode: LimitResumeMode = "one";

  constructor(private readonly core: SessionCore) {
    this.limitCfgPath = join(hostStateDir(core.root), "limit.json");
    try {
      if (existsSync(this.limitCfgPath)) {
        const cfg = readJsonGuarded<any>(this.limitCfgPath, null);
        this.autoContinueOn = !!cfg.enabled;
        if (cfg.resumeMode === "one" || cfg.resumeMode === "repo" || cfg.resumeMode === "all") this.resumeMode = cfg.resumeMode;
      }
    } catch { /* default on */ }
  }

  // ── Auto-continue on usage limit ────────────────────────────────────
  // A session that hits a Claude usage limit prints a blocked banner (and often
  // a stop-and-wait menu). We badge it, and — when auto-continue is on for the
  // session — take the wait option, schedule a "continue" for the reset time
  // (parsed from the banner; retry cadence when unknown), and verify the
  // outcome on the next idle scan. All heuristic, like prompt detection.

  newLimitState(): SessionLimit {
    return { blocked: false, blockedSince: 0, resetAt: null, nextAttemptAt: null, attempts: 0, weekly: false, autoContinue: this.autoContinueOn, autoContinueOverride: null, queuePos: null, resuming: false, first: false };
  }

  /** Effective auto-continue for a session (override ?? global). */
  limitAuto(s: Session): boolean {
    return s.info.limit?.autoContinueOverride ?? this.autoContinueOn;
  }

  private refreshLimit(s: Session): void {
    if (s.info.limit) s.info.limit.autoContinue = this.limitAuto(s);
  }

  getAutoContinue(): boolean {
    return this.autoContinueOn;
  }

  /** Flip the global switch; re-derives every session and (un)schedules attempts. */
  setAutoContinue(enabled: boolean): void {
    this.autoContinueOn = enabled;
    this.writeLimitCfg();
    for (const s of this.core.sessions.values()) this.refreshLimit(s);
    // Queue places first, so the update a client sees carries the switch and its
    // consequence together — a frame saying "auto-continue off" while the same
    // session still holds a queue position is a screen contradicting itself.
    this.core.publishQueue();
    for (const s of this.core.sessions.values()) {
      this.core.emit("updated", s.info);
      if (s.info.limit?.blocked) this.scheduleLimitAttempt(s);
    }
    this.core.pumpResume();
  }

  /** Both halves of the limit config in one file — the switch and the release
   *  mode. Written whole, so flipping one never drops the other. */
  writeLimitCfg(): void {
    try {
      mkdirSync(hostStateDir(this.core.root), { recursive: true });
      writeJsonAtomic(this.limitCfgPath, { enabled: this.autoContinueOn, resumeMode: this.resumeMode });
    } catch { /* non-fatal */ }
  }

  /** Per-session auto-continue override; null = inherit the global switch. */
  setSessionLimitOverride(id: string, override: boolean | null): void {
    const s = this.core.sessions.get(id);
    if (!s || !s.info.limit) return;
    s.info.limit.autoContinueOverride = override;
    this.refreshLimit(s);
    this.core.publishQueue();          // same frame carries the switch and its queue place
    this.core.emit("updated", s.info);
    if (s.info.limit.blocked) this.scheduleLimitAttempt(s);
    this.core.pumpResume();
  }

  /**
   * What the CLI's OWN log says about the account for this session, cached
   * until the file moves.
   *
   * `unknown` whenever there is nothing to read — no conversation id yet, no
   * file, a log adopted from a tmux session the CLI wrote elsewhere. The caller
   * keeps the screen heuristic in that case; this never turns a missing file
   * into a verdict.
   */
  limitLog(s: Session): LimitLogVerdict {
    if (derive(s.backend).screen("limits") !== "limit-ts" || !derive(s.backend).keepsClaudeLog) return LIMIT_LOG_UNKNOWN;
    if (!s.info.claudeSessionId) return LIMIT_LOG_UNKNOWN;
    const path = transcriptPath(s.info.cwd, s.info.claudeSessionId);
    const mtime = logMtime(path);
    if (mtime == null) return LIMIT_LOG_UNKNOWN;
    // The cache is keyed on the file NOT MOVING — but `blocked` is the one
    // verdict that also depends on the CLOCK (its reset instant passing turns it
    // into a `clear`), and a session sitting at a wall writes nothing, so the
    // mtime never moves across its own reset. Re-read once the instant is past.
    const cached = s.limitLog && s.limitLog.mtime === mtime && s.limitLog.path === path ? s.limitLog.verdict : null;
    if (cached && !(cached.state === "blocked" && cached.resetAt != null && cached.resetAt <= this.clock.now())) return cached;
    const verdict = readLimitLog(path);
    s.limitLog = { path, mtime, verdict };
    return verdict;
  }

  /**
   * Idle-time scan: does the current screen say we're limit-blocked? After an
   * attempt, only text at/after the last "continue" echo decides — the old
   * banner usually stays visible in the conversation above it, and counting
   * that would keep a resumed session "blocked" forever.
   */
  /**
   * The periodic sweep's ask (`LIMIT_SWEEP_MS`), and its one gate: the SCREEN is not scanned
   * within `IDLE_PING_MS` of the last byte, so a scan never reads a half-drawn repaint.
   *
   * Two things are not held behind that gate.
   *  - A session already marked BLOCKED. The other paths into `checkLimit` hang off silence, so one
   *    that came back at the reset and worked for an hour straight, spinner repainting every frame,
   *    wore "at limit" for the whole hour while visibly running.
   *  - A backend's own `usage.wall` (`sourceOnly`). It is an answer, not a scan of ours, so a
   *    repaint cannot tear it: a CLI that keeps retrying its provider repaints its spinner for as
   *    long as the wall stands, and was never quiet enough to be asked about it.
   *
   * A session whose RESUME is in flight is carved back out of both, and that is load-bearing: a
   * resume has just typed "continue", and between that echo and the CLI's answer the trimmed scan
   * sees no banner while `attempts > 0` already holds, which is a clearing reason. Sweeping there
   * clears the block a few hundred ms before the wall reprints, so the resume never returns a
   * still-blocked verdict, the host-wide hold-off is never armed, and the rest of the queue walks
   * into the same wall spending an attempt each (`e2e-limitqueue.mjs`); a source may as well still
   * be stating the OLD wall. The verdict paths (`releaseResume`, the settle watchdog) ask instead.
   */
  sweepLimit(s: Session): void {
    if (Date.now() - s.lastDataAt >= IDLE_PING_MS) { this.checkLimit(s); return; }
    if (this.core.isResuming(s.info.id)) return;
    this.checkLimit(s, !s.info.limit?.blocked);
  }

  /** `sourceOnly`: the screen is mid-repaint, so a walk that reaches a screen provider ends unanswered. */
  checkLimit(s: Session, sourceOnly = false): void {
    if (!s.info.running) return;
    // No account, no account limit. A local model cannot be told to come back in
    // five hours, and a banner-shaped line printed by one must never be read as
    // a wall — `SessionInfo.limit` is absent for these sessions, so every path
    // below (the badge, the queue, the auto-continue schedule) has nothing to
    // write to anyway. This is the early exit that keeps the SCAN from running.
    if (!s.info.limit) return;
    // The `limits` fact, walked in the descriptor's order (`derive.ts`'s `walk`, asked
    // synchronously because every caller — the idle tick, the sweep, a turn starting — expects
    // the verdict in the same tick): claude's `{screen:"limit-ts"}` is the screen + log reading
    // below, unchanged and always an answer; a `{source:true}` is the backend's own
    // `usage.wall(s)`, where null or a throw passes to the next provider. Nothing answering
    // changes nothing — the screen is never read for a backend that did not list it.
    const providers = Array.isArray(s.backend.facts?.limits) ? s.backend.facts.limits : [];
    for (const p of providers) {
      if (screenName(p) === "limit-ts") { if (!sourceOnly) this.checkLimitScreen(s); return; }
      if (isSourceProvider(p)) {
        const v = this.sourceWall(s);
        if (v) { this.applySourceWall(s, v); return; }
      }
    }
  }

  /** `sources.usage.wall` for this live session, vetted; null when there is no answer. */
  private sourceWall(s: Session): SourceWall | null {
    const live = liveSourceFor(s.info.id);
    const wall = live?.sources.usage?.wall;
    if (!live || typeof wall !== "function") return null;
    try { return vetWall(wall.call(live.sources.usage, live.session)); } catch { return null; }
  }

  /**
   * A source's verdict. The CLI's own channel is DATED the way the log is, so it outranks
   * nothing but itself: blocked ⇒ marked (its `resetAt` trusted as an instant — never the
   * weekly special case, which is a screen's undated clock), clear ⇒ a standing block lifts.
   * A resume typed into a wall that still stands is caught by `markLimitBlocked`'s
   * resuming branch exactly as for claude.
   */
  private applySourceWall(s: Session, v: SourceWall): void {
    const lim = s.info.limit;
    if (!lim) return;
    if (v.blocked) {
      if (!lim.blocked) console.log(`${logTag} limit (${s.backend.id}) · ${s.info.title} (${s.info.id}) · ${v.why || "blocked"}`);
      // No reset ⇒ nobody can say when it lifts (a credit wall): the PERSON's call, said in the
      // backend's words, and `scheduleLimitAttempt` arms nothing. Set before the mark, so the
      // "blocked" event already carries it. A dated verdict drops it.
      const needsYou = v.resetAt == null ? (v.why || `${s.backend.label} reports this session blocked and gives no time it lifts`) : undefined;
      const dropTimer = needsYou != null && lim.blocked && needsYou !== lim.needsYou;
      if (needsYou) lim.needsYou = needsYou; else delete lim.needsYou;
      this.markLimitBlocked(s, v.resetAt ?? null, false, undefined, v.resetAt != null, false, true);
      // A wall that WAS dated still holds its timer: re-asked, `scheduleLimitAttempt` clears it.
      if (dropTimer) this.scheduleLimitAttempt(s);
    } else if (lim.blocked) {
      this.clearLimitBlock(s);
    }
  }

  /** claude's `limit-ts`: the screen, outranked by the CLI's dated log. */
  private checkLimitScreen(s: Session): void {
    const lim = s.info.limit;
    const cleaned = stripAnsi(s.scrollback.slice(-6000));
    let scan = cleaned;
    // Once a continue has been typed, only a banner AFTER its echo is a wall —
    // and that holds after the block CLEARED too (`attempts` is kept until the
    // next block), not just while it stands. A REPAINT redraws the old banner
    // still on screen above the echo: tmux does it for every pane on a resize, a
    // re-attach and ~5 s after a client starts (its terminal-query timeout), so
    // read from the stream that banner looked like a NEW one and re-blocked a
    // session that had just resumed — when the conversation log could not
    // outrank the screen (`unknown`), which is exactly when the screen decides.
    // "After" is therefore asked of the RENDERED grid, where a repaint changes
    // nothing: rows below the last echo row. The byte tail is the fallback for a
    // grid that does not show the echo (scrolled off, no recorder).
    if (lim && lim.attempts > 0) {
      const echo = /[❯>]\s*continue\b/gi;
      const afterLastEcho = (text: string): string | null => {
        let last = -1;
        echo.lastIndex = 0;
        for (let m = echo.exec(text); m; m = echo.exec(text)) last = m.index;
        return last >= 0 ? text.slice(last) : null;
      };
      scan = afterLastEcho(s.screenLog?.gridText() ?? "") ?? afterLastEcho(cleaned) ?? cleaned;
    }
    const det = detectLimitText(scan);
    // The log OUTRANKS the screen, in both directions, because it is the only
    // one of the two that is dated. A banner is the last thing a blocked session
    // prints, so it sits in the scrollback tail for as long as that session sits
    // idle — days — and every scan re-affirms a wall that came down on Wednesday,
    // re-resolving its bare "resets 10pm" against today. Nothing lifted it
    // either: while the session is quiet the banner never leaves the window, so
    // the scan below could only ever confirm. `clear` also carries the positive
    // half — an assistant turn stamped after the rejection is the account
    // serving us again, which needs nobody to type anything.
    const log = this.limitLog(s);
    // The screen cannot date its banner — that is the whole reason `limitlog.ts`
    // exists — and when the log answers `unknown` (no conversation id, no file,
    // a tail with nothing parseable in it) there is no dated source at all. The
    // wall is then the last thing the CLI printed before the turn it killed, so
    // it sits in the rendered tail for as long as the session lives and every
    // scan re-affirms it. Measured (2026-09-07, 00:42): a `waterplane` session that
    // had been working for 19m28s, its reset four hours past, wearing "blocked —
    // usage limit" with the banner still the last line on screen.
    //
    // A turn IN FLIGHT is dated, and a session cannot be running one while the
    // account refuses it. Not "a turn started at some point": `blockedSince` is
    // stamped on the `!was` edge ONLY, so an auto-continue attempt that failed
    // leaves `turnStartedAt > blockedSince` true for the rest of a block that is
    // entirely real — which is exactly what the screen branch is here to catch.
    // What separates the two is DURATION. A rejected turn dies in seconds, the
    // banner being the CLI's answer to it; a turn still running past
    // SERVING_TURN_MS is work. A resume in flight is excluded outright, since
    // that window belongs to `releaseResume`'s verdict (`e2e-limitqueue.mjs`).
    const servingNow = !!lim?.blocked
      && s.info.turnActive
      && (s.info.turnStartedAt ?? 0) > lim.blockedSince
      && this.clock.now() - (s.info.turnStartedAt ?? 0) > SERVING_TURN_MS
      && !this.core.isResuming(s.info.id);
    // WHY a `clear` is clear decides what it may outrank (`limitlog.ts`).
    //
    // `none` — a readable log with no rejection row in it at all — is not an
    // answer about the banner on screen: the CLI prints the wall and writes the
    // row a moment after, and the verdict is then MEMOISED on the file's mtime,
    // so a read taken in that gap suppressed the screen for as long as the
    // session stayed quiet (measured 2026-09-10: rejected at 20:20, the block
    // finally noticed at 22:21 — two hours of a live wall wearing no badge and
    // arming no resume). Only a clear that has SEEN the rejection — served
    // since, or its instant passed — may overrule what is on the screen now.
    const logSpeaksOfAWall = log.state === "clear" && log.clearedBy !== "none";
    // `reset` is the weakest of the three: the rejection still stands, nothing
    // has been served, and only the CLOCK has moved past the instant. That says
    // the wall SHOULD be gone — not that anything ran. Clearing on it cancels
    // the pending auto-continue (`clearLimitBlock` cancels the "wall" timer), which is
    // exactly what happened the same night: reset at 00:00, the sweep cleared
    // two sessions at 00:00:38, their attempts were due at 00:02, no "continue"
    // was ever typed and the prompts that hit the wall never ran. So a
    // clock-only clear WAITS for the attempt it would cancel. It still clears
    // when no attempt is owed — auto-continue off, attempts spent, nothing
    // armed — or the badge would outlive the block with nothing to lift it.
    // Only an UNSPENT attempt is worth holding the block for. Once a continue
    // has been typed, `attempts > 0` is already one of the positive proofs
    // below, and a resume that failed re-blocks through the branches above — so
    // extending the hold past the first attempt would be the mirror bug: a
    // badge with nothing left to lift it.
    const attemptOwed = !!lim?.blocked && log.clearedBy === "reset" && lim.attempts === 0
      && this.limitAuto(s)
      && (pending(s, "wall") || this.core.isResuming(s.info.id) || this.core.resumeQueue().includes(s.info.id));
    if (log.state === "blocked") {
      // Its `resetAt` is an INSTANT off the CLI's own record: no zone, no date
      // guessed from a bare clock time.
      // The LOG dated this one, so its instant is kept even for a weekly wall.
      this.markLimitBlocked(s, log.resetAt, log.weekly, scan.slice(-600), true, log.spend);
    } else if (det.blocked && !logSpeaksOfAWall && !servingNow) {
      this.markLimitBlocked(s, det.resetAt, det.weekly, scan.slice(-600), false, det.spend);
    } else if (lim?.blocked && !attemptOwed && (log.state === "clear" || lim.attempts > 0 || (s.info.turnStartedAt ?? 0) > lim.blockedSince)) {
      // No live wall, AND some positive proof: the log says the account served
      // us since the rejection, or we attempted a continue, or a TURN HAS
      // STARTED since the block. The banner leaving the scan window is never
      // evidence on its own: the block is the last thing in a
      // conversation that is now sitting quietly at an empty composer, so any
      // repaint that pushes it out of the last 6000 chars looks identical to a
      // reset. This gate used to accept `lastRealInputAt`, i.e. ANY non-passive
      // byte — an Esc, an arrow, a digit from the special-keys row. None of those
      // runs a turn, let alone proves the account is unblocked, and one of them
      // landing while the session waited in the resume queue cleared the block
      // with attempts still 0: the session left the queue, no "continue" was ever
      // typed, and the prompt that hit the wall never ran. `turnStartedAt` is the
      // positive signal in both worlds — the UserPromptSubmit hook where the pipe
      // is live, markSubmitted's Return where it isn't.
      this.clearLimitBlock(s);
    }
  }

  /**
   * `sample` is the text the block notice was matched in. It is captured for
   * the health record and it has one rule: it may reach disk, the wire and the
   * phone, and it must **never be routed back into a PTY** — no plugin prompt event,
   * no delivered text, no sent-log replay. Printing that phrasing onto a claude
   * screen false-positives the very detector the sample documents. Nothing in
   * `clihealth.ts` writes to a session; keep it that way.
   */
  markLimitBlocked(s: Session, resetAt: number | null, weekly = false, sample?: string, dated = false, spend = false, fromSource = false): void {
    const lim = s.info.limit;
    if (!lim) return;
    const was = lim.blocked;
    // Read BEFORE the dated-wins rule below may set `resetAt` aside: the question
    // this signal asks is whether the parser got an instant out of the CLI's own
    // notice, and keeping an earlier dated instant instead is a decision of ours,
    // not a parse that failed.
    const parsedReset = resetAt != null;
    lim.blocked = true;
    lim.weekly = weekly;
    if (spend) lim.spend = true; else delete lim.spend;
    // A new wall is a new question about where its instant came from.
    if (!was) s.limitResetKind = undefined;
    // WHERE the instant came from decides how it is waited for.
    //
    // `dated`: the CLI's own log (or a backend's channel) recorded the reset as
    // an INSTANT (`limitlog.ts`'s `resetsAt`), as true of a weekly window as of
    // a five-hourly one — trusted, and it keeps winning for the rest of this
    // block over anything the screen says later.
    //
    // A weekly notice read off the SCREEN prints a bare clock time ("resets
    // 7pm") with no date; the detector resolves it to that time's next
    // occurrence (`parseResetTime`). The day is unknown, so that instant may be
    // days early. It used to be dropped, leaving only the blind ladder. The
    // owner chose (2026-10-31) to keep it as the EARLIEST POSSIBLE reset: it is
    // shown and waited for, and an attempt there that finds the wall still up
    // re-arms at the same time the next day (`limitretry.ts`'s `daily`) — one
    // attempt a day until the real reset, never a tight loop, with the attempts
    // cap and the patience clock bounding it as for any wall.
    if (dated && resetAt != null) s.limitResetKind = "dated";
    else if (weekly && !dated && resetAt != null) {
      if (s.limitResetKind === "dated" && lim.resetAt != null) resetAt = null;   // the dated instant stands
      else s.limitResetKind = "daily";
    }
    // A session hitting the wall for the first time is fresh evidence that the
    // limit is ON — whatever an earlier resume proved, it did not prove this.
    if (!was) {
      // The SAME wall, if this session was opened to replace one that died on
      // it moments ago (`Session.limitCarried`) — the count and the clock carry
      // over, or every reopen resets both and neither bound is ever reached
      // (`adoptCarriedBlock`, where that rule and its staleness are pinned).
      const adopted = adoptCarriedBlock(s.limitCarried, this.clock.now(), LIMIT_CARRY_MS);
      s.limitCarried = undefined;
      lim.blockedSince = adopted.blockedSince;
      lim.attempts = adopted.attempts;
      this.core.setResumeProven(false);
      // A new wall is a new wait: whatever this session gave up on last time is
      // not what it is waiting for now.
      endGiveUp(s, "wall");
      // A block BEGINNING is the edge — a block is a state that lasts hours and
      // is re-scanned throughout, so this is recorded once per wall hit rather
      // than once per sweep. Without an instant the session has nothing to
      // resume at and waits on a blind re-scan instead, which is what makes a
      // parse failure here worth a word.
      // A spend wall with no printed instant is the rule answering correctly:
      // there is no clock in it to parse, so it is neither a miss nor a good.
      // The fixture is the same sample, kept ROT13'd (`clifixtures.ts`): the
      // notice must never sit in plain bytes in a file a session might print.
      // A backend's own `usage.wall` is not claude's notice: it records no `limit.reset`.
      if (!fromSource && (!spend || parsedReset)) this.core.noteFor(s, "limit.reset", parsedReset ? "good" : "fallback", {
        ...(parsedReset ? (sample ? { fixture: () => sample } : {}) : { via: "a periodic re-scan with no scheduled resume" }),
        ...(sample ? { raw: sample } : {}),
      });
    }
    // A spend wall lifts at the dollar period's reset if one is configured -
    // never at a time anybody invented. No period: resetAt stays null.
    if (spend && resetAt == null) resetAt = spendRetry(this.clock.now()).resetAt;
    const newInstant = dated && resetAt != null && resetAt !== lim.resetAt;
    if (resetAt != null && resetAt !== lim.resetAt) { lim.resetAt = resetAt; if (was) this.core.emit("updated", s.info); }
    this.refreshLimit(s);
    if (!was) {
      this.core.emit("updated", s.info);
      this.core.emit("limit", s.info.id, s.info, "blocked");
      this.core.publishQueue();
      this.scheduleLimitAttempt(s);
    } else if (this.core.isResuming(s.info.id) && lim.attempts > 0) {
      // The banner came back BELOW our own "continue" echo (checkLimit only scans
      // from there) — this resume failed, and it is evidence about the account,
      // not about this session. Release with the hold-off so the rest of the
      // queue doesn't spend an attempt each rediscovering the same wall.
      this.core.releaseResume(s.info.id, "blocked");
      this.scheduleLimitAttempt(s);
    } else if (newInstant || !pending(s, "wall")) {
      // An attempt just failed (or auto was off): line up the next one. Or the log has
      // just DATED a wall the screen could only guess at (the CLI writes the row a moment
      // after the notice): the timer armed on the guess would fire before the known reset.
      this.scheduleLimitAttempt(s);
    }
  }

  private clearLimitBlock(s: Session): void {
    const lim = s.info.limit;
    if (!lim?.blocked) return;
    this.clearLimitTimer(s);
    lim.blocked = false;
    delete lim.needsYou;
    endGiveUp(s, "wall");
    // Served again ⇒ whatever wall this session was carrying is over.
    s.limitCarried = undefined;
    s.limitResetKind = undefined;
    lim.resetAt = null;
    lim.nextAttemptAt = null;
    lim.held = null;
    this.core.dropResumeFirst(s.info.id);   // the tap was about THIS block
    this.core.emit("updated", s.info);
    this.core.emit("limit", s.info.id, s.info, "resumed");
    this.core.releaseResume(s.info.id, "resumed");
    this.core.publishQueue();
  }

  /**
   * This session's next limit attempt, or the reason there is none.
   *
   * One call site's worth of plumbing around `limitretry.ts`, shared by the two
   * paths that wait on a wall — a session still RUNNING behind a block
   * (`scheduleLimitAttempt`) and one that EXITED at it
   * (`maybeScheduleResurrect`). They used to carry two copies of the cadence and
   * the same weekly special case, and only one of them had been thought about
   * since: the resurrect copy reopened a weekly-blocked conversation every five
   * seconds until the attempts ran out, minutes into a wall lasting days.
   *
   * `resetAt` is whatever this session was told: an instant when the CLI's own
   * log recorded one, and for a weekly notice read off a SCREEN the next
   * occurrence of its bare clock time — a lower bound, `daily`
   * (`markLimitBlocked` records which in `limitResetKind`). A caller passing its
   * own `resetAt` says how it is known; otherwise the block's own kind does.
   */
  limitRetry(s: Session, now: number, resetAt?: number | null, known?: "dated" | "daily") {
    const lim = s.info.limit;
    return nextLimitAttempt({
      attempts: lim?.attempts ?? 0,
      resetAt: resetAt !== undefined ? resetAt : lim?.resetAt ?? null,
      known: resetAt !== undefined ? known : s.limitResetKind,
      blockedSince: lim?.blockedSince ?? 0,
      now,
      holdUntil: this.core.resumeHoldUntil(),
      buffer: LIMIT_RESET_BUFFER_MS,
      probeMs: LIMIT_PROBE_MS || undefined,
      ladder: LIMIT_LADDER_MS.length ? LIMIT_LADDER_MS : undefined,
      maxAttempts: LIMIT_MAX_ATTEMPTS,
      giveUpMs: LIMIT_GIVEUP_MS,
    });
  }

  /**
   * The waiting is over — said ONCE per block, and logged with the bound that
   * ended it.
   *
   * Both callers are re-asked while a session stays blocked (the minute sweep
   * re-enters `scheduleLimitAttempt`; an exited session is re-examined on every
   * scan), so emitting from them directly pushed one notification a minute for
   * as long as the wall stood. The latch is the one every recovery shares
   * (`recover/giveuplatch.ts`, lane `wall`): usage limit and spend are one wait.
   */
  noteGaveUp(s: Session, why: string): void {
    giveUpOnce(s, "wall", () => {
      console.log(`${logTag} limit gave up · ${s.info.title} (${s.info.id}) · ${why}`);
      this.core.emit("limit", s.info.id, s.info, "gaveup");
    });
  }

  /** Schedule the next continue attempt (a probe, the dated reset, or a
   *  widening backoff — `limitretry.ts` decides which). */
  scheduleLimitAttempt(s: Session, atOverride?: number): void {
    this.clearLimitTimer(s);
    const lim = s.info.limit;
    if (!lim || !lim.blocked || !s.info.running) return;
    // Auto-continue off — or a SOURCE wall nobody can date (`needsYou`, set by `applySourceWall`):
    // no probe, no ladder, no `atOverride`. Each `continue` there would be a prompt nobody sent,
    // and the first one after the person adds credit would spend it; only `resumeNow` types.
    // The halt latch likewise: it can stand for hours, and a countdown re-armed each
    // minute behind it would promise a try that never comes. The minute sweep re-arms
    // within `LIMIT_SWEEP_MS` once the halt lifts.
    if (!this.limitAuto(s) || lim.needsYou != null || haltRefusal() != null) {
      // No look scheduled ⇒ nothing is held either: the reason would outlive its wait.
      lim.held = null;
      if (lim.nextAttemptAt != null) { lim.nextAttemptAt = null; this.core.emit("updated", s.info); }
      return;
    }
    // Already in line: the queue owns the moment from here, and requestResume
    // deliberately cleared nextAttemptAt so the row shows its queue place instead.
    // Re-arming (the sweep calls this every minute while a session waits) would
    // publish a countdown that lapses without producing an attempt — the exact
    // "auto 12:03 that silently doesn't" this feature exists to remove.
    if (this.core.isResuming(s.info.id) || this.core.resumeQueue().includes(s.info.id)) return;
    const now = this.clock.now();
    let at: number;
    if (atOverride != null && !lim.spend) {
      at = Math.max(atOverride, this.core.resumeHoldUntil());
    } else {
      // One rule for every window, weekly included (`limitretry.ts`): a reset
      // anybody KNOWS and nothing before it, else a widening backoff — and a
      // give-up on the clock rather than on the attempt count, which is what
      // used to end every weekly wait hours into a wall that lasts days.
      //
      // The hold-off travels IN rather than being clamped on after: a resume
      // that came back still blocked is evidence about the ACCOUNT, so no
      // session's next attempt may precede it.
      // A SPEND wall (`spendwall.ts`) takes one attempt at a reset somebody can
      // name, never a probe or a backoff: the wall is a balance, so typing into
      // it earlier changes nothing. No reset, or the attempt failed: it needs
      // the person, and `noteGaveUp` says so.
      const next = lim.spend ? spendRetry(now, lim.resetAt, lim.attempts, LIMIT_RESET_BUFFER_MS) : this.limitRetry(s, now);
      if (next.kind === "giveup") {
        lim.held = null;
        if (lim.nextAttemptAt != null) { lim.nextAttemptAt = null; this.core.emit("updated", s.info); }
        this.noteGaveUp(s, next.why);
        return;
      }
      at = lim.spend ? Math.max(next.at, atOverride ?? 0, this.core.resumeHoldUntil()) : next.at;
    }
    lim.nextAttemptAt = at;
    arm(s, "wall", Math.max(50, at - now), () => this.onLimitDue(s), clockOf(this.core));
    this.core.emit("updated", s.info);
    this.core.emit("limit", s.info.id, s.info, "scheduled"); // log-only phase (no notification)
  }

  /** The scheduled moment arrived — get in line rather than typing straight away. */
  private onLimitDue(s: Session): void {
    const lim = s.info.limit;
    if (!lim || !lim.blocked || !s.info.running || this.core.sessions.get(s.info.id) !== s) return;
    if (!this.limitAuto(s)) { lim.nextAttemptAt = null; this.core.emit("updated", s.info); return; }
    this.core.requestResume(s);
  }

  /** Type the continue. Only ever called by the queue, for the session it let through. */
  async doLimitContinue(s: Session): Promise<void> {
    const id = s.info.id;
    const lim = s.info.limit;
    if (!lim || !lim.blocked || !s.info.running || this.core.sessions.get(id) !== s) { this.core.releaseResume(id, "gone"); return; }
    if (!this.limitAuto(s)) { lim.nextAttemptAt = null; this.core.emit("updated", s.info); this.core.releaseResume(id, "gone"); return; }
    // Busy session (it may have resumed on its own), a non-limit prompt up, or
    // the halt latch on → don't type into it; look again shortly. Quiet
    // threshold never exceeds the idle threshold (which e2e shrinks via env).
    // Release without a hold-off: this says nothing about the account, so the
    // next in line should go now. No turn question: a wall-rejected turn can
    // leave the hook flag up (`recover/recoverwrite.ts`'s `turnBlocks`).
    // Words a person typed in the composer (`draft`) are the busy path too:
    // never typed over, looked at again in a minute.
    const draft = draftReader(s.backend?.delivery, (n) => this.core.screenCells(id, n));
    const blocker = await continueBlockerNow(s,
      () => s.info.running && this.core.sessions.get(id) === s && !!s.info.limit?.blocked,
      { quietMs: Math.min(3000, IDLE_PING_MS), ownMenu: STOP_WAIT_RE }, draft);
    if (blocker === "gone") { this.core.releaseResume(id, "gone"); return; }
    // HELD on a draft says so on the phone (`SessionLimit.held`): the re-armed
    // `nextAttemptAt` is only the next look, and a countdown that lapses every
    // minute without a try is what `scheduleLimitAttempt` exists not to show.
    // Any other outcome ends the hold; the next `updated` carries it.
    lim.held = blocker === "draft" ? LIMIT_HELD_DRAFT : null;
    if (blocker) {
      if (blocker === "draft") console.log(`${logTag} limit continue parked: words in the composer · ${s.info.title} (${id})`);
      this.core.releaseResume(id, "gone");
      // Halted: no countdown (`scheduleLimitAttempt` clears it while the latch stands).
      this.scheduleLimitAttempt(s, blocker === "halted" ? undefined : this.clock.now() + 60_000);
      return;
    }
    if (lim.attempts >= LIMIT_MAX_ATTEMPTS) {
      lim.nextAttemptAt = null;
      this.core.emit("updated", s.info);
      // The same latch as every other give-up: said once per block.
      this.noteGaveUp(s, `${LIMIT_MAX_ATTEMPTS} attempts spent`);
      this.core.releaseResume(id, "gone");
      return;
    }
    lim.attempts += 1;
    lim.nextAttemptAt = null;
    this.core.emit("updated", s.info);
    // If the limit menu is still up, take its stop-and-wait option first so the
    // composer is free to type into. Then the one continue writer
    // (`recover/recoverwrite.ts`): text and Return as two writes, pressed blind —
    // the outcome lands on the next idle scan: banner below the echo → still
    // blocked → retry cadence; gone → "resumed".
    const menu = ownMenuOption(s.info.prompt, STOP_WAIT_RE);
    const res = await writeContinue({
      sessionId: id,
      kind: lim.spend ? "spend" : "limit",
      detail: `auto-continue after a usage limit (attempt ${lim.attempts})`,
      stillOurs: () => s.info.running && this.core.sessions.get(id) === s,
      write: (data) => { this.core.write(id, data); },
      recordPrompt: (text) => { this.core.recordPrompt(id, text, "backlog"); },
      menu: menu == null ? null : { index: menu, press: (data) => { s.proc.write(data); } },
      draft,
    });
    // The attempt is ANNOUNCED only once `continue` + Return went out: a menu
    // answered over a draft (or a session gone mid-write) typed no continue.
    if (res === "written") this.core.emit("limit", s.info.id, s.info, "attempt");
    if (res === "gone") this.core.releaseResume(id, "gone");
    if (res === "draft") {
      // The menu was answered, `continue` was not typed: no attempt spent, the
      // busy path's re-arm, and the hold said on the phone like the rung above.
      console.log(`${logTag} limit continue parked: words in the composer · ${s.info.title} (${id})`);
      lim.attempts = Math.max(0, lim.attempts - 1);
      lim.held = LIMIT_HELD_DRAFT;
      this.core.releaseResume(id, "gone");
      this.scheduleLimitAttempt(s, this.clock.now() + 60_000);
    }
  }

  clearLimitTimer(s: Session): void {
    cancelTimer(s, "wall");
  }
}
