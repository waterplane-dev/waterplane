/** The list's times: English, 24 h, a year only when it is not this one. Pure: `now` is always passed in. */
import { DAY_LABELS, clockText, datePattern, dayText, localDaysBetween } from "@waterplane/shared";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MIN = 60_000, HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** In the order the person chose in Settings; where they chose none, "5 Jan". */
function dayOf(t: number, now: number): string {
  const own = datePattern();
  if (own) return dayText(t, own, now);
  const d = new Date(t);
  const year = d.getFullYear() === new Date(now).getFullYear() ? "" : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year}`;
}

/** "today 17:00", "tomorrow 09:00", "Mon 09:00" within a week, else "5 Jan". */
export function when(t: number, now: number): string {
  const days = localDaysBetween(now, t);
  if (days === 0) return `today ${clockText(t)}`;
  if (days === 1) return `tomorrow ${clockText(t)}`;
  if (days > 1 && days < 7) return `${DAY_LABELS[new Date(t).getDay()]} ${clockText(t)}`;
  return dayOf(t, now);
}

/** `when`, with the clock time however far off: for a time a person sets or has just set. */
export function whenAt(t: number, now: number): string {
  const days = localDaysBetween(now, t);
  return days >= 0 && days < 7 ? when(t, now) : `${dayOf(t, now)} ${clockText(t)}`;
}

/** When something began: "14:05" today, "5 Jan 14:05" before. */
export function since(t: number, now: number): string {
  return localDaysBetween(now, t) === 0 ? clockText(t) : `${dayOf(t, now)} ${clockText(t)}`;
}

/** "just now", "12 min ago", "3 h ago", "2 days ago". */
export function ago(t: number, now: number): string {
  const ms = now - t;
  if (ms < MIN) return "just now";
  if (ms < HOUR) return `${Math.floor(ms / MIN)} min ago`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h ago`;
  const days = Math.floor(ms / DAY);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
