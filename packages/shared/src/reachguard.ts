/**
 * **The reach guard's outage log, as both ends read it.** The desktop's reach
 * guard (`host/reachguardscript.ts`, a LaunchAgent independent of the daemon)
 * appends one JSON line per outage: when the phone could not have reached this
 * desktop, why, the readings that decided it, and what the guard did. The host
 * serves it (`GET /api/host/outages`), the phone draws it on *This desktop* and,
 * once per outage, names the cause in a note after it reconnects.
 *
 * - **One line per outage, written when it ENDS** (a gap is written after the
 *   fact by definition). An outage still going is the report's `ongoing`.
 * - **The parse is lenient**: a line it cannot use is dropped, never repaired;
 *   an unknown cause reads `unknown`, never a guess.
 * - The words live here so the push and the phone never say one cause two ways.
 *
 * macOS only: on Windows and Linux there is no guard and the report says
 * `supported: false`, which the phone draws as no section at all.
 */

export const REACH_CAUSES = ["memory", "internet", "disk", "tailscale", "unresponsive", "sleep", "unknown"] as const;
export type ReachCause = (typeof REACH_CAUSES)[number];

/** One outage, as the guard wrote it. Times are epoch ms. */
export interface ReachOutage {
  id: string;
  start: number;
  end: number;
  cause: ReachCause;
  /** The readings that decided the cause (memory pressure, swap, disk, Tailscale, internet). Shown, never re-derived. */
  readings: Record<string, unknown>;
  /** What the guard did about it, in words, or null when it only wrote it down. */
  action: string | null;
  /** One more sentence when the cause needs it ("shut down", "swap was nearly full just before"). */
  note?: string;
}

/** `GET /api/host/outages`. */
export interface ReachOutageReport {
  ok: true;
  /** False off macOS: no guard exists there, and the phone shows no section. */
  supported: boolean;
  /** The guard's last heartbeat (epoch ms), or null when it never ran here. */
  beatAt: number | null;
  /** The guard's installed version, or null when it has never written a state file. */
  version: number | null;
  /** An outage still going when the host read the state file. */
  ongoing: { start: number; cause: ReachCause; action: string | null } | null;
  /** Newest first, at most `REACH_REPORT_MAX`. */
  outages: ReachOutage[];
}

export const REACH_REPORT_MAX = 30;

const isCause = (c: unknown): c is ReachCause => typeof c === "string" && (REACH_CAUSES as readonly string[]).includes(c);
const isTime = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** One JSONL line → an outage, or null when it is not one. */
export function parseOutageLine(line: string): ReachOutage | null {
  const t = line.trim();
  if (!t) return null;
  let o: unknown;
  try { o = JSON.parse(t); } catch { return null; }
  if (!o || typeof o !== "object") return null;
  const r = o as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id || !isTime(r.start) || !isTime(r.end) || r.end < r.start) return null;
  return {
    id: r.id,
    start: r.start,
    end: r.end,
    cause: isCause(r.cause) ? r.cause : "unknown",
    readings: r.readings && typeof r.readings === "object" && !Array.isArray(r.readings) ? r.readings as Record<string, unknown> : {},
    action: typeof r.action === "string" && r.action ? r.action : null,
    ...(typeof r.note === "string" && r.note ? { note: r.note } : {}),
  };
}

/** The whole file → outages, newest first, at most `max`. */
export function parseOutageLog(text: string, max = REACH_REPORT_MAX): ReachOutage[] {
  const out: ReachOutage[] = [];
  for (const line of text.split("\n")) {
    const o = parseOutageLine(line);
    if (o) out.push(o);
  }
  out.sort((a, b) => b.end - a.end);
  return out.slice(0, max);
}

/** How long the guard's unloading of a local model stays worth saying where the models are shown. */
export const GUARD_UNLOAD_SAID_MS = 12 * 3_600_000;

/** The newest time the guard took a local model out of memory, off its own words ("unloaded <names>; …"); null when it did not lately. */
export function guardUnloaded(d: Pick<ReachOutageReport, "ongoing" | "outages">, now: number): { names: string; at: number } | null {
  for (const o of [...(d.ongoing ? [d.ongoing] : []), ...d.outages]) {
    const names = /(?:^|; )unloaded ([^;]+)/.exec(o.action ?? "")?.[1]?.trim();
    if (names && !/^nothing\b/.test(names)) return now - o.start < GUARD_UNLOAD_SAID_MS ? { names, at: o.start } : null;
  }
  return null;
}

/** The cause as a short phrase: "memory ran out". */
export function reachCauseWords(c: ReachCause): string {
  switch (c) {
    case "memory": return "memory ran out";
    case "internet": return "the desktop's internet was down";
    case "disk": return "the disk was nearly full and Tailscale stopped";
    case "tailscale": return "Tailscale lost its connection";
    case "unresponsive": return "the desktop stopped responding";
    case "sleep": return "the desktop was asleep or off";
    default: return "cause unknown";
  }
}

/** A span of time, short: "40 s", "12 min", "2 h 5 min". */
export function reachSpanWords(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/**
 * The outage the phone should name once after it reconnects: the newest one
 * that ENDED after the phone lost the desktop (`downSince`, less a minute of
 * slack for the two clocks) and that the phone has not named before. A sleep is
 * never named: the person knows their desktop sleeps, and a note every morning
 * would teach them to ignore the note.
 */
export function reconnectOutage(outages: readonly ReachOutage[], downSince: number, seenId: string | null): ReachOutage | null {
  for (const o of outages) {
    if (o.end < downSince - 60_000) continue;
    if (o.id === seenId) return null;
    if (o.cause === "sleep") continue;
    return o;
  }
  return null;
}

/** The one-time note: one sentence, the span and the cause; the rest is on This desktop. */
export function reconnectNoteText(o: ReachOutage): string {
  return `The desktop was out of reach for ${reachSpanWords(o.end - o.start)}: ${reachCauseWords(o.cause)} (details on This desktop).`;
}
