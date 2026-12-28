/**
 * Finished sessions close themselves (R-sessions-076).
 *
 * Any session, however it was opened, once its work is over and nothing is left in it. `staysOpen`
 * is the whole rule, as one ladder of sentences: the first thing that is still left keeps it open,
 * and anything the host cannot tell counts as left. What closes goes through `sessions.remove()`
 * like the linger sweep beside this file, so it lands under *Recently closed* and reopens where it
 * left off; a fan-out's lead can still read it and reopens it by sending it words (`fanout.ts`).
 *
 * `lingerSweep` stays what it was: the person's own "close automatic sessions when done", sooner
 * and only for sessions that queued work opened.
 *
 * Two hours, because a CLI timer a session set for itself (`ScheduleWakeup`) fires within one: a
 * session that waits for its own next round is never quiet for that long. A repeating job
 * (`CronCreate`) can be, so the log is asked before anything closes.
 */
import { readFile } from "node:fs/promises";
import { closeFinishedSetting, FINISHED_CLOSE_KEY, logTag, ORIGIN_FANOUT_LEAD, ORIGIN_FANOUT_NOTE, ORIGIN_FANOUT_TARGET, sessionWaits, type Intent, type SessionInfo } from "@waterplane/shared";
import { resolveBackend } from "../backends/index.js";
import { composerAnchorsFor, composerReading, ROW_WINDOW } from "../composer.js";
import { env } from "../env.js";
import { leadTargets, liveSession, stillGoing } from "../fanoutlead.js";
import type { ServerCtx } from "../server/ctx.js";
import type { SessionManager } from "../sessions.js";
import { transcriptPath } from "../transcript.js";

/** How long a finished session stays open with nobody in it. 0 = never closed by this. */
export const FINISHED_CLOSE_MS = Math.max(0, Number(env("FINISHED_CLOSE_MS") || 2 * 3_600_000));
/** After a start the facts below (agents, shells, a question on the screen) are still being read. */
export const FINISHED_BOOT_MS = Math.min(15 * 60_000, FINISHED_CLOSE_MS);
/** Silence that counts as "no turn" for a session with no hook to say so. */
const QUIET_MS = 60_000;

export interface FinishedFacts {
  now: number;
  attached: boolean;
  /** When a screen last had it open, as far as this process saw. */
  seenAt?: number;
  rows: readonly Intent[];
  /** `sessions.autoFireBlocker`: a turn, a box, a wall, in the host's words. */
  blocker: string | null;
  /** PTY silence, for a session whose log names no last turn. */
  idleMs: number | null;
  /** A send into it nobody could confirm yet. */
  openDelivery: boolean;
  companion: boolean;
  /** The lead of a run in which a repo is still at work or waits for an answer. */
  leading: boolean;
  /** One repo of a run with a lead: the lead reads its answers, so the person need not have. */
  led?: boolean;
}

/** What is still left in this session, in words; null = nothing, so it may close. Pure. */
export function staysOpen(s: SessionInfo, f: FinishedFacts, quietFor = FINISHED_CLOSE_MS): string | null {
  if (!s.running) return "it is not running";
  if (!(s.claudeSessionId ?? s.backendSessionId)) return "it could not be reopened where it left off";
  if (!s.firstPrompt && !s.lastTurnAt) return "nothing was asked in it yet";
  if (f.attached) return "somebody has it open";
  if (s.starred) return "it is starred";
  if (s.followUp) return "it is flagged for follow up";
  if (s.newActivity && !f.led) return "its last answer has not been opened";
  if (sessionWaits(s)) return "it waits for an answer";
  if (f.blocker) return f.blocker;
  if (s.netRetry || s.signInWait) return "it was cut off and has not gone on";
  if (s.agents?.length) return "a background agent is running";
  if (s.shells || s.shellList?.some((sh) => !sh.foreground)) return "a background shell is running";
  if (s.peerWait) return "work on another desktop is not back";
  if (f.companion) return "a shell belongs to it";
  if (f.openDelivery) return "a prompt sent to it is not confirmed";
  if (f.leading) return "it leads a fan-out that is still going";
  const aimed = f.rows.filter((r) => !r.archived && (r.sessionId === s.id || (r.target?.kind === "session" && r.target.sessionId === s.id)));
  if (aimed.some((r) => r.state !== "done" && r.state !== "failed" && r.state !== "canceled")) return "work is queued for it or running in it";
  const byAge = aimed.filter((r) => r.origin !== ORIGIN_FANOUT_NOTE).sort((a, b) => a.createdAt - b.createdAt);
  if (byAge[0]?.closeWhenDone === false) return "its item says to keep it open";
  const last = byAge.at(-1);
  if (last?.state === "failed" && (last.settledAt ?? 0) >= (s.lastTurnAt ?? 0) - QUIET_MS) return "its last piece of work failed";
  const turned = s.lastTurnAt ?? (f.idleMs == null ? null : f.now - f.idleMs);
  if (turned == null) return "nobody knows when it last did something";
  if (f.now - Math.max(turned, f.seenAt ?? 0) < quietFor) return "it was used a short while ago";
  return null;
}

/** Repeating jobs a conversation set up and did not take back. Counted off its log, calls only. */
export function cronJobsLeft(log: string): number {
  const calls = (name: string): number => log.match(new RegExp(`"type":"tool_use","id":"[^"]{1,80}","name":"${name}"`, "g"))?.length ?? 0;
  return calls("CronCreate") - calls("CronDelete");
}

/** The two things only a slow read can tell; asked last, for a session about to close. */
async function slowReason(sessions: SessionManager, s: SessionInfo): Promise<string | null> {
  const anchors = composerAnchorsFor(resolveBackend(s.backend).delivery);
  const box = anchors ? composerReading(await sessions.screenCells(s.id, ROW_WINDOW), anchors) : null;
  if (box?.typed !== "") return box?.typed ? "words are typed in it and not sent" : "its input line cannot be read";
  if (!s.claudeSessionId || !sessions.keepsClaudeLog(s.id)) return null;
  try { return cronJobsLeft(await readFile(transcriptPath(s.cwd, s.claudeSessionId), "utf8")) > 0 ? "it set up a repeating job" : null; }
  catch { return "its log cannot be read"; }
}

type SweepCtx = Pick<ServerCtx, "sessions" | "intents" | "isAttachedToSomeone" | "openDeliveries">;

export class FinishedSweep {
  private readonly seenAt = new Map<string, number>();
  private running = false;

  constructor(private readonly ctx: SweepCtx, private readonly now: () => number = Date.now, private readonly startedAt = now(),
    private readonly slow: (s: SessionInfo) => Promise<string | null> = (s) => slowReason(ctx.sessions, s)) {}

  /** Why this session stays open now, or null. */
  reason(s: SessionInfo): string | null {
    const { sessions, intents } = this.ctx;
    const rows = intents.list();
    const lead = rows.find((r) => r.origin === ORIGIN_FANOUT_LEAD && r.groupId && liveSession(sessions, r.sessionId)?.id === s.id);
    const attached = this.ctx.isAttachedToSomeone(s.id);
    return staysOpen(s, {
      now: this.now(), attached, seenAt: this.seenAt.get(s.id), rows,
      blocker: sessions.autoFireBlocker(s.id, QUIET_MS), idleMs: sessions.idleMs(s.id),
      openDelivery: (this.ctx.openDeliveries?.open() ?? []).some((d) => d.sessionId === s.id),
      companion: sessions.list().some((o) => o.running && o.companionOf === s.id),
      leading: !!lead && leadTargets(rows.filter((r) => r.groupId === lead.groupId), (id) => liveSession(sessions, id)).some(stillGoing),
      led: rows.some((r) => r.origin === ORIGIN_FANOUT_TARGET && r.groupId && liveSession(sessions, r.sessionId)?.id === s.id
        && rows.some((l) => l.origin === ORIGIN_FANOUT_LEAD && l.groupId === r.groupId && (l.state === "running" || l.state === "done"))),
    });
  }

  /** One pass: the sessions it closed. Never two passes at once, and never throws. */
  async pass(on: boolean): Promise<SessionInfo[]> {
    const { sessions } = this.ctx;
    for (const s of sessions.list()) if (this.ctx.isAttachedToSomeone(s.id)) this.seenAt.set(s.id, this.now());
    for (const id of this.seenAt.keys()) if (!sessions.get(id)) this.seenAt.delete(id);
    if (!on || !FINISHED_CLOSE_MS || this.running || this.now() - this.startedAt < FINISHED_BOOT_MS) return [];
    this.running = true;
    const closed: SessionInfo[] = [];
    try {
      for (const s of sessions.list()) {
        try {
          if (this.reason(s) || await this.slow(s)) continue;
          // Asked again: the slow reads take a moment, and a tap may have landed in it.
          if (!sessions.get(s.id) || this.reason(s)) continue;
          if (sessions.remove(s.id, undefined, "auto-done")) closed.push(s);
        } catch (e) { console.error(`${logTag} finished sessions: ${s.id} left open: ${(e as Error)?.message ?? e}`); }
      }
    } finally { this.running = false; }
    return closed;
  }
}

/** What the feed says about a pass. */
export function closedNote(closed: readonly Pick<SessionInfo, "title" | "tabTitle">[]): { title: string; body: string } {
  const names = closed.slice(0, 4).map((s) => s.tabTitle || s.title);
  const more = closed.length - names.length;
  return {
    title: closed.length === 1 ? "A finished session closed itself" : `${closed.length} finished sessions closed themselves`,
    body: `${names.join(", ")}${more > 0 ? ` and ${more} more` : ""}. Under “Recently closed” they reopen where they left off. Settings › Start sessions turns this off.`,
  };
}

/** Every minute, by the switch as it stands then (a synced setting the phone writes, on by default). */
export function startFinishedSweep(ctx: ServerCtx): void {
  if (!FINISHED_CLOSE_MS) return;
  const sweep = new FinishedSweep(ctx);
  const timer = setInterval(() => {
    void sweep.pass(closeFinishedSetting(ctx.settings?.get(FINISHED_CLOSE_KEY)?.value)).then((closed) => {
      if (!closed.length) return;
      console.log(`${logTag} closed ${closed.length} finished session${closed.length === 1 ? "" : "s"}: ${closed.map((s) => s.id).join(" ")}`);
      ctx.notify("info", { ...closedNote(closed), level: "info", tag: "finished-sessions" });
    });
  }, Math.max(1_000, Math.min(60_000, FINISHED_CLOSE_MS)));
  timer.unref?.();
}
