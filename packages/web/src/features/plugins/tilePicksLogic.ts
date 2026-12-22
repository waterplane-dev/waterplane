/**
 * Pictures picked in the enlarged tile to mark up (R-plugins-071): the pure half. What identifies a pick, the
 * words that travel with it (which simulator, which app, which device, when it was on screen, what the tile said) and its
 * file name. No DOM, no fetch, no store here (`tilePickActions.ts`).
 */
import type { PluginTileAbout, PluginTileHistoryEntry, PluginTileLine } from "@waterplane/shared";

/** The most pictures selected at once: each is held in memory until it is marked up, and a collage past this is unreadable. */
export const PICKS_MAX = 12;
/** The most characters of the tile's own status lines that travel with a live picture. */
export const PICK_LINES_MAX = 200;

/** What the sheet shows now, as the pick needs it: the live reading, or one past entry. */
export type ShownPicture =
  | { kind: "live"; src: string; capturedAt: number; shows: string | null; about: PluginTileAbout | null; lines: readonly PluginTileLine[] }
  | { kind: "past"; entry: PluginTileHistoryEntry };

/** One selected picture's identity: the same picture of the same tile is selected once. */
export function pickKey(tileId: string, p: ShownPicture): string {
  return p.kind === "past" ? `${tileId}|past|${p.entry.id}` : `${tileId}|live|${p.src}`;
}

export function pickTime(p: ShownPicture): number {
  return p.kind === "past" ? p.entry.capturedAt : p.capturedAt;
}

const pad2 = (n: number): string => String(n).padStart(2, "0");
const day = (d: Date): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const clock = (d: Date): string => `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
/** "+01:00": said, because the reader compares the time with logs written on another machine. */
function offset(d: Date): string {
  const m = -d.getTimezoneOffset();
  const a = Math.abs(m);
  return `${m < 0 ? "-" : "+"}${pad2(Math.floor(a / 60))}:${pad2(a % 60)}`;
}

/** "taken 2026-12-19 11:12:04 +01:00", or the span it stayed on screen. */
export function whenFact(from: number, to: number = from): string {
  const a = new Date(from), b = new Date(to);
  if (to - from < 1000) return `taken ${day(a)} ${clock(a)} ${offset(a)}`;
  const end = day(a) === day(b) ? clock(b) : `${day(b)} ${clock(b)}`;
  return `on screen ${day(a)} ${clock(a)} to ${end} ${offset(b)}`;
}

/** One line inside `path (marked: …)`: no line breaks, and no bracket or semicolon that would end the clause early. */
const plain = (s: string): string => s.replace(/[()[\]{}]/g, " ").replace(/;/g, ",").replace(/\s+/g, " ").trim();

/** The app and the device on a picture, live or past. */
export function pickAbout(p: ShownPicture): PluginTileAbout | null {
  return (p.kind === "past" ? p.entry.about : p.about) ?? null;
}

/** The name under a selected picture: the device, else the one picked on the tile. */
export function pickCaption(p: ShownPicture): string | null {
  return pickAbout(p)?.device ?? (p.kind === "past" ? p.entry.shows : p.shows) ?? null;
}

/**
 * The words that travel with the picture. The tile's status lines only with a LIVE picture: they describe now, and
 * beside a past one they would be a wrong fact.
 */
export function pickFacts(title: string, p: ShownPicture): string {
  const shows = p.kind === "past" ? p.entry.shows : p.shows;
  const when = p.kind === "past" ? whenFact(p.entry.capturedAt, p.entry.lastSeenAt) : whenFact(p.capturedAt);
  const label = p.kind === "past" ? p.entry.label : undefined;
  const about = pickAbout(p);
  const said = p.kind === "live" ? plain(p.lines.filter((l) => l.tone !== "dim" && !about?.device?.includes(l.text)).map((l) => l.text).join(" / ")) : "";
  return [
    `screen of ${plain(title)}`,
    about?.app ? `app ${plain(about.app)}` : "",
    shows && !about?.device?.includes(shows) ? plain(shows) : "",
    about?.device ? `device ${plain(about.device)}` : "",
    when,
    label && label !== about?.app ? plain(label) : "",
    said.length > PICK_LINES_MAX ? `${said.slice(0, PICK_LINES_MAX).trimEnd()}…` : said,
  ].filter(Boolean).join(", ");
}

/** "garmin-simulator-20261219-111204.png": readable in the inbox, and two pictures never share one by accident of a generic name. */
export function pickFileName(title: string, at: number, mime: string): string {
  const slug = title.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join("-") || "simulator";
  const d = new Date(at);
  return `${slug}-${day(d).replace(/-/g, "")}-${clock(d).replace(/:/g, "")}.${mime === "image/jpeg" ? "jpg" : "png"}`;
}

/** The mark-up button: with nothing selected it takes the picture on screen, else exactly the selected ones. */
export function markUpWords(selected: number): string {
  return selected === 0 ? "annotate this" : `annotate ${selected} selected`;
}
