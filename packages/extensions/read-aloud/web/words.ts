/** What the player says about itself, once for the bar and the screen. Pure. */
import type { Offer, Reading } from "./playerLogic.ts";

export const SPEEDS: readonly number[] = [0.8, 1, 1.25, 1.5, 1.75, 2];
/** What was stored may be from another version of this list. */
export const speedOf = (stored: unknown): number => SPEEDS.find((s) => s === stored) ?? 1;
export const speedWords = (speed: number): string => `${speed}×`;

export const MODE_WORDS = { gist: "Summary", written: "As written", reworded: "Reworded" } as const;

/** Where back and next lead: to a sentence, once there are some; at the end there is no next one. */
export function moves(r: Reading): { back: boolean; next: boolean } {
  const back = r.segments.length > 0;
  return { back, next: back && r.status !== "ended" };
}

/**
 * The strip's keys beside play and stop. A reason or a wait gets the room of back and next. `full`: a summary's way to
 * all of the answer, while it is written and when it is over; the player screen offers it all along.
 */
export function barKeys(r: Reading, wait: string | null): { back: boolean; next: boolean; full: boolean } {
  const { back, next } = moves(r), quiet = r.why !== null || wait !== null;
  return { back: back && !quiet, next: next && !quiet, full: r.mode === "gist" && !next };
}

/**
 * The sentence on now as a person would write it. An announcement ("The question.") shows what it announces, and a
 * summary starts by saying that it is one: what it leaves out nobody can hear.
 */
export function lineOf(r: Reading): string {
  const line = r.segments[r.index]?.show || r.segments[r.index + 1]?.show || "";
  return line && r.mode === "gist" && r.index === 0 ? `${MODE_WORDS.gist}: ${line}` : line;
}

/** What it is waiting for: words, or their sound. */
function waitWords(r: Reading): string {
  if (r.turnId === null) return "fetching the last answer…";
  if (!r.link) return "waiting for the desktop";
  if (r.segments.length || r.mode === "written") return "waiting for the voice";
  return r.mode === "gist" ? "writing a summary…" : "rewording it…";
}

/**
 * What stands where the words would be, null while there is nothing to say. `long`: a sound has been waited for long
 * enough to wonder. Paused before its words came there is nothing else to show, so that says both.
 */
export function waitOf(r: Reading | null, long: boolean): string | null {
  if (!r || r.why) return null;
  if (r.status === "preparing" || (r.status === "loading" && long)) return waitWords(r);
  return r.status === "paused" && !r.segments.length ? `paused, ${waitWords(r)}` : null;
}

/** `age`: how long ago this phone saved the answer that is read now. */
export const savedWords = (age: string): string => `The desktop did not answer. This is the last answer this phone saved, ${age}.`;

export const OFFER_WORDS: Readonly<Record<Offer, string>> = { written: "read it as written", again: "try again", anyway: "read it anyway", agree: "OK, write it", writer: "choose who writes" };
/** The same on the bar, where the reason needs the room. */
export const SHORT_OFFER: Readonly<Record<Offer, string>> = { written: "full text", again: "try again", anyway: "read anyway", agree: "read first", writer: "choose" };

export function leftWords(ms: number | null): string {
  if (ms === null) return "";
  return ms < 60_000 ? "under 1 min left" : `about ${Math.round(ms / 60_000)} min left`;
}
