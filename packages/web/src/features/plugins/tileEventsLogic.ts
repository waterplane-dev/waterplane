/**
 * Where the screen changed in a tile's history (R-plugins-070, owner 2026-12-12): the red marks under the
 * time-travel slider and the "event" hops. The desktop measures each entry's `novel`: the share of the
 * screen (0..1) that changed from the picture before AND shows something that part of the screen did not
 * show within the last hour — so a ticking clock never counts (on the owner's grid of ten watch faces the
 * raw change made every picture an event). This file only groups and words it — no DOM, no fetch.
 *
 * An EVENT is a run of change, not one picture: consecutive pictures that each brought at least
 * `EVENT_MIN` new screen, each taken within the join window of the one before (`eventJoinMs`: a few of the
 * desktop's recording intervals), are one event (an animation, a test job stepping through screens, a
 * scroll). Pictures with less never start an event and never split one. The hops land on an event's first picture.
 *
 * Positions are the slider's: oldest 0 … newest `n - 1`, "now" = `n` (`tileHistoryLogic.ts`).
 */
import type { PluginTileHistoryEntry } from "@waterplane/shared";

/** The least share of the screen a picture must change to start or carry an event. */
export const EVENT_MIN = 0.02;
/** The shortest join window: the longest pause between two changed pictures of one event. */
export const EVENT_JOIN_MS = 30_000;

/** The join window for a desktop that records every `everyMs` (null = not recording): two missed readings still join. */
export function eventJoinMs(recording: { everyMs: number } | null): number {
  return Math.max(EVENT_JOIN_MS, recording && recording.everyMs > 0 ? Math.round(recording.everyMs * 2.5) : 0);
}
/** The most marks drawn under the slider; more entries share a mark, which shows their biggest change. */
export const MARK_BINS_MAX = 240;

export interface TileEvent {
  /** Slider positions of its first and last picture. */
  from: number;
  to: number;
  /** How many of its pictures changed at least `EVENT_MIN`. */
  pictures: number;
  /** Its biggest single change (0..1) and that picture's capture time. */
  peak: number;
  peakAt: number;
  /** Capture times of its first and last picture. */
  start: number;
  end: number;
}

/** The entries oldest first (the slider's order) from the desktop's newest-first list. */
const oldestFirst = (entries: readonly PluginTileHistoryEntry[]): PluginTileHistoryEntry[] => [...entries].reverse();

/** Whether any entry carries a measurement (no marks, no legend, no hops otherwise). */
export function hasChanges(entries: readonly PluginTileHistoryEntry[]): boolean {
  return entries.some((e) => typeof e.novel === "number");
}

/** The events, oldest first. */
export function tileEvents(entries: readonly PluginTileHistoryEntry[], joinMs: number = EVENT_JOIN_MS): TileEvent[] {
  const out: TileEvent[] = [];
  let cur: TileEvent | null = null;
  oldestFirst(entries).forEach((e, pos) => {
    const c = e.novel;
    if (typeof c !== "number" || c < EVENT_MIN) return;
    if (cur && e.capturedAt - cur.end <= joinMs) {
      cur.to = pos;
      cur.pictures += 1;
      cur.end = e.capturedAt;
      if (c > cur.peak) { cur.peak = c; cur.peakAt = e.capturedAt; }
      return;
    }
    cur = { from: pos, to: pos, pictures: 1, peak: c, peakAt: e.capturedAt, start: e.capturedAt, end: e.capturedAt };
    out.push(cur);
  });
  return out;
}

/** The first picture of the next event after `pos` (newer); null = none. */
export function nextEventPos(events: readonly TileEvent[], pos: number): number | null {
  return events.find((ev) => ev.from > pos)?.from ?? null;
}

/** The first picture of the event before `pos` (older); from inside an event, that event's start. null = none. */
export function prevEventPos(events: readonly TileEvent[], pos: number): number | null {
  for (let i = events.length - 1; i >= 0; i--) if (events[i]!.from < pos) return events[i]!.from;
  return null;
}

/** The event `pos` lies in, with its 1-based number; null = none. */
export function eventAt(events: readonly TileEvent[], pos: number): { ev: TileEvent; nth: number } | null {
  const i = events.findIndex((ev) => pos >= ev.from && pos <= ev.to);
  return i < 0 ? null : { ev: events[i]!, nth: i + 1 };
}

/**
 * How red a mark is drawn (opacity 0..1) for a change: the square root, so a change of a few percent is
 * already visible and half the screen is close to full. Not measured ⇒ 0 (no mark, never a guessed one).
 */
export function markAlpha(change: number | undefined): number {
  if (typeof change !== "number" || !(change > 0)) return 0;
  return Math.min(1, Math.sqrt(change) * 1.4);
}

export interface Mark { from: number; to: number; alpha: number }

/** The marks under the slider: one per entry, or per bin of entries (biggest change wins) past `MARK_BINS_MAX`. Unmarked bins are left out. */
export function changeMarks(entries: readonly PluginTileHistoryEntry[], maxBins: number = MARK_BINS_MAX): Mark[] {
  const list = oldestFirst(entries);
  const n = list.length;
  const bins = Math.min(n, maxBins);
  const out: Mark[] = [];
  for (let b = 0; b < bins; b++) {
    const lo = Math.floor((b * n) / bins), hi = Math.floor(((b + 1) * n) / bins) - 1;
    let alpha = 0;
    for (let p = lo; p <= hi; p++) alpha = Math.max(alpha, markAlpha(list[p]!.novel));
    if (alpha > 0) out.push({ from: lo, to: hi, alpha });
  }
  return out;
}

const pct = (c: number): string => `${c >= 0.995 ? 100 : Math.max(1, Math.round(c * 100))}%`;

/** The legend under the slider: what the marks mean and one computed reading. null = nothing measured. */
export function changeLegendWords(entries: readonly PluginTileHistoryEntry[], events: readonly TileEvent[], clock: (ts: number) => string): string | null {
  if (!hasChanges(entries)) return null;
  const what = "Red under the slider: how much of the screen is new, darker is more (a clock does not count)";
  if (events.length === 0) return `${what}. No picture brought ${pct(EVENT_MIN)} or more new.`;
  const big = events.reduce((a, b) => (b.peak > a.peak ? b : a));
  return `${what}. ${events.length} ${events.length === 1 ? "event" : "events"}; the biggest: ${pct(big.peak)} new at ${clock(big.peakAt)}.`;
}

const span = (ms: number): string => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`);

/** The line while the slider rests inside an event: "Event 3 of 7: 12 pictures over 40 s, up to 63% of the screen new." */
export function eventWords(at: { ev: TileEvent; nth: number }, total: number): string {
  const { ev, nth } = at;
  const pics = ev.pictures === 1 ? "1 picture" : `${ev.pictures} pictures over ${span(ev.end - ev.start)}`;
  return `Event ${nth} of ${total}: ${pics}, up to ${pct(ev.peak)} of the screen new.`;
}
