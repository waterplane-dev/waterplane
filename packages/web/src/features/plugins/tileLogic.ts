/**
 * The main-view tile's pure half: when to poll, how an answer becomes what is shown, and the words.
 * No timers and no DOM here; `tileStore.ts` runs them. Rules (owner 2026-11-30): ONE refresh button, ONE
 * setting "auto-update every 2 s" (off by default, per phone), nothing else asks the desktop.
 */
import type { PluginTileAnswer, PluginTileLine } from "@waterplane/shared";

/** The auto-update period, measured from the previous answer landing. */
export const TILE_AUTO_MS = 2000;

/** What the tile shows for one plugin: only the LATEST picture, in memory (never stored). */
export interface TileState {
  /** A read is out. */
  inflight: boolean;
  /** When the last good answer landed (the host's `at`); null = none yet. */
  at: number | null;
  /** `data:` URL of the latest picture; null = none (see `note`). */
  src: string | null;
  /** When the picture was taken (ms). */
  capturedAt: number | null;
  lines: PluginTileLine[];
  note: string | null;
  /** The last refresh's refusal, in words; cleared by the next good answer. */
  error: string | null;
}

export const EMPTY_TILE: TileState = { inflight: false, at: null, src: null, capturedAt: null, lines: [], note: null, error: null };

/** A read begins: the previous picture and lines stay. */
export function startRead(prev: TileState | undefined): TileState {
  return { ...(prev ?? EMPTY_TILE), inflight: true };
}

/** An answer lands. A refusal keeps the previous picture and lines and states the error. */
export function landAnswer(prev: TileState | undefined, a: PluginTileAnswer): TileState {
  const p = prev ?? EMPTY_TILE;
  if (!a.ok) return { ...p, inflight: false, error: a.error || "the desktop refused" };
  return {
    inflight: false,
    at: a.at,
    src: a.frame ? `data:${a.frame.mime};base64,${a.frame.data}` : null,
    capturedAt: a.frame ? a.frame.capturedAt : null,
    lines: a.lines,
    note: a.note ?? null,
    error: null,
  };
}

/** The read could not be made at all (offline, a throw). Same keep-what-was rule. */
export function failRead(prev: TileState | undefined, why: string): TileState {
  return landAnswer(prev, { ok: false, error: why });
}

/** When what is SHOWN was made: the picture's own time, else the answer's. */
export function shownAt(s: TileState): number | null {
  return s.src ? (s.capturedAt ?? s.at) : s.at;
}

/** "12s ago" over `ago`'s own wording, or the sentence when nothing was ever read. */
export function ageWords(s: TileState, now: number, ago: (ts: number, now?: number) => string): string {
  const t = shownAt(s);
  return t === null ? "not read yet" : ago(t, now);
}

/** The error sentence with the age of what stays on screen ("Could not refresh: x. Showing the picture from 14s ago."). */
export function errorWords(s: TileState, now: number, ago: (ts: number, now?: number) => string): string | null {
  if (!s.error) return null;
  const t = shownAt(s);
  if (t === null) return `Could not read it: ${s.error}`;
  return `Could not refresh: ${s.error} Showing ${s.src ? "the picture" : "the last reading"} from ${ago(t, now)}.`;
}

/** Poll ONLY while the switch is on AND the page is visible AND a tile or the enlarged view is mounted. */
export function shouldPoll(x: { auto: boolean; visible: boolean; mounted: number }): boolean {
  return x.auto && x.visible && x.mounted > 0;
}

/** The first showing reads once per app run, and never while a read is out. */
export function needsFirstRead(readThisRun: boolean, s: TileState | undefined): boolean {
  return !readThisRun && !(s?.inflight);
}

/** The stored map ({ id: true }) read back; anything else is "off". */
export function parseAuto(raw: unknown): Record<string, true> {
  const out: Record<string, true> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (v === true) out[k] = true;
  }
  return out;
}

/** The next map with `id` switched; an off switch leaves no key (a default is never written back). */
export function withAuto(map: Record<string, true>, id: string, on: boolean): Record<string, true> {
  const next = { ...map };
  if (on) next[id] = true; else delete next[id];
  return next;
}

/** The one sentence beside the switch. */
export const AUTO_WARNING = "Costs mobile data, phone battery and desktop CPU while the tile is on screen.";

/** The CSS class for a line's tone (existing tokens). */
export function toneClass(t: PluginTileLine["tone"]): string {
  return t ? `tile-line tile-${t}` : "tile-line";
}
