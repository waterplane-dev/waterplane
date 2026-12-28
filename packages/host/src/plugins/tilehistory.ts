/**
 * A plugin tile's history ON DISK (plugin API 2.18; owner 2026-12-05): the pictures its readings
 * showed — a phone's or the core's own background reading (`tilerecorder.ts`) — and the frames its
 * `history()` handed over, so a person can go back in time on a simulator's screen.
 *
 * Layout: `<state dir>/tile-history/<pluginId>/` holds content-addressed picture files
 * `<sha256-hex>.png|.jpg` (mode 0600, `writeBytesAtomic`: tmp + fsync + rename) and `index.json`
 * (`writeJsonAtomic`, read with `readJsonGuarded`: a corrupt one is moved aside and the tile starts
 * empty). The index is sorted by `capturedAt`; a picture equal (hash AND `shows`) to its neighbour
 * before it in time only moves that entry's `lastSeenAt`; a picture that comes back after another is
 * a new entry sharing the file. Per tile at most `PLUGIN_TILE_HISTORY_MAX_ENTRIES` entries,
 * `PLUGIN_TILE_HISTORY_MAX_BYTES` of distinct files and `PLUGIN_TILE_HISTORY_MAX_AGE_MS` since last
 * seen — oldest out first; a file no entry names is deleted. A plugin id is a path segment only when
 * it matches `PLUGIN_ID_RE`; an entry is found by id in the index, never by a path built from input.
 *
 * Each entry carries `change` (R-plugins-070): the share of the screen that moved from the entry before it
 * (`tilediff.ts`), and `novel`: the share that moved AND shows something its part of the screen has not
 * shown within the last hour (`NoveltyTable`: a clock never counts). Both are measured when the picture is
 * filed; entries kept from before, and the table after a restart, by a background pass that yields between
 * pictures (`backfill`). A picture that cannot be measured has neither. Each choice the tile shows (`shows`,
 * one simulator) is its own timeline: both are measured against that choice's picture before, never another
 * simulator's, and a picture equal to it but for re-encoding (`sameScreen`) only moves its `lastSeenAt`.
 *
 * `<root>/.floors.json` records when each deleted tile was deleted (`floors`), so a restart keeps it.
 *
 * Not a slot: one instance, owned by the `PluginRegistry`. Every disk failure is logged and skipped —
 * a history that could not be written never fails a reading.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import {
  BRAND, PLUGIN_ID_RE, PLUGIN_TILE_HISTORY_ENTRY_RE, PLUGIN_TILE_HISTORY_MAX_AGE_MS, PLUGIN_TILE_HISTORY_MAX_BYTES,
  PLUGIN_TILE_HISTORY_MAX_ENTRIES, type PluginTileAbout, type PluginTileHistoryEntry,
} from "@waterplane/shared";
import { isAtomicTmpLeftover, isPlainObject, readJsonGuarded, writeBytesAtomic, writeJsonAtomic } from "../jsonstore.js";
import { frameMime } from "./plugintile.js";
import { NOVEL_WARM_MS, NoveltyTable, changeBetween, sameScreen, thumbOf, type Thumb } from "./tilediff.js";

type Mime = "image/png" | "image/jpeg";

/** One entry as stored: the wire entry plus the file's hash. */
export interface StoredTileEntry extends PluginTileHistoryEntry { hash: string }

interface TileIndex {
  v: 1;
  /** Ascending by `capturedAt`. */
  entries: StoredTileEntry[];
  /** The newest `capturedAt` taken from the plugin's `history()`: the next call's `since`. */
  pluginSince: number;
  /** How `change`/`novel` were measured: 2 = per choice. Older ones are measured again (`load`). */
  measured?: number;
}

/** The current `measured`: entries of an index without it lose `change`/`novel`, and `backfill` measures them again. */
const MEASURED = 2;

/** A picture to file. `seenAt`: when it was seen (a reading: now; a plugin frame: its `capturedAt`). */
export interface TileFrameIn { mime: Mime; bytes: Uint8Array; capturedAt: number; seenAt: number; label?: string; shows?: string; about?: PluginTileAbout }

export interface TileHistoryLimits { maxEntries: number; maxBytes: number; maxAgeMs: number }

/** Beside the tile dirs, never inside one: deleting a tile removes its whole dir. */
const FLOORS_FILE = ".floors.json";
const HASH_RE = /^[0-9a-f]{64}$/;
const FILE_RE = /^([0-9a-f]{64})\.(png|jpg)$/;
/** `capturedAt` must make a 10–16 digit id. */
const MIN_AT = 1_000_000_000;
const MAX_AT = 9_999_999_999_999_999;
const extOf = (m: Mime): string => (m === "image/png" ? "png" : "jpg");
const tag = `[${BRAND.slug}] tile history:`;

function isEntry(v: unknown): v is StoredTileEntry {
  if (!v || typeof v !== "object") return false;
  const e = v as Record<string, unknown>;
  const about = e.about as Record<string, unknown> | null | undefined;
  return typeof e.id === "string" && PLUGIN_TILE_HISTORY_ENTRY_RE.test(e.id)
    && typeof e.hash === "string" && HASH_RE.test(e.hash) && e.id.endsWith(`-${e.hash.slice(0, 12)}`)
    && (e.mime === "image/png" || e.mime === "image/jpeg")
    && Number.isSafeInteger(e.bytes) && (e.bytes as number) > 0
    && Number.isSafeInteger(e.capturedAt) && Number.isSafeInteger(e.lastSeenAt)
    && (e.label === undefined || typeof e.label === "string") && (e.shows === undefined || typeof e.shows === "string")
    && (about === undefined || (!!about && typeof about === "object" && [about.app, about.device].every((v) => v === undefined || typeof v === "string")))
    && (e.change === undefined || (typeof e.change === "number" && e.change >= 0 && e.change <= 1))
    && (e.novel === undefined || (typeof e.novel === "number" && e.novel >= 0 && e.novel <= 1));
}

/** Three decimals: a clock tick (one cell of 2048) still reads as more than none; the index stays small. */
const roundChange = (c: number): number => Math.round(c * 1000) / 1000;
/** How many brightness grids are kept in memory (by file hash), across tiles: a new picture needs only its neighbours'. */
const THUMB_CACHE_MAX = 16;

/** The entry without its hash: what the phone is told. */
function wireEntry(e: StoredTileEntry): PluginTileHistoryEntry {
  return {
    id: e.id, mime: e.mime, bytes: e.bytes, capturedAt: e.capturedAt, lastSeenAt: e.lastSeenAt,
    ...(e.label ? { label: e.label } : {}), ...(e.shows ? { shows: e.shows } : {}), ...(e.about ? { about: e.about } : {}),
    ...(e.change !== undefined ? { change: e.change } : {}), ...(e.novel !== undefined ? { novel: e.novel } : {}),
  };
}

/** `a`'s facts, with `b`'s where `a` has none: the first thing said of a picture stays. */
function mergeAbout(a: PluginTileAbout | undefined, b: PluginTileAbout | undefined): PluginTileAbout | undefined {
  return a && b ? { ...b, ...a } : a ?? b;
}

export class TileHistory {
  private readonly cache = new Map<string, TileIndex>();
  /**
   * A tombstone per tile deleted with `remove()`: the plugin's `history()` is asked only for frames after
   * it, so a plugin that keeps its own ring (ciqkit's broker) cannot hand the deleted pictures back.
   * On disk too (`FLOORS_FILE`): the delete must still hold after a restart.
   */
  private readonly floors = new Map<string, number>();
  private readonly limits: TileHistoryLimits;
  /** Brightness grids by file hash (null = could not be measured), least recently used out first. */
  private readonly thumbs = new Map<string, Thumb | null>();
  /** Tiles whose old entries are being measured now (`backfill`). */
  private readonly filling = new Set<string>();
  /** Per tile and choice (`novelKey`), what its screen showed lately; built by `backfill`, then stepped by each new picture. */
  private readonly novelty = new Map<string, NoveltyTable>();
  /** Tiles whose tables `backfill` has built (a restart starts without). */
  private readonly novelReady = new Set<string>();

  constructor(readonly root: string, private readonly now: () => number = Date.now, limits: Partial<TileHistoryLimits> = {}) {
    this.limits = {
      maxEntries: limits.maxEntries ?? PLUGIN_TILE_HISTORY_MAX_ENTRIES,
      maxBytes: limits.maxBytes ?? PLUGIN_TILE_HISTORY_MAX_BYTES,
      maxAgeMs: limits.maxAgeMs ?? PLUGIN_TILE_HISTORY_MAX_AGE_MS,
    };
    const kept = readJsonGuarded<Record<string, unknown>>(join(root, FLOORS_FILE), {}, isPlainObject);
    for (const [id, at] of Object.entries(kept)) if (Number.isSafeInteger(at)) this.floors.set(id, at as number);
  }

  /** The tile's dir, or null for an id that is not a safe path segment. */
  private dirOf(pluginId: string): string | null {
    return PLUGIN_ID_RE.test(pluginId) ? join(this.root, pluginId) : null;
  }

  private load(pluginId: string, dir: string): TileIndex {
    const hit = this.cache.get(pluginId);
    if (hit) return hit;
    const doc = readJsonGuarded<Partial<TileIndex>>(join(dir, "index.json"), { v: 1, entries: [], pluginSince: 0 },
      (v) => !!v && typeof v === "object" && Array.isArray((v as TileIndex).entries));
    const entries = (doc.entries ?? []).filter(isEntry).sort((a, b) => a.capturedAt - b.capturedAt);
    if (doc.measured !== MEASURED) for (const e of entries) { delete e.change; delete e.novel; }
    const idx: TileIndex = { v: 1, measured: MEASURED, entries, pluginSince: Math.max(Number.isSafeInteger(doc.pluginSince) ? doc.pluginSince! : 0, this.floors.get(pluginId) ?? 0) };
    this.cache.set(pluginId, idx);
    return idx;
  }

  private save(dir: string, idx: TileIndex): void {
    writeJsonAtomic(join(dir, "index.json"), idx, { mode: 0o600 });
  }

  /** Write one picture file (`writeBytesAtomic`: tmp + fsync + rename, 0600); a file already there is kept (same hash, same bytes). */
  private writeFrame(dir: string, name: string, bytes: Uint8Array): void {
    const path = join(dir, name);
    if (existsSync(path)) return;
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeBytesAtomic(path, bytes, { mode: 0o600 });
  }

  /**
   * File one picture. Returns true when the history changed (a new entry or a moved `lastSeenAt`).
   * A `capturedAt` that cannot make an id, or bytes whose signature is not `mime`, are skipped.
   */
  record(pluginId: string, f: TileFrameIn): boolean {
    const dir = this.dirOf(pluginId);
    if (!dir) return false;
    try {
      const idx = this.load(pluginId, dir);
      if (!this.apply(pluginId, dir, idx, f)) return false;
      this.gc(dir, idx);
      this.save(dir, idx);
      return true;
    } catch (e) {
      console.warn(`${tag} ${pluginId}: ${(e as Error)?.message ?? e}`);
      return false;
    }
  }

  /**
   * File a batch of pictures (a plugin's `history()` page) with ONE limits pass and ONE index write, and
   * yield to the event loop between pictures: each file is a synchronous write + fsync, and the host's
   * loop also carries every live terminal. `pluginSince` (when given) moves in the same save. A tile
   * removed while this runs stops it. Returns how many pictures changed the history.
   */
  async recordBatch(pluginId: string, frames: readonly TileFrameIn[], pluginSince?: number): Promise<number> {
    const dir = this.dirOf(pluginId);
    if (!dir) return 0;
    let changed = 0;
    try {
      const idx = this.load(pluginId, dir);
      for (const f of frames) {
        if (this.cache.get(pluginId) !== idx) return changed; // removed (or swept) meanwhile: nothing more goes to disk
        try { if (this.apply(pluginId, dir, idx, f)) changed += 1; } catch (e) { console.warn(`${tag} ${pluginId}: ${(e as Error)?.message ?? e}`); }
        await new Promise<void>((r) => setImmediate(r));
      }
      if (this.cache.get(pluginId) !== idx) return changed;
      let dirty = changed > 0;
      if (pluginSince !== undefined && Number.isSafeInteger(pluginSince) && pluginSince > idx.pluginSince) { idx.pluginSince = pluginSince; dirty = true; }
      if (dirty) { this.gc(dir, idx); this.save(dir, idx); }
    } catch (e) {
      console.warn(`${tag} ${pluginId}: ${(e as Error)?.message ?? e}`);
    }
    return changed;
  }

  /** The entry before `at` (or after, `dir` 1) showing the same choice; undefined = none. */
  private static sameShows(idx: TileIndex, at: number, shows: string | undefined, dir: -1 | 1): StoredTileEntry | undefined {
    for (let i = at + dir; i >= 0 && i < idx.entries.length; i += dir) if ((idx.entries[i]!.shows ?? "") === (shows ?? "")) return idx.entries[i];
    return undefined;
  }

  /** Put one picture into `idx` (and its file on disk), without the limits pass or the index write. True = the index changed. */
  private apply(pluginId: string, dir: string, idx: TileIndex, f: TileFrameIn): boolean {
    const capturedAt = Math.floor(f.capturedAt);
    if (!Number.isSafeInteger(capturedAt) || capturedAt < MIN_AT || capturedAt > MAX_AT) return false;
    if (frameMime(f.bytes) !== f.mime) return false;
    const hash = createHash("sha256").update(f.bytes).digest("hex");
    const seenAt = Math.max(capturedAt, Math.floor(f.seenAt));
    // The neighbour BEFORE it in time (the newest, for a fresh reading).
    let at = idx.entries.length;
    while (at > 0 && idx.entries[at - 1]!.capturedAt > capturedAt) at -= 1;
    const prev = at > 0 ? idx.entries[at - 1] : undefined;
    // A real device re-encodes the same screen on every reading: its neighbour of the same choice counts as the same picture.
    const thumb = this.thumbFor(hash, () => f.bytes, f.mime);
    const prevSame = TileHistory.sameShows(idx, at, f.shows, -1);
    const reencoded = !!prev && prev === prevSame && prev.hash !== hash && !!thumb && (() => { const t = this.thumbOfEntry(dir, prev); return !!t && sameScreen(t, thumb); })();
    if (prev && (reencoded || prev.hash === hash) && (prev.shows ?? "") === (f.shows ?? "")) {
      const about = mergeAbout(prev.about, f.about);
      const told = about?.app !== prev.about?.app || about?.device !== prev.about?.device;
      if (seenAt <= prev.lastSeenAt && (prev.label || !f.label) && !told) return false;
      if (told) prev.about = about;
      prev.lastSeenAt = Math.max(prev.lastSeenAt, seenAt);
      if (!prev.label && f.label) prev.label = f.label;
    } else {
      const id = `${capturedAt}-${hash.slice(0, 12)}`;
      if (idx.entries.some((e) => e.id === id)) return false;
      this.writeFrame(dir, `${hash}.${extOf(f.mime)}`, f.bytes);
      // The neighbour AFTER it shows the same picture (a read filed before the plugin's older frames
      // arrived): the screen was this one from here on, so the later entry folds into the new one.
      const next = idx.entries[at];
      const same = !!next && next.hash === hash && (next.shows ?? "") === (f.shows ?? "");
      const label = f.label || (same ? next!.label : undefined);
      const about = mergeAbout(f.about, same ? next!.about : undefined);
      const change = prevSame && thumb ? this.changeTo(dir, prevSame, thumb) : undefined;
      idx.entries.splice(at, same ? 1 : 0, {
        id, hash, mime: f.mime, bytes: f.bytes.length, capturedAt, lastSeenAt: same ? Math.max(seenAt, next!.lastSeenAt) : seenAt,
        ...(label ? { label } : {}), ...(f.shows ? { shows: f.shows } : {}), ...(about ? { about } : {}), ...(change !== undefined ? { change } : {}),
      });
      // A picture filed between two others: the next one of its choice now changed from this one.
      const after = TileHistory.sameShows(idx, at, f.shows, 1);
      if (after && !same) {
        const c = thumb ? this.changeFrom(dir, after, thumb) : undefined;
        if (c === undefined) delete after.change; else after.change = c;
      }
      this.noteNovel(pluginId, dir, idx, at, thumb);
    }
    return true;
  }

  private static novelKey(pluginId: string, shows: string | undefined): string { return `${pluginId}\n${shows ?? ""}`; }

  /**
   * The new entry at `at`'s `novel`, once `backfill` has built the tile's tables: the newest picture of its
   * choice steps that choice's table when the table is caught up to the choice's picture before; an older one
   * filed between (a plugin's own frame) is measured against today's memory without changing it. Before the
   * tables are built it is left to `backfill`.
   */
  private noteNovel(pluginId: string, dir: string, idx: TileIndex, at: number, thumb: Thumb | null): void {
    if (!this.novelReady.has(pluginId)) return;
    const e = idx.entries[at]!;
    const key = TileHistory.novelKey(pluginId, e.shows);
    let table = this.novelty.get(key);
    if (!table) { table = new NoveltyTable(); this.novelty.set(key, table); }
    const before = TileHistory.sameShows(idx, at, e.shows, -1);
    const newest = !TileHistory.sameShows(idx, at, e.shows, 1);
    let v: number | undefined;
    if (newest && (before ? table.lastId === before.id : table.lastId === null)) v = table.step(e.id, thumb, e.capturedAt);
    else if (thumb && before) v = table.between(this.thumbOfEntry(dir, before), thumb, e.capturedAt);
    if (v !== undefined) e.novel = roundChange(v);
  }

  /** A picture's brightness grid: from the cache, else measured from `bytes()` (null = cannot be measured). */
  private thumbFor(hash: string, bytes: () => Uint8Array | null, mime: Mime): Thumb | null {
    const hit = this.thumbs.get(hash);
    if (hit !== undefined) { this.thumbs.delete(hash); this.thumbs.set(hash, hit); return hit; }
    const b = bytes();
    const t = b ? thumbOf(mime, b) : null;
    this.thumbs.set(hash, t);
    while (this.thumbs.size > THUMB_CACHE_MAX) this.thumbs.delete(this.thumbs.keys().next().value!);
    return t;
  }

  /** An entry's grid, its file read from disk when not cached. */
  private thumbOfEntry(dir: string, e: StoredTileEntry): Thumb | null {
    return this.thumbFor(e.hash, () => { try { return readFileSync(join(dir, `${e.hash}.${extOf(e.mime)}`)); } catch { return null; } }, e.mime);
  }

  /** How much changed from `before` to a picture whose grid is `t`; undefined = not measured. */
  private changeTo(dir: string, before: StoredTileEntry, t: Thumb): number | undefined {
    const b = this.thumbOfEntry(dir, before);
    return b ? roundChange(changeBetween(b, t)) : undefined;
  }

  /** How much changed from a picture whose grid is `t` to `later`; undefined = not measured. */
  private changeFrom(dir: string, later: StoredTileEntry, t: Thumb): number | undefined {
    const l = this.thumbOfEntry(dir, later);
    return l ? roundChange(changeBetween(t, l)) : undefined;
  }

  /**
   * Measure what kept entries lack, oldest first, yielding to the event loop between pictures; one save at
   * the end. `change` for entries that have none (filed before R-plugins-070, or whose neighbour was not
   * measurable then). Then the tile's `NoveltyTable`, when it is not caught up (a restart): it is rebuilt
   * from the pictures of the three hours (`NOVEL_WARM_MS`) before the oldest entry lacking `novel` (or before the newest, when none
   * lacks it) through to the newest — entries that came in meanwhile included — and each entry lacking
   * `novel` on the way gets it. One pass per tile at a time; a tile removed meanwhile stops it. An entry
   * that still cannot be measured stays without (tried again on the next pass — at most once per `list`).
   */
  private async backfill(pluginId: string, dir: string): Promise<void> {
    if (this.filling.has(pluginId)) return;
    this.filling.add(pluginId);
    let changed = false;
    const yieldNow = (): Promise<void> => new Promise<void>((r) => setImmediate(r));
    try {
      for (let i = 1; ; i++) {
        const idx = this.cache.get(pluginId);
        if (!idx || i >= idx.entries.length) break;
        const e = idx.entries[i]!;
        if (e.change !== undefined) continue;
        const before = TileHistory.sameShows(idx, i, e.shows, -1);
        if (!before) continue;
        const t = this.thumbOfEntry(dir, e);
        const c = t ? this.changeTo(dir, before, t) : undefined;
        if (c !== undefined) { e.change = c; changed = true; }
        await yieldNow();
      }
      const idx0 = this.cache.get(pluginId);
      if (idx0 && idx0.entries.length && !this.novelReady.has(pluginId)) {
        const lacking = idx0.entries.find((e, i) => e.novel === undefined && !!TileHistory.sameShows(idx0, i, e.shows, -1)) ?? idx0.entries[idx0.entries.length - 1]!;
        const from = lacking.capturedAt - NOVEL_WARM_MS;
        const tables = new Map<string, NoveltyTable>();
        let last = -Infinity;
        for (;;) {
          const idx = this.cache.get(pluginId);
          if (!idx) return;
          // The next entry after the last one stepped over (entries filed meanwhile included).
          const e = idx.entries.find((x) => x.capturedAt > last && x.capturedAt >= from);
          if (!e) {
            for (const [k, t] of tables) this.novelty.set(k, t);
            this.novelReady.add(pluginId);
            break;
          }
          last = e.capturedAt;
          const key = TileHistory.novelKey(pluginId, e.shows);
          let table = tables.get(key);
          if (!table) { table = new NoveltyTable(); tables.set(key, table); }
          const v = table.step(e.id, this.thumbOfEntry(dir, e), e.capturedAt);
          if (e.novel === undefined && v !== undefined) { e.novel = roundChange(v); changed = true; }
          await yieldNow();
        }
      }
      const idx = this.cache.get(pluginId);
      if (changed && idx) this.save(dir, idx);
    } catch (e) {
      console.warn(`${tag} ${pluginId}: ${(e as Error)?.message ?? e}`);
    } finally {
      this.filling.delete(pluginId);
    }
  }

  private dropNovelty(pluginId: string): void {
    this.novelReady.delete(pluginId);
    for (const k of [...this.novelty.keys()]) if (k.startsWith(`${pluginId}\n`)) this.novelty.delete(k);
  }

  /** The `since` for the plugin's next `history()` call. */
  pluginSince(pluginId: string): number {
    const dir = this.dirOf(pluginId);
    return dir ? this.load(pluginId, dir).pluginSince : 0;
  }

  /**
   * Apply the limits: age (by `lastSeenAt`), then count, then distinct bytes — oldest by `capturedAt`
   * out first — and delete every picture file no entry names. Mutates `idx`; the caller saves.
   */
  private gc(dir: string, idx: TileIndex): boolean {
    const before = idx.entries.length;
    const cutoff = this.now() - this.limits.maxAgeMs;
    idx.entries = idx.entries.filter((e) => e.lastSeenAt >= cutoff);
    if (idx.entries.length > this.limits.maxEntries) idx.entries = idx.entries.slice(idx.entries.length - this.limits.maxEntries);
    const distinct = (): number => { const m = new Map<string, number>(); for (const e of idx.entries) m.set(e.hash, e.bytes); let n = 0; for (const b of m.values()) n += b; return n; };
    while (idx.entries.length > 0 && distinct() > this.limits.maxBytes) idx.entries.shift();
    this.dropUnreferenced(dir, idx);
    return idx.entries.length !== before;
  }

  /** Delete picture files and tmp leftovers no entry names. A `.corrupt-*` index copy is left for a person. */
  private dropUnreferenced(dir: string, idx: TileIndex): void {
    const keep = new Set(idx.entries.map((e) => `${e.hash}.${extOf(e.mime)}`));
    let names: string[];
    try { names = readdirSync(dir); } catch { return; }
    for (const n of names) {
      if ((FILE_RE.test(n) && !keep.has(n)) || isAtomicTmpLeftover(n)) {
        try { unlinkSync(join(dir, n)); } catch { /* gone already */ }
      }
    }
  }

  /** The tile's entries, newest first, without hashes. Applies the age limit first. */
  list(pluginId: string): PluginTileHistoryEntry[] {
    const dir = this.dirOf(pluginId);
    if (!dir || !existsSync(dir)) return [];
    const idx = this.load(pluginId, dir);
    if (this.gc(dir, idx)) { try { this.save(dir, idx); } catch (e) { console.warn(`${tag} ${pluginId}: ${(e as Error)?.message ?? e}`); } }
    if ((idx.entries.length && !this.novelReady.has(pluginId)) || idx.entries.some((e, i) => e.change === undefined && !!TileHistory.sameShows(idx, i, e.shows, -1))) void this.backfill(pluginId, dir);
    return idx.entries.map(wireEntry).reverse();
  }

  /** One entry's picture: looked up by id in the index, bytes re-checked by signature. null = no such entry. */
  frame(pluginId: string, entryId: string): { mime: Mime; bytes: Buffer } | null {
    const dir = this.dirOf(pluginId);
    if (!dir || !PLUGIN_TILE_HISTORY_ENTRY_RE.test(entryId) || !existsSync(dir)) return null;
    const e = this.load(pluginId, dir).entries.find((x) => x.id === entryId);
    if (!e) return null;
    try {
      const bytes = readFileSync(join(dir, `${e.hash}.${extOf(e.mime)}`));
      const mime = frameMime(bytes);
      return mime ? { mime, bytes } : null;
    } catch { return null; }
  }

  /** Delete one tile's whole history (its tile was switched off on its last repo); the plugin's `history()` is then asked only from now on. */
  remove(pluginId: string): void {
    const dir = this.dirOf(pluginId);
    this.cache.delete(pluginId);
    this.dropNovelty(pluginId);
    if (!dir) return;
    this.floors.set(pluginId, this.now());
    try {
      mkdirSync(this.root, { recursive: true });
      writeJsonAtomic(join(this.root, FLOORS_FILE), Object.fromEntries(this.floors), { mode: 0o600 });
    } catch (e) { console.warn(`${tag} ${pluginId}: ${(e as Error)?.message ?? e}`); }
    try { rmSync(dir, { recursive: true, force: true }); } catch (e) { console.warn(`${tag} ${pluginId}: ${(e as Error)?.message ?? e}`); }
  }

  /**
   * The boot sweep, once after the plugins load: a dir whose name is not a plugin id in `keep` goes
   * whole; in each kept dir, entries whose file is missing go, then the limits, orphan files and tmp
   * leftovers. A corrupt index was already moved aside by `readJsonGuarded` (the tile starts empty).
   */
  sweep(keep: ReadonlySet<string>): void {
    let names: string[];
    try { names = readdirSync(this.root); } catch { return; }
    for (const n of names) {
      // The delete floors, and a corrupt copy `readJsonGuarded` moved aside.
      if (n.startsWith(FLOORS_FILE)) continue;
      if (!PLUGIN_ID_RE.test(n) || !keep.has(n)) {
        this.cache.delete(n);
        this.dropNovelty(n);
        try { rmSync(join(this.root, n), { recursive: true, force: true }); } catch (e) { console.warn(`${tag} ${n}: ${(e as Error)?.message ?? e}`); }
        continue;
      }
      const dir = join(this.root, n);
      try {
        const idx = this.load(n, dir);
        const before = idx.entries.length;
        idx.entries = idx.entries.filter((e) => existsSync(join(dir, `${e.hash}.${extOf(e.mime)}`)));
        const changed = this.gc(dir, idx) || idx.entries.length !== before;
        if (changed || !existsSync(join(dir, "index.json"))) this.save(dir, idx);
      } catch (e) { console.warn(`${tag} ${n}: ${(e as Error)?.message ?? e}`); }
    }
  }
}
