/**
 * What typed words on the start page mean: the repo, a new or an open session, when it runs, on which model, or a build
 * or a screen. Worked out on the phone by the person's own list of words (`routewords.ts`), never by a model.
 * It SUGGESTS; nothing starts without a person's tap.
 *
 * - `sure` is false whenever no repo is left.
 * - A time nobody can read is absent, and `when` stays `at`: the phone asks for the time, it never starts
 *   work now that was asked for later.
 */
import { addLocalDays } from "./calday.js";
import { wallClockToEpoch } from "./schedule.js";

/** How much of the words is used (`promptRouteWords`). */
export const PROMPT_ROUTE_TEXT_CHARS = 8000;
/** A start further ahead than this is a misread date, not a plan. */
export const PROMPT_ROUTE_MAX_DAYS = 60;

export const PROMPT_ROUTE_WHENS = ["now", "free", "at", "reset", "backlog", "repeat"] as const;
/** `free`: when nothing runs there. `at`: at a clock time. `reset`: before a limit window starts over. `backlog`: on the
 *  list, nothing starts. `repeat`: every day, every Monday (the rule itself is set by the person). */
export type PromptRouteWhen = (typeof PROMPT_ROUTE_WHENS)[number];
export const PROMPT_ROUTE_SCREENS = ["usage", "apps", "backlog", "schedules", "questions", "settings", "gallery", "files"] as const;
export type PromptRouteScreen = (typeof PROMPT_ROUTE_SCREENS)[number];

export interface PromptRoute {
  /** `run` gives the words to a coding agent, `build` starts one of the repo's builds, `open` shows a screen (`screen` is then set). */
  do: "run" | "build" | "open";
  /** What fits the words, best first. Empty: nothing does. */
  repoIds: string[];
  /** Exactly one repo fits the words. */
  sure: boolean;
  /** An open session of `repoIds[0]` the words answer or name. Absent: a new one. */
  sessionId?: string;
  when: PromptRouteWhen;
  /** With `at` and `repeat`: the (first) start, local "YYYY-MM-DDTHH:mm". Absent: no time anybody could read. */
  at?: string;
  model?: string;
  screen?: PromptRouteScreen;
}

/** The part of long words that is read: the start, and the end, where "tonight" and "in the garmin repo" often stand. */
export function promptRouteWords(text: string): string {
  const t = text.trim();
  if (t.length <= PROMPT_ROUTE_TEXT_CHARS) return t;
  const tail = 2000, gap = "\n…\n";
  return t.slice(0, PROMPT_ROUTE_TEXT_CHARS - tail - gap.length) + gap + t.slice(-tail);
}

const LOCAL = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::\d\d(?:\.\d+)?)?$/;
/** A wall-clock time that exists on a calendar, as its five numbers. */
function localParts(at: unknown): [number, number, number, number, number] | null {
  const m = typeof at === "string" ? LOCAL.exec(at.trim()) : null;
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]), h = Number(m[4]), mi = Number(m[5]);
  const day = new Date(Date.UTC(y, mo - 1, d));
  if (day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d || h > 23 || mi > 59) return null;
  return [y, mo, d, h, mi];
}

/** "YYYY-MM-DDTHH:mm" out of what was written, or undefined. */
export function cleanLocalTime(at: unknown): string | undefined {
  const p = localParts(at);
  if (!p) return undefined;
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${String(p[0]).padStart(4, "0")}-${two(p[1])}-${two(p[2])}T${two(p[3])}:${two(p[4])}`;
}

/** The instant a local time means in `tz` (absent or unknown zone: this machine's). Undefined when unreadable, past, or
 *  more than `PROMPT_ROUTE_MAX_DAYS` ahead. */
export function routeAtMs(at: string | undefined, nowMs: number, tz?: string): number | undefined {
  const p = localParts(at);
  if (!p) return undefined;
  const ms = wallClockToEpoch(p[0], p[1] - 1, p[2], p[3], p[4], tz || null);
  return Number.isFinite(ms) && ms > nowMs && ms <= addLocalDays(nowMs, PROMPT_ROUTE_MAX_DAYS) ? ms : undefined;
}
