/**
 * Time travel through a tile's past pictures (R-plugins-068): the pure half of the scrub control in the
 * enlarged tile. The desktop lists the history newest first (`PluginTileHistoryAnswer`, 2.18); the
 * slider runs oldest → "now", so position `n` (= entries.length) is the live picture and position
 * `p < n` is `entries[n - 1 - p]`. No timers, no DOM, no fetch here (`tileHistoryActions.ts` runs them).
 */
import type { PluginTileAbout, PluginTileHistoryAnswer, PluginTileHistoryEntry } from "@waterplane/shared";
import { cleanAbout } from "./tileLogic";

/** How long the finger must rest on a slider position before its picture is fetched. */
export const SCRUB_REST_MS = 120;
/** How many fetched pictures (object URLs) the phone keeps in memory at once. */
export const HISTORY_CACHE_MAX = 40;

/** The most the phone lets a list it holds age while the sheet is open: the desktop adds entries on its own every 10 s. */
export const LIST_FRESH_MS = 10_000;

/**
 * Whether the list must be asked for again: never loaded for this tile, the live picture is not the one it was
 * loaded under (a new entry can only come with a changed picture, and at 2 s each reading must not pull the whole
 * list for nothing), or it is older than `LIST_FRESH_MS` (entries the desktop filed from the plugin's own frames).
 */
export function listStale(loaded: { key: string | null; at: number } | null, liveKey: string | null, now: number): boolean {
  return !loaded || loaded.key !== liveKey || now - loaded.at >= LIST_FRESH_MS;
}

/**
 * The entries of the simulator the tile shows now (R-plugins-070: each choice is its own timeline). `shows`:
 * the chosen choice's label (null = the tile offers no choices: every entry). Entries the desktop could not
 * name a choice for are kept on every timeline — they cannot be told apart.
 */
export function entriesFor(entries: readonly PluginTileHistoryEntry[], shows: string | null): PluginTileHistoryEntry[] {
  return shows === null ? [...entries] : entries.filter((e) => e.shows === undefined || e.shows === shows);
}

/** The slider's position of the live picture ("now"). */
export function livePos(entries: readonly PluginTileHistoryEntry[]): number {
  return entries.length;
}

/** The entry at a slider position; null = "now" (or out of range). */
export function entryAt(entries: readonly PluginTileHistoryEntry[], pos: number): PluginTileHistoryEntry | null {
  const n = entries.length;
  if (!Number.isInteger(pos) || pos < 0 || pos >= n) return null;
  return entries[n - 1 - pos] ?? null;
}

/** The slider position of an entry by id; the live position when it is not (or no longer) listed. */
export function posOf(entries: readonly PluginTileHistoryEntry[], id: string | null): number {
  if (id === null) return entries.length;
  const i = entries.findIndex((e) => e.id === id);
  return i < 0 ? entries.length : entries.length - 1 - i;
}

/** One step older (-1) or newer (+1), held inside oldest..now. */
export function stepPos(pos: number, dir: -1 | 1, n: number): number {
  return Math.min(n, Math.max(0, pos + dir));
}

/** The pictures worth fetching ahead: the one older and the one newer than `pos` (never "now"). */
export function neighbourIds(entries: readonly PluginTileHistoryEntry[], pos: number): string[] {
  return [entryAt(entries, pos - 1), entryAt(entries, pos + 1)].filter((e): e is PluginTileHistoryEntry => e !== null).map((e) => e.id);
}

/** Whether the picture asked for (`want`; null = "now") is still on its way: another one is drawn, and no failure was said. */
export function pictureLoading(want: string | null, drawn: string | null, error: string | null): boolean {
  return want !== null && want !== drawn && error === null;
}

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** "11:12:04" in the phone's own time zone, 24 h. */
export function secClock(ts: number): string {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** What a picture shows, each fact once: its label, the app, the device (the picked one's name only when the device does not already say it). */
export function pictureWords(label: string | null | undefined, shows: string | null | undefined, about: PluginTileAbout | null | undefined): string[] {
  const out: string[] = [];
  for (const w of [label, about?.app, shows, about?.device].map((x) => x?.trim() ?? "")) {
    if (!w || out.includes(w)) continue;
    if (w === shows?.trim() && about?.device?.includes(w)) continue;
    out.push(w);
  }
  return out;
}

/**
 * When a past picture was on screen: "11:12:04 · 3m ago", or for one seen over several readings
 * "shown 11:10:02–11:12:40 · 3m ago" (the age of the last sighting), then its label, the app
 * and the device when the desktop named them.
 */
export function historyWhenWords(e: PluginTileHistoryEntry, now: number, ago: (ts: number, now?: number) => string): string {
  const span = e.lastSeenAt - e.capturedAt >= 1000;
  // Past 20 h a bare clock could be today or yesterday: the weekday goes first.
  const day = now - e.capturedAt > 20 * 3600e3 ? `${new Date(e.capturedAt).toLocaleDateString([], { weekday: "short" })} ` : "";
  const when = span ? `shown ${day}${secClock(e.capturedAt)}–${secClock(e.lastSeenAt)}` : `${day}${secClock(e.capturedAt)}`;
  return [when, ago(span ? e.lastSeenAt : e.capturedAt, now), ...pictureWords(e.label, e.shows, e.about)].filter(Boolean).join(" · ");
}

/** The second line while looking back, only when the 2 s loop was on: it waits until "back to live". Null = no line. */
export function lookBackWords(auto: boolean): string | null {
  return auto ? "Auto-update paused." : null;
}

/** The one line for a tile with nothing to scrub that also is not being recorded; null otherwise (no control, no words). */
export function historyEmptyWords(h: { entries: readonly unknown[]; recording: unknown } | null): string | null {
  if (!h || h.entries.length > 0 || h.recording !== null) return null;
  return "No past pictures: the desktop records this tile only while it is on for a repo.";
}

/** Whether to draw the scrub control at all. */
export function canScrub(h: { entries: readonly unknown[] } | null): boolean {
  return !!h && h.entries.length > 0;
}

const MIMES = new Set(["image/png", "image/jpeg"]);

/** The host's history answer, cleaned: a malformed entry is dropped, never drawn; a malformed `recording` is "not recording". */
export function cleanHistory(a: PluginTileHistoryAnswer): PluginTileHistoryAnswer {
  if (!a.ok) return a;
  const entries = (Array.isArray(a.entries) ? a.entries : []).filter((e): e is PluginTileHistoryEntry => {
    const x = e as Partial<PluginTileHistoryEntry> | null;
    return !!x && typeof x.id === "string" && x.id !== "" && typeof x.mime === "string" && MIMES.has(x.mime)
      && typeof x.capturedAt === "number" && typeof x.lastSeenAt === "number";
  }).map((e) => {
    // R-plugins-070: a measurement outside 0..1 is not one, never drawn.
    const ok = (v: unknown): boolean => v === undefined || (typeof v === "number" && v >= 0 && v <= 1);
    const about = cleanAbout(e.about);
    if (ok(e.change) && ok(e.novel) && !e.about) return e;
    const { change, novel, about: _raw, ...rest } = e;
    return { ...rest, ...(about ? { about } : {}), ...(ok(change) ? { change } : {}), ...(ok(novel) ? { novel } : {}) };
  });
  const rec = a.recording as { everyMs?: unknown } | null;
  const recording = rec && typeof rec === "object" && typeof rec.everyMs === "number" ? { everyMs: rec.everyMs } : null;
  return { ok: true, entries, recording };
}

/** A small least-recently-used map; `onDrop` is told of every value pushed out (or cleared), e.g. to revoke an object URL. */
export interface Lru<V> {
  get(key: string): V | undefined;
  set(key: string, value: V): void;
  has(key: string): boolean;
  readonly size: number;
  clear(): void;
}

export function createLru<V>(max: number, onDrop: (value: V, key: string) => void = () => {}): Lru<V> {
  const m = new Map<string, V>();
  return {
    get(key) {
      const v = m.get(key);
      if (v === undefined) return undefined;
      m.delete(key);
      m.set(key, v);
      return v;
    },
    set(key, value) {
      const old = m.get(key);
      if (old !== undefined) { m.delete(key); if (old !== value) onDrop(old, key); }
      m.set(key, value);
      while (m.size > max) {
        const [k, v] = m.entries().next().value as [string, V];
        m.delete(k);
        onDrop(v, k);
      }
    },
    has: (key) => m.has(key),
    get size() { return m.size; },
    clear() {
      for (const [k, v] of m) onDrop(v, k);
      m.clear();
    },
  };
}
