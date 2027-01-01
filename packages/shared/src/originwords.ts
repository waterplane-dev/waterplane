/**
 * **How a session was opened, in one short phrase** — the open-tabs row and
 * the launcher's session card both print it (`web/rowFacts.ts`), so it reads
 * one way on both screens.
 *
 * The DEFAULT says nothing: a person tapped *New session* and it opened then
 * and there. Everything else names, in
 * this order, WHAT it came from and WHO started it:
 *
 *   hand, tapped offline   → "tapped offline, opened 12m later"
 *   hand, relaunch         → "relaunched by you"
 *   hand, resume           → "resumed an earlier conversation"
 *   fork                   → "fork of <title>" / "fork"
 *   backlog                → "backlog item · run by you" | "· after another item" | "· started by the queue"
 *   schedule               → "from the backlog · started by you" | "from the backlog"
 *   agent                  → "posted by an agent · run by you" | "· started by the queue"
 *   fanout                 → "fan-out" | "fan-out lead"
 *   resurrect              → "reopened after the usage limit"
 *
 * An agent's posted row is called exactly that: the host cannot tell whether
 * the person asked the agent to post it (`ORIGIN_AGENT`), so it never says so.
 * Absent `origin` (an older host) ⇒ null, never "opened by you".
 */
import type { SessionOrigin } from "./wire/session.js";

/** A create whose tap reached the desktop this much later is called late.
 *  Under it the phone's own send-and-ack round trip and a slow reconnect are
 *  inside the margin — a minute is the point a person notices. */
export const ORIGIN_LATE_MS = 60_000;

/** "12m" / "3h" / "2d" — the row's span grammar, never under a minute here. */
function lateSpan(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${Math.max(1, m)}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
}

export interface OriginWordsCtx {
  /** The live title of another session, when the phone still has it. */
  titleOf?: (sessionId: string) => string | undefined;
}

export interface OriginWords {
  /** The phrase on the row. */
  text: string;
  /** The longer sentence for a long press / title. */
  title: string;
}

export function sessionOriginWords(o: SessionOrigin | undefined | null, ctx: OriginWordsCtx = {}): OriginWords | null {
  if (!o) return null;
  const item = o.itemLabel ? ` “${o.itemLabel}”` : "";
  switch (o.kind) {
    case "hand":
      if (o.lateMs != null && o.lateMs >= ORIGIN_LATE_MS) {
        const late = lateSpan(o.lateMs);
        return { text: `tapped offline, opened ${late} later`, title: `you tapped New session while the phone had no link to this desktop; its queue sent it ${late} later` };
      }
      if (o.relaunched) return { text: "relaunched by you", title: "you restarted a session, same conversation in a new process" };
      if (o.resumed) return { text: "resumed an earlier conversation", title: "you reopened a conversation this repo already had" };
      return null;
    case "fork": {
      const from = o.fromSession ? ctx.titleOf?.(o.fromSession) : undefined;
      return from
        ? { text: `fork of ${from}`, title: `you forked the session “${from}”` }
        : { text: "fork", title: "you forked another session" };
    }
    case "backlog": {
      const how = o.byHand ? "started by you" : o.chained ? "after another item" : "started by itself";
      const long = o.byHand ? "you started it" : o.chained ? "it was chained behind another item and started when that finished" : "it started by itself when the repo was free";
      return { text: `backlog item · ${how}`, title: `opened for the backlog item${item}; ${long}` };
    }
    case "schedule":
      // Not "started by its clock": a recurring rule run by hand posts a child
      // row the queue then starts, and that child cannot tell the two apart.
      return o.byHand
        ? { text: "from the backlog · started by you", title: `opened for an item of the backlog${item}; you started it` }
        : { text: "from the backlog", title: `opened for an item of the backlog that started by itself${item}` };
    case "agent":
      return { text: `posted by an agent · ${o.byHand ? "started by you" : "started by itself"}`, title: `an agent in another session posted${item || " this work"} for later; ${o.byHand ? "you started it" : "it started by itself"}` };
    case "fanout":
      if (o.lead) return { text: "fan-out lead", title: "opened beside a fan-out's repos to read and steer their sessions for you" };
      return { text: "fan-out", title: `opened by a fan-out that sent one prompt to several repos${item ? `:${item}` : ""}` };
    case "resurrect":
      return { text: "reopened after the usage limit", title: `the desktop reopened this conversation when the usage limit reset${item ? `, still working on${item}` : ""}` };
  }
  return null;
}

/**
 * How a create off the WIRE was opened (`SessionOrigin`): a fork, or a
 * person's tap — and of a tap, the three things its row may say: it waited out
 * a dead link on the phone (`lateMs`, both stamps on the PHONE's clock so skew
 * drops out; no `sentAt` ⇒ unknown ⇒ absent), it replaced a session
 * (`relaunched`), or it reopened an earlier conversation (`resumed`).
 */
export function createOrigin(
  m: { forkAtTurn?: string; replaceSessionId?: string; resume?: boolean; resumeSessionId?: string; askedAt?: number; sentAt?: number },
  companionOf?: string,
): SessionOrigin {
  if (m.forkAtTurn) return { kind: "fork", ...(companionOf ? { companionOf } : {}) };
  const late = typeof m.askedAt === "number" && typeof m.sentAt === "number" && Number.isFinite(m.askedAt) && Number.isFinite(m.sentAt)
    ? m.sentAt - m.askedAt : undefined;
  return {
    kind: "hand",
    ...(companionOf ? { companionOf } : {}),
    ...(late !== undefined && late >= ORIGIN_LATE_MS ? { lateMs: late } : {}),
    ...(m.replaceSessionId ? { relaunched: true as const } : (m.resume || m.resumeSessionId) ? { resumed: true as const } : {}),
  };
}
