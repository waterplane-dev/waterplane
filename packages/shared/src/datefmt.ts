/**
 * **How a calendar date is written, as a person's own choice** — e.g.
 * `yyyy.mm.dd` ⇒ `2026.11.26`. Pure; the phone's store is `web/dateFmt.ts`,
 * synced (`<prefix>dateFormat`) because it is a fact about the person, like
 * `repoColors`.
 *
 * Tokens (case-insensitive, longest first): `yyyy` 2026 · `yy` 26 · `mmm` Nov ·
 * `mm` 11 · `m` 11 (no pad) · `dd` 06 · `d` 6. Anything else is copied as is.
 * The empty pattern is the DEVICE's own (`Intl`, the behaviour before this
 * was a choice). Only the date is decided here; a clock time stays HH:MM.
 *
 * Three forms every screen picks from, so no screen invents a fourth:
 * - `dateText`  — the full date, always with the year.
 * - `dayText`   — the year dropped when it is this year (`11.26`), kept otherwise.
 * - `dayTimeText` — `dayText` plus HH:MM.
 */
import { localDaysBetween } from "./calday.js";

/** The empty string: the device's own way of writing a date. */
export const DATE_FMT_DEVICE = "";

/** The presets a person picks from; a custom pattern is any other string. */
export const DATE_FMT_PRESETS: readonly string[] = [DATE_FMT_DEVICE, "yyyy.mm.dd", "yyyy-mm-dd", "dd.mm.yyyy", "mm/dd/yyyy", "d mmm yyyy"];

/**
 * The pattern in force in THIS process — the phone's store (`web/dateFmt.ts`)
 * sets it, the one writer; pure word files anywhere (extensions' too) read it
 * through `datePattern()` so they need no React and no SDK, and a test pins it
 * with `setDatePattern` instead of depending on the machine's locale. The host
 * never sets it: its words stay its locale's.
 */
let current = DATE_FMT_DEVICE;
export const datePattern = (): string => current;
export function setDatePattern(p: string): void { current = cleanDateFmt(p); }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TOKEN = /yyyy|yy|mmm|mm|m|dd|d/gi;
const YEAR = /yyyy|yy/i;

/** A stored value read back: a string with at least one day and one month token, ≤ 32 chars; else the device's. */
export function cleanDateFmt(v: unknown): string {
  if (typeof v !== "string") return DATE_FMT_DEVICE;
  const s = v.trim();
  if (!s || s.length > 32) return DATE_FMT_DEVICE;
  const toks = (s.match(TOKEN) ?? []).map((t) => t.toLowerCase());
  const hasDay = toks.some((t) => t === "d" || t === "dd");
  const hasMonth = toks.some((t) => t.startsWith("m"));
  return hasDay && hasMonth ? s : DATE_FMT_DEVICE;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** The pattern with its year token and ONE separator beside it removed: `yyyy.mm.dd` ⇒ `mm.dd`, `d mmm yyyy` ⇒ `d mmm`. */
export function withoutYear(pattern: string): string {
  const m = YEAR.exec(pattern);
  if (!m) return pattern;
  const at = m.index;
  const end = at + m[0].length;
  const isSep = (c: string | undefined) => c != null && !/[a-z0-9]/i.test(c);
  // Year first: drop it and the separator AFTER it; otherwise the separator BEFORE it.
  if (at === 0) return pattern.slice(end + (isSep(pattern[end]) ? 1 : 0)).trim();
  return (pattern.slice(0, at - (isSep(pattern[at - 1]) ? 1 : 0)) + pattern.slice(end)).trim();
}

/** Fill a pattern for an instant, in local time. Pure apart from the time zone. */
export function fillDate(ts: number, pattern: string): string {
  const d = new Date(ts);
  return pattern.replace(TOKEN, (t) => {
    switch (t.toLowerCase()) {
      case "yyyy": return String(d.getFullYear());
      case "yy": return pad2(d.getFullYear() % 100);
      case "mmm": return MONTHS[d.getMonth()] ?? "";
      case "mm": return pad2(d.getMonth() + 1);
      case "m": return String(d.getMonth() + 1);
      case "dd": return pad2(d.getDate());
      default: return String(d.getDate());
    }
  });
}

/** The full date, always with the year. */
export function dateText(ts: number, pattern: string): string {
  if (!Number.isFinite(ts)) return "";
  if (!pattern) return new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  return fillDate(ts, pattern);
}

/** The date, without the year when it is the current one. */
export function dayText(ts: number, pattern: string, now: number = Date.now()): string {
  if (!Number.isFinite(ts)) return "";
  const sameYear = new Date(ts).getFullYear() === new Date(now).getFullYear();
  if (!pattern) {
    return new Date(ts).toLocaleDateString(undefined, sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" });
  }
  return fillDate(ts, sameYear ? withoutYear(pattern) : pattern);
}

/** How far a day may lie from now and still be named without its year: short of a year, so no two days share a name. */
const NEAR_DAYS = 300;
/**
 * A day on or beside a chart. `dayText` adds the year from 1 January on, to last week's days too, and seven of those do
 * not fit under a phone's chart. Here the year is said only where the day could be mistaken for another year's.
 */
export function chartDayText(ts: number, pattern: string = datePattern(), now: number = Date.now()): string {
  return dayText(ts, pattern, Math.abs(localDaysBetween(ts, now)) < NEAR_DAYS ? ts : now);
}

/** HH:MM, 24-hour, local. */
export function clockText(ts: number): string {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** `dayText` and the clock time. */
export function dayTimeText(ts: number, pattern: string, now: number = Date.now()): string {
  if (!Number.isFinite(ts)) return "";
  return `${dayText(ts, pattern, now)} ${clockText(ts)}`;
}

/** `dateText` and the clock time — for a moment that must be read without context (a log line, a receipt). */
export function dateTimeText(ts: number, pattern: string): string {
  if (!Number.isFinite(ts)) return "";
  return `${dateText(ts, pattern)} ${clockText(ts)}`;
}

/** A past moment, as short as it can be said without doubt: today the time, within six days "Wed 14:05", else the day and
 *  time in the person's own date order. A weekday alone seven days back would be read as this week's. */
export function whenText(ts: number, now: number = Date.now()): string {
  const d = new Date(ts);
  const t = clockText(ts);
  if (d.toDateString() === new Date(now).toDateString()) return t;
  const days = (now - ts) / 86400e3;
  if (days >= 0 && days < 6) return `${d.toLocaleDateString([], { weekday: "short" })} ${t}`;
  return dayTimeText(ts, datePattern(), now);
}
