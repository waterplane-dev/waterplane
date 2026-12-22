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

/** At most this many choices are offered on a tile (since 2.14); each label is cut to `PLUGIN_TILE_CHOICE_LABEL_MAX`. */
export const PLUGIN_TILE_CHOICES_MAX = 8;
export const PLUGIN_TILE_CHOICE_LABEL_MAX = 40;
/** A choice's id longer than this is dropped (never cut: a cut id would name something else). */
export const PLUGIN_TILE_CHOICE_ID_MAX = 120;
/** How long the core waits for a tile's `choose()`. */
export const PLUGIN_TILE_CHOOSE_TIMEOUT_MS = 10_000;

/** One thing a tile can show ("emulator-5554", labelled "Pixel_7_API_34"), since 2.14. */
export interface PluginTileChoice { id: string; label: string }

/** At most this many of a reading's `users` are looked at (since 2.15); the rest are dropped. */
export const PLUGIN_TILE_USERS_MAX = 16;

/** One process the plugin believes is using what its tile shows (since 2.15): an OS process id. */
export interface PluginTileUser { pid: number }

// ── the tile's history on disk (since 2.18) ─────────────────────────────────

/**
 * Most entries one tile's history keeps; the oldest (by `capturedAt`) goes first. Sized for a plugin
 * that hands over EVERY frame (owner 2026-12-05: ciqkit keeps each job capture, ~4.6 a second while
 * recording): about five minutes of that, or a day of 10 s readings that change.
 */
export const PLUGIN_TILE_HISTORY_MAX_ENTRIES = 1500;
/** Most bytes of DISTINCT picture files one tile's history keeps (a repeat shares its file). */
export const PLUGIN_TILE_HISTORY_MAX_BYTES = 250_000_000;
/** An entry not seen for this long (by `lastSeenAt`) is dropped. */
export const PLUGIN_TILE_HISTORY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Most frames kept from one call of a tile's `history()` (the oldest first; the next call picks up after them). */
export const PLUGIN_TILE_HISTORY_BATCH_MAX = 30;
/** Most `history()` calls in one pull: a full batch asks again from its newest frame, so a backlog drains in one tick. */
export const PLUGIN_TILE_HISTORY_PAGES_MAX = 20;
/** A history frame's `label` is trimmed and cut to this many characters. */
export const PLUGIN_TILE_HISTORY_LABEL_MAX = 80;
/** How often the core reads a tile on its own when `WATERPLANE_TILE_RECORD_MS` is not set. */
export const PLUGIN_TILE_RECORD_DEFAULT_MS = 10_000;
/** The shortest background reading interval the core accepts; a smaller setting is raised to it. */
export const PLUGIN_TILE_RECORD_MIN_MS = 2_000;
/** After a reading with no picture, the core waits this long before reading on its own again. */
export const PLUGIN_TILE_RECORD_IDLE_MS = 30_000;
/** An entry id: `<capturedAt>-<first 12 hex of the picture's sha256>`. Anything else is refused. */
export const PLUGIN_TILE_HISTORY_ENTRY_RE = /^\d{10,16}-[0-9a-f]{12}$/;

/** Each of a picture's `about` facts is trimmed and cut to this many characters. */
export const PLUGIN_TILE_ABOUT_MAX = 120;

/**
 * What a tile's picture is a picture OF (since 2.21): said by the plugin, kept with the picture in the tile's
 * history, and sent along in words when a person hands the picture to an agent. A field the plugin does not
 * know for certain is left out, never guessed.
 */
export interface PluginTileAbout {
  /** The app on screen ("dev.waterplane.app"). Where only the running one can be known, say that ("HangboardWatch running"). */
  app?: string;
  /** The simulated (or real) device: its model, and system when known ("vívoactive 6", "iPhone 18 Pro · iOS 27.0"). */
  device?: string;
}

/**
 * One picture a plugin captured ITSELF (since 2.18), handed to the core by `PluginTileDef.history`:
 * a screen no tile reading sampled (each step of a test job). Cleaned like a tile frame — PNG or
 * JPEG by signature, at most `PLUGIN_TILE_FRAME_MAX` bytes — plus `capturedAt` (ms since the epoch,
 * required, not in the future) and an optional `label` (trimmed, no control characters, cut to
 * `PLUGIN_TILE_HISTORY_LABEL_MAX`; "step 3: settings"). A frame that fails is dropped, never thrown.
 */
export interface PluginTileHistoryFrame {
  mime: "image/png" | "image/jpeg";
  bytes: Uint8Array;
  capturedAt: number;
  label?: string;
  /** Since 2.21: the app and the device on it when it was taken. */
  about?: PluginTileAbout;
}

/**
 * One picture in a tile's history, as `GET /api/plugin-tile/:id/history` lists it (since 2.18).
 * Fetch its bytes at `GET /api/plugin-tile/:id/history/:entryId`. The same picture seen on several
 * readings in a row is ONE entry whose `lastSeenAt` moves; a picture that comes back after another
 * one is a new entry.
 */
export interface PluginTileHistoryEntry {
  /** `<capturedAt>-<12 hex>` (`PLUGIN_TILE_HISTORY_ENTRY_RE`); stable for the entry's life. */
  id: string;
  mime: "image/png" | "image/jpeg";
  /** The picture's size in bytes. */
  bytes: number;
  /** When the picture was taken (ms since the epoch). */
  capturedAt: number;
  /** The last time a reading still showed exactly this picture (ms since the epoch); ≥ `capturedAt`. */
  lastSeenAt: number;
  /** A plugin history frame's own label ("step 3: settings"). Absent on frames from tile readings. */
  label?: string;
  /** Which of the tile's choices the picture shows (the chosen emulator's label). Absent = the reading named none. */
  shows?: string;
  /** The app and the device on it (since 2.21), as the plugin said with the picture. Absent = it said neither. */
  about?: PluginTileAbout;
  /**
   * How much of the screen changed from the entry before it: the share (0..1) of a coarse brightness grid
   * that moved, measured by the core. Absent = not measured (the oldest entry, a picture the core cannot
   * decode, or one not measured yet).
   */
  change?: number;
  /**
   * The share (0..1) of the screen that changed AND shows something that part of the screen has not shown
   * within the last hour, so a ticking clock or a looping animation does not count after its first round.
   * Absent = not measured, as for `change`.
   */
  novel?: number;
}

/**
 * What `GET /api/plugin-tile/:id/history` answers (since 2.18). Kept by the core on disk
 * (`<state dir>/tile-history/<id>/`), at most `PLUGIN_TILE_HISTORY_MAX_ENTRIES` entries,
 * `PLUGIN_TILE_HISTORY_MAX_BYTES` of files and `PLUGIN_TILE_HISTORY_MAX_AGE_MS` old; deleted when the
 * tile is switched off on its last repo. `ok:false` is a sentence (no such plugin).
 */
export type PluginTileHistoryAnswer =
  | {
    ok: true;
    /** Newest first. Empty = nothing recorded (yet, or any more). */
    entries: PluginTileHistoryEntry[];
    /**
     * How often the core reads this tile on its own (`everyMs`, ms; it waits
     * `PLUGIN_TILE_RECORD_IDLE_MS` after a reading with no picture). null = it does not: background
     * recording is off on this desktop (`WATERPLANE_TILE_RECORD_MS=0`), the tile is on no repo, or the
     * plugin is not running or has no tile now — then only what is already here is listed.
     */
    recording: { everyMs: number } | null;
  }
  | { ok: false; error: string };

/**
 * A waterplane session using what a tile shows (since 2.15), as the PHONE is told it: the session's id
 * and the name its tab wears. Never sent to the plugin.
 */
export interface PluginTileUsedBy { sessionId: string; title: string }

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
 * and an optional note saying why there is no picture ("No emulator is running"). Since 2.18 the core
 * KEEPS each picture it accepted in the tile's history on disk (`PluginTileHistoryAnswer`: the cleaned
 * bytes, with the chosen choice's label as `shows` and its `about`) while the tile is on for at least one repo; the
 * lines, the note and the users are kept nowhere. Never the outbox.
 */
export interface PluginTileReading {
  lines: PluginTileLine[];
  frame?: PluginTileFrame | null;
  note?: string;
  /**
   * Since 2.14: the things this tile could show instead (one per running emulator), drawn as a row
   * a person taps to pick one. Offered to the phone only when there are 2 or more and the tile has
   * `choose`. At most `PLUGIN_TILE_CHOICES_MAX`; a choice with no usable id, or a repeated id, is dropped.
   */
  choices?: PluginTileChoice[];
  /** Since 2.14: the id of the choice shown now. One that is not among `choices` is dropped. */
  chosen?: string;
  /**
   * Since 2.15: the processes the plugin believes are using what the tile shows NOW (the test runner on
   * the emulator, the `flutter run` holding it), as OS pids. The core walks each one up its parent
   * processes to a live waterplane session and tells the phone that session's name ("Used by fix the
   * tests"); a pid under no session is dropped, and so is a non-integer or a pid of 1 or less. The pids
   * never reach the phone, and the plugin is never told which sessions they were. At most
   * `PLUGIN_TILE_USERS_MAX` are looked at. Absent or empty = nobody named. A 2.14 host ignores it.
   */
  users?: PluginTileUser[];
  /** Since 2.21: the app and the device the `frame` shows. A 2.20 host ignores it. */
  about?: PluginTileAbout;
}

/**
 * A picture tile on the phone's main view (`api.tile`, since 2.13). The core draws it — the plugin
 * ships no UI: the title, the picture (a tap enlarges it), the lines, a refresh button and the
 * phone's own "auto-update every 2 s" switch (off by default, per phone). `read()` runs when a phone
 * asks (a person's refresh tap, the tile's first showing in an app run, or that switch while on and the
 * tile is on screen) AND, since 2.18, on the core's own timer while the tile is on for at least one
 * repo, whether or not any phone watches (`WATERPLANE_TILE_RECORD_MS`, default
 * `PLUGIN_TILE_RECORD_DEFAULT_MS`; `PLUGIN_TILE_RECORD_IDLE_MS` after a reading with no picture), so
 * its pictures land in the tile's history. Concurrent asks still share one call.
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
  /**
   * Since 2.14: a person tapped one of the last reading's `choices` (`POST /api/plugin-tile/:id/choose`).
   * Called only with an id the plugin itself offered; the phone reads again afterwards. A throw, or no
   * answer within `PLUGIN_TILE_CHOOSE_TIMEOUT_MS`, reaches the phone as a sentence. Only a person's tap
   * calls it — never an agent, a tool or the core on its own. Absent = no choices are drawn.
   */
  choose?(id: string): Promise<void>;
  /**
   * Since 2.18: pictures the plugin captured ITSELF strictly after `since` (ms since the epoch; 0 the
   * first time), oldest first — screens no reading sampled, e.g. each step of a test job. The core
   * asks after each of its own readings and after a phone's, with the newest `capturedAt` it already
   * took from this method, keeps at most `PLUGIN_TILE_HISTORY_BATCH_MAX` per call (the oldest; the
   * next call continues after them) and files them in the tile's history by `capturedAt`, cleaned
   * like a tile frame (`PluginTileHistoryFrame`). A throw, or no answer within
   * `PLUGIN_TILE_TIMEOUT_MS`, is skipped: nothing kept, no status line. Absent = no such pictures.
   * A 2.17 host never calls it.
   */
  history?(since: number): Promise<PluginTileHistoryFrame[]>;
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

/** `POST /api/plugin-tile/:id/choose`'s body (since 2.14): the id of one of the choices the last reading offered. */
export interface PluginTileChoose { choice: string }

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
    /** Since 2.14, cleaned: present only with 2 or more choices and a tile that has `choose`. */
    choices?: PluginTileChoice[];
    /** Since 2.14: present only with `choices`, and always one of their ids. */
    chosen?: string;
    /**
     * Since 2.15: the live sessions the reading's `users` run under, each once, in the order their first
     * pid was given. Absent when none of them runs under a session (or the desktop could not tell).
     */
    usedBy?: PluginTileUsedBy[];
    /** Since 2.21, cleaned: what the `frame` shows. Present only with a frame and at least one fact. */
    about?: PluginTileAbout;
  }
  | { ok: false; error: string };
