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
 * Not a slot: one instance, owned by the `PluginRegistry`. Every disk failure is logged and skipped —
 * a history that could not be written never fails a reading.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import {
  BRAND, PLUGIN_ID_RE, PLUGIN_TILE_HISTORY_ENTRY_RE, PLUGIN_TILE_HISTORY_MAX_AGE_MS, PLUGIN_TILE_HISTORY_MAX_BYTES,
  PLUGIN_TILE_HISTORY_MAX_ENTRIES, type PluginTileHistoryEntry,
} from "@waterplane/shared";
import { isAtomicTmpLeftover, readJsonGuarded, writeBytesAtomic, writeJsonAtomic } from "../jsonstore.js";
import { frameMime } from "./plugintile.js";

type Mime = "image/png" | "image/jpeg";

/** One entry as stored: the wire entry plus the file's hash. */
export interface StoredTileEntry extends PluginTileHistoryEntry { hash: string }

interface TileIndex {
  v: 1;
  /** Ascending by `capturedAt`. */
  entries: StoredTileEntry[];
  /** The newest `capturedAt` taken from the plugin's `history()`: the next call's `since`. */
  pluginSince: number;
}

/** A picture to file. `seenAt`: when it was seen (a reading: now; a plugin frame: its `capturedAt`). */
export interface TileFrameIn { mime: Mime; bytes: Uint8Array; capturedAt: number; seenAt: number; label?: string; shows?: string }

export interface TileHistoryLimits { maxEntries: number; maxBytes: number; maxAgeMs: number }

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
  return typeof e.id === "string" && PLUGIN_TILE_HISTORY_ENTRY_RE.test(e.id)
    && typeof e.hash === "string" && HASH_RE.test(e.hash) && e.id.endsWith(`-${e.hash.slice(0, 12)}`)
    && (e.mime === "image/png" || e.mime === "image/jpeg")
    && Number.isSafeInteger(e.bytes) && (e.bytes as number) > 0
    && Number.isSafeInteger(e.capturedAt) && Number.isSafeInteger(e.lastSeenAt)
    && (e.label === undefined || typeof e.label === "string") && (e.shows === undefined || typeof e.shows === "string");
}

/** The entry without its hash: what the phone is told. */
function wireEntry(e: StoredTileEntry): PluginTileHistoryEntry {
  return {
    id: e.id, mime: e.mime, bytes: e.bytes, capturedAt: e.capturedAt, lastSeenAt: e.lastSeenAt,
    ...(e.label ? { label: e.label } : {}), ...(e.shows ? { shows: e.shows } : {}),
  };
}

export class TileHistory {
  private readonly cache = new Map<string, TileIndex>();
  /**
   * A tombstone per tile deleted with `remove()`: the plugin's `history()` is asked only for frames after
   * it, so a plugin that keeps its own ring (ciqkit's broker) cannot hand the deleted pictures back.
   */
  private readonly floors = new Map<string, number>();
  private readonly limits: TileHistoryLimits;

  constructor(readonly root: string, private readonly now: () => number = Date.now, limits: Partial<TileHistoryLimits> = {}) {
    this.limits = {
      maxEntries: limits.maxEntries ?? PLUGIN_TILE_HISTORY_MAX_ENTRIES,
      maxBytes: limits.maxBytes ?? PLUGIN_TILE_HISTORY_MAX_BYTES,
      maxAgeMs: limits.maxAgeMs ?? PLUGIN_TILE_HISTORY_MAX_AGE_MS,
    };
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
    const idx: TileIndex = { v: 1, entries, pluginSince: Math.max(Number.isSafeInteger(doc.pluginSince) ? doc.pluginSince! : 0, this.floors.get(pluginId) ?? 0) };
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
      if (!this.apply(dir, idx, f)) return false;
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
        try { if (this.apply(dir, idx, f)) changed += 1; } catch (e) { console.warn(`${tag} ${pluginId}: ${(e as Error)?.message ?? e}`); }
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

  /** Put one picture into `idx` (and its file on disk), without the limits pass or the index write. True = the index changed. */
  private apply(dir: string, idx: TileIndex, f: TileFrameIn): boolean {
    const capturedAt = Math.floor(f.capturedAt);
    if (!Number.isSafeInteger(capturedAt) || capturedAt < MIN_AT || capturedAt > MAX_AT) return false;
    if (frameMime(f.bytes) !== f.mime) return false;
    const hash = createHash("sha256").update(f.bytes).digest("hex");
    const seenAt = Math.max(capturedAt, Math.floor(f.seenAt));
    // The neighbour BEFORE it in time (the newest, for a fresh reading).
    let at = idx.entries.length;
    while (at > 0 && idx.entries[at - 1]!.capturedAt > capturedAt) at -= 1;
    const prev = at > 0 ? idx.entries[at - 1] : undefined;
    if (prev && prev.hash === hash && (prev.shows ?? "") === (f.shows ?? "")) {
      if (seenAt <= prev.lastSeenAt && (prev.label || !f.label)) return false;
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
      idx.entries.splice(at, same ? 1 : 0, {
        id, hash, mime: f.mime, bytes: f.bytes.length, capturedAt, lastSeenAt: same ? Math.max(seenAt, next!.lastSeenAt) : seenAt,
        ...(label ? { label } : {}), ...(f.shows ? { shows: f.shows } : {}),
      });
    }
    return true;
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
    if (!dir) return;
    this.floors.set(pluginId, this.now());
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
      if (!PLUGIN_ID_RE.test(n) || !keep.has(n)) {
        this.cache.delete(n);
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
