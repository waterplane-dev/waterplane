/**
 * The readings a plugin contributes to the machine and account readouts — `api.thermalReader`
 * (since 1.3), `api.usageProbe` (since 1.7), `api.screenCapture` (since 2.12) — and the picture tile
 * on the phone's main view (`api.tile`, since 2.13). Part of the plugin contract: re-exported from
 * `plugin.ts` and documented with it (`docs/plugins-api.md`).
 */
import type { FanRow } from "./wire/sysstat.js";
import type { UsageReading, UsageSourceId } from "./wire/telemetry.js";

/** How long the core waits for a contributed thermal reader before it counts as no reading. */
export const PLUGIN_THERMAL_TIMEOUT_MS = 8_000;

/**
 * What a contributed thermal reader answers (since 1.3). A READING carries what it read and
 * which tool read it (`source`, shown beside the figures — the numbers are that tool's); a
 * NOTE says why there is none and, optionally, shell commands that would fill it in (drawn as
 * copy blocks); null is "nothing to say".
 */
export type PluginThermalReading =
  | { cpuTempC?: number; gpuTempC?: number; fans: FanRow[]; source: string }
  | { note: string; fix?: string[] }
  | null;

/** A thermal reader (`api.thermalReader`). */
export interface PluginThermalReader {
  read(): Promise<PluginThermalReading>;
}

/** How long the core waits for a contributed screen capture before it counts as none. */
export const PLUGIN_SCREEN_CAPTURE_TIMEOUT_MS = 12_000;

/** What a contributed screen capture answers (since 2.12): the whole main display as one JPEG at
 *  its real pixel size, or the sentence saying why there is none. */
export type PluginScreenStill = { jpeg: Uint8Array } | { note: string };

/** A screen capture (`api.screenCapture`, since 2.12). */
export interface PluginScreenCapture {
  still(): Promise<PluginScreenStill>;
}

/** A usage probe (`api.usageProbe`, since 1.7): one account's quota as a `UsageReading`. */
export interface PluginUsageProbe {
  /** The reading's id: short, lowercase, `[a-z0-9:_-]` (`USAGE_SOURCE_RE`). Never `claude`. */
  source: UsageSourceId;
  /** As drawn on the chip: `"Copilot"`. */
  label: string;
  /** The backend id this account belongs to, when there is one (a session header shows its own). */
  backend?: string;
  /** Poll period while polling is on; default 15 min, never less than 60 s. */
  everyMs?: number;
  /** A reading, or null when there is nothing to say (the source is then absent). */
  probe(): Promise<UsageReading | null>;
}

/** How long a usage probe may take before it counts as a failure (its last reading is kept). */
export const PLUGIN_USAGE_PROBE_TIMEOUT_MS = 20_000;

// ── the main-view tile (`api.tile`, since 2.13) ─────────────────────────────

/** How long the core waits for a tile's `read()` before the phone is told it did not answer. */
export const PLUGIN_TILE_TIMEOUT_MS = 10_000;

/** The largest frame the core passes on, in bytes before encoding. A bigger one is dropped and the
 *  phone is told so in words — downscale or re-encode before handing it over. */
export const PLUGIN_TILE_FRAME_MAX = 2_000_000;

/** At most this many status lines are drawn; each is cut to `PLUGIN_TILE_LINE_MAX` characters. */
export const PLUGIN_TILE_LINES_MAX = 6;
export const PLUGIN_TILE_LINE_MAX = 160;

/** The tile's title is cut to this many characters. */
export const PLUGIN_TILE_TITLE_MAX = 40;

/** One status line under a tile's picture ("Running: watch-tests · 3 min", "2 queued"). */
export interface PluginTileLine {
  text: string;
  /** Absent = plain text. */
  tone?: "ok" | "warn" | "bad" | "dim";
}

/** The picture a tile shows: PNG or JPEG bytes (checked by their signature, not by `mime`). */
export interface PluginTileFrame {
  mime: "image/png" | "image/jpeg";
  bytes: Uint8Array;
  /** When the picture was taken (ms since the epoch). Absent = when `read()` answered. */
  capturedAt?: number;
}

/**
 * What a tile's `read()` answers: its status lines, the latest picture or null when there is none,
 * and an optional note saying why there is no picture ("No emulator is running"). The core keeps
 * NOTHING of it after answering the phone — no history, no file, no outbox.
 */
export interface PluginTileReading {
  lines: PluginTileLine[];
  frame?: PluginTileFrame | null;
  note?: string;
}

/**
 * A picture tile on the phone's main view (`api.tile`, since 2.13). The core draws it — the plugin
 * ships no UI: the title, the picture (a tap enlarges it), the lines, a refresh button and the
 * phone's own "auto-update every 2 s" switch (off by default, per phone). `read()` runs ONLY when a
 * phone asks: a person's refresh tap, the tile's first showing in an app run, or that switch while on
 * and the tile is on screen. Never on a timer of the core's own.
 */
export interface PluginTileDef {
  /** The tile's name ("Garmin simulator"). Cut to `PLUGIN_TILE_TITLE_MAX`. */
  title: string;
  /** Ids of this plugin's manifest `actions` with `scope: "global"`, drawn as buttons beside the
   *  enlarged picture — a person's tap, the same `plugin.action` as in Settings. An id that is not
   *  such an action makes `api.tile` throw. Absent = none. */
  actions?: string[];
  /** One reading. A throw, or no answer within `PLUGIN_TILE_TIMEOUT_MS`, reaches the phone as a sentence. */
  read(): Promise<PluginTileReading>;
}

/** What `PluginView.tile` says about a running plugin's tile. */
export interface PluginTileView {
  title: string;
  /** The global action ids to draw beside the enlarged picture (already checked against the manifest). */
  actions: string[];
  /**
   * The repos whose card shows this tile: main-checkout worktree paths, as the host lists them
   * (`RepoTarget.worktreePath`). Set only by a person's switch on that repo's set-up page
   * (`POST /api/plugin-tile/:id/repo`), kept by the host, never by the plugin. Empty = shown nowhere.
   * Optional on the wire: a host from before this field sends none, and the phone updates first
   * (OTA) — absent reads as empty. A required field here crashed the phone at start (2026-11-30).
   */
  repos?: string[];
}

/** `POST /api/plugin-tile/:id/repo`'s body: show (`on`) or hide this plugin's tile on one repo's card. */
export interface PluginTileRepoSet { repo: string; on: boolean }

/**
 * What `POST /api/plugin-tile/:id` answers the phone. `frame.data` is the picture as base64;
 * `bytes` its decoded size (the phone may say what a refresh costs). `ok:false` is a sentence —
 * no such plugin, switched off, no tile, a throw or a timeout.
 */
export type PluginTileAnswer =
  | {
    ok: true;
    /** When the host answered (ms since the epoch). */
    at: number;
    lines: PluginTileLine[];
    frame: { mime: "image/png" | "image/jpeg"; data: string; bytes: number; capturedAt: number } | null;
    note?: string;
  }
  | { ok: false; error: string };
