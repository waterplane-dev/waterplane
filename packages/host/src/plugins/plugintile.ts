/**
 * The pure half of `api.tile` (plugin API 2.13): what a plugin's `read()` answered, cleaned into
 * what the phone is sent. Since 2.18 the cleaned picture (never one refused here) is also kept in the
 * tile's history on disk (`tilehistory.ts`), and `cleanTileHistoryFrames` cleans what a tile's
 * `history()` hands over the same way; lines, notes and users are kept nowhere. The picture is trusted only by its
 * SIGNATURE (PNG or JPEG), never by the mime the plugin claimed. Since 2.14 a reading may offer
 * `choices` (which one the tile shows); a bad one is DROPPED, never thrown, and they reach the phone
 * only with 2 or more left and a tile that can `choose`. Since 2.15 a reading may name `users` (pids):
 * `cleanTileUsers` keeps the pids, `tileUsedBy` maps them to the live sessions they run under — the
 * phone gets those sessions (`usedBy`), never a pid, and the plugin gets nothing back.
 */
import {
  PLUGIN_TILE_ABOUT_MAX, PLUGIN_TILE_CHOICE_ID_MAX, PLUGIN_TILE_CHOICE_LABEL_MAX, PLUGIN_TILE_CHOICES_MAX,
  PLUGIN_TILE_FRAME_MAX, PLUGIN_TILE_HISTORY_BATCH_MAX, PLUGIN_TILE_HISTORY_LABEL_MAX, PLUGIN_TILE_LINES_MAX, PLUGIN_TILE_LINE_MAX, PLUGIN_TILE_USERS_MAX, trimDefaultBranch,
  type PluginTileAbout, type PluginTileAnswer, type PluginTileChoice, type PluginTileLine, type PluginTileUsedBy, type SessionInfo,
} from "@waterplane/shared";
import { walkToPane, type SessionOfPane } from "./plugintoolkit/sessionof.js";

const NOTE_MAX = 300;
const FUTURE_SLACK_MS = 5000;
const TONES = new Set(["ok", "warn", "bad", "dim"]);
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function cut(s: string, n: number): string { return s.length > n ? s.slice(0, n) : s; }

/** The mime a byte string's signature proves, or null. */
export function frameMime(b: Uint8Array): "image/png" | "image/jpeg" | null {
  if (b.length >= 8 && PNG_SIG.every((x, i) => b[i] === x)) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}

/** No control characters in an id or label (`\u0000`–`\u001f`, `\u007f`). */
const CONTROL = /[\u0000-\u001f\u007f]/;

/**
 * A reading's `choices`/`chosen`, cleaned (2.14). An entry without a non-empty string id (at most
 * `PLUGIN_TILE_CHOICE_ID_MAX`, no control character) or with a repeated id is dropped; a label is
 * trimmed and cut to `PLUGIN_TILE_CHOICE_LABEL_MAX`, the id standing in for a missing one. At most
 * `PLUGIN_TILE_CHOICES_MAX`. Fewer than 2 left ⇒ nothing (one is not a choice). `chosen` survives
 * only as one of the ids kept.
 */
export function cleanTileChoices(rawChoices: unknown, rawChosen: unknown): { choices: PluginTileChoice[]; chosen?: string } | null {
  if (!Array.isArray(rawChoices)) return null;
  const out: PluginTileChoice[] = [];
  const seen = new Set<string>();
  for (const c of rawChoices) {
    if (out.length >= PLUGIN_TILE_CHOICES_MAX) break;
    if (!c || typeof c !== "object") continue;
    const id = (c as { id?: unknown }).id;
    if (typeof id !== "string" || !id || id.length > PLUGIN_TILE_CHOICE_ID_MAX || CONTROL.test(id) || seen.has(id)) continue;
    const rawLabel = (c as { label?: unknown }).label;
    const label = cut((typeof rawLabel === "string" && !CONTROL.test(rawLabel) && rawLabel.trim() ? rawLabel : id).trim(), PLUGIN_TILE_CHOICE_LABEL_MAX);
    if (!label) continue;
    seen.add(id);
    out.push({ id, label });
  }
  if (out.length < 2) return null;
  return typeof rawChosen === "string" && seen.has(rawChosen) ? { choices: out, chosen: rawChosen } : { choices: out };
}

/** A picture's `about` (2.21), cleaned: each fact trimmed, without control characters, cut; undefined when neither is left. */
export function cleanTileAbout(raw: unknown): PluginTileAbout | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const fact = (v: unknown): string => (typeof v === "string" && !CONTROL.test(v) ? cut(v.trim(), PLUGIN_TILE_ABOUT_MAX) : "");
  const app = fact((raw as { app?: unknown }).app), device = fact((raw as { device?: unknown }).device);
  return app || device ? { ...(app ? { app } : {}), ...(device ? { device } : {}) } : undefined;
}

/** `canChoose`: the tile has a `choose()` — without one, choices are never offered (nothing could act on a tap). */
export function cleanTileReading(raw: unknown, now: number, name: string, canChoose = false): PluginTileAnswer {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: `${name}: its tile answered something that is not a reading` };
  }
  const r = raw as { lines?: unknown; frame?: unknown; note?: unknown; choices?: unknown; chosen?: unknown };
  const lines: PluginTileLine[] = [];
  if (Array.isArray(r.lines)) {
    for (const l of r.lines) {
      if (lines.length >= PLUGIN_TILE_LINES_MAX) break;
      if (!l || typeof l !== "object" || typeof (l as { text?: unknown }).text !== "string") continue;
      const text = cut((l as { text: string }).text.trim(), PLUGIN_TILE_LINE_MAX);
      if (!text) continue;
      const tone = (l as { tone?: unknown }).tone;
      lines.push(typeof tone === "string" && TONES.has(tone) ? { text, tone: tone as PluginTileLine["tone"] } : { text });
    }
  }
  let note = typeof r.note === "string" && r.note.trim() ? cut(r.note.trim(), NOTE_MAX) : undefined;
  let frame: Extract<PluginTileAnswer, { ok: true }>["frame"] = null;
  const f = r.frame;
  if (f && typeof f === "object") {
    const bytes = (f as { bytes?: unknown }).bytes;
    if (bytes instanceof Uint8Array) {
      const mime = frameMime(bytes);
      if (!mime) {
        note = note ?? "The picture was not a PNG or JPEG, so it was not shown.";
      } else if (bytes.length > PLUGIN_TILE_FRAME_MAX) {
        const mb = (n: number) => (n / 1_000_000).toFixed(1);
        note = `The picture was too large to show (${mb(bytes.length)} MB, the limit is ${mb(PLUGIN_TILE_FRAME_MAX)} MB).`;
      } else {
        const at = (f as { capturedAt?: unknown }).capturedAt;
        const capturedAt = typeof at === "number" && Number.isFinite(at) && at <= now + FUTURE_SLACK_MS ? at : now;
        frame = { mime, data: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64"), bytes: bytes.length, capturedAt };
      }
    }
  }
  const picks = canChoose ? cleanTileChoices(r.choices, r.chosen) : null;
  const about = frame ? cleanTileAbout((raw as { about?: unknown }).about) : undefined;
  return { ok: true, at: now, lines, frame, ...(note ? { note } : {}), ...(picks ?? {}), ...(about ? { about } : {}) };
}

/**
 * A reading's `users` (2.15), cleaned to pids: a safe integer above 1, each once, at most
 * `PLUGIN_TILE_USERS_MAX`. Anything else is dropped, never thrown. Not a reading of its own: these
 * pids are only ever walked (`tileUsedBy`), never sent anywhere.
 */
export function cleanTileUsers(raw: unknown): number[] {
  const users = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as { users?: unknown }).users : undefined;
  if (!Array.isArray(users)) return [];
  const out: number[] = [];
  for (const u of users) {
    if (out.length >= PLUGIN_TILE_USERS_MAX) break;
    const pid = u && typeof u === "object" ? (u as { pid?: unknown }).pid : undefined;
    if (typeof pid !== "number" || !Number.isSafeInteger(pid) || pid <= 1 || out.includes(pid)) continue;
    out.push(pid);
  }
  return out;
}

/** The name a session's tab wears, as far as the desktop knows it: its derived tab title, else its own title (an ordinary branch off). */
export function tileSessionTitle(s: Pick<SessionInfo, "title" | "tabTitle">): string {
  return (s.tabTitle ?? "").trim() || trimDefaultBranch(s.title) || "a session";
}

/**
 * Which live sessions the pids run under (2.15) — `PluginTileAnswer.usedBy`. A pid that IS one of our
 * panes' own process (the CLI or shell the pane runs) is that pane's session; any other pid walks up
 * its parents (`walkToPane`, the walk `api.sessionOf` uses, at most `SESSIONOF_MAX_HOPS`) to one of our
 * panes. Only panes of a session in `live` count. A pid under no session is dropped; each session is
 * named once, in the order its first pid was given. `panes` null (tmux could not be listed) ⇒ none —
 * never a guess.
 */
export function tileUsedBy(
  pids: readonly number[],
  live: readonly Pick<SessionInfo, "id" | "title" | "tabTitle">[],
  panes: readonly SessionOfPane[] | null,
  ppid: (pid: number) => number | null,
): PluginTileUsedBy[] {
  if (!panes || pids.length === 0) return [];
  const byId = new Map(live.map((s) => [s.id, s]));
  const ours = panes.filter((p) => byId.has(p.sessionId));
  const byPid = new Map(ours.map((p) => [p.panePid, p]));
  const out: PluginTileUsedBy[] = [];
  const seen = new Set<string>();
  for (const pid of pids) {
    const pane = byPid.get(pid) ?? walkToPane(pid, ours, ppid);
    const s = pane ? byId.get(pane.sessionId) : undefined;
    if (!s || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push({ sessionId: s.id, title: tileSessionTitle(s) });
  }
  return out;
}

/** A history frame cleaned for the store (2.18): the bytes the signature vouched for and the mime it proves. */
export interface CleanHistoryFrame { mime: "image/png" | "image/jpeg"; bytes: Buffer; capturedAt: number; label?: string; about?: PluginTileAbout }

/**
 * What a tile's `history(since)` answered (2.18), cleaned: an array, each frame PNG/JPEG by signature,
 * at most `PLUGIN_TILE_FRAME_MAX` bytes, `capturedAt` a finite number strictly after `since` and not in
 * the future (the same slack as a reading), `label` trimmed, without control characters, cut to
 * `PLUGIN_TILE_HISTORY_LABEL_MAX` (absent when empty or unusable). Sorted oldest first; at most
 * `PLUGIN_TILE_HISTORY_BATCH_MAX` — the OLDEST, so the next call (asked after the newest kept) picks up
 * the rest. Anything else is dropped, never thrown.
 */
export function cleanTileHistoryFrames(raw: unknown, since: number, now: number): CleanHistoryFrame[] {
  if (!Array.isArray(raw)) return [];
  const out: CleanHistoryFrame[] = [];
  for (const f of raw) {
    if (!f || typeof f !== "object") continue;
    const bytes = (f as { bytes?: unknown }).bytes;
    if (!(bytes instanceof Uint8Array) || bytes.length > PLUGIN_TILE_FRAME_MAX) continue;
    const mime = frameMime(bytes);
    if (!mime) continue;
    const at = (f as { capturedAt?: unknown }).capturedAt;
    if (typeof at !== "number" || !Number.isFinite(at) || at <= since || at > now + FUTURE_SLACK_MS) continue;
    const rawLabel = (f as { label?: unknown }).label;
    const label = typeof rawLabel === "string" && !CONTROL.test(rawLabel) ? cut(rawLabel.trim(), PLUGIN_TILE_HISTORY_LABEL_MAX) : "";
    const about = cleanTileAbout((f as { about?: unknown }).about);
    // A copy: the plugin may reuse its buffer after answering.
    out.push({ mime, bytes: Buffer.from(bytes), capturedAt: Math.floor(at), ...(label ? { label } : {}), ...(about ? { about } : {}) });
  }
  out.sort((a, b) => a.capturedAt - b.capturedAt);
  return out.slice(0, PLUGIN_TILE_HISTORY_BATCH_MAX);
}

/** Which choice a reading says it shows (2.18 `shows`): the chosen choice's cleaned label, else absent. Independent of `choose`. */
export function tileShows(raw: unknown): string | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as { choices?: unknown; chosen?: unknown };
  const picks = cleanTileChoices(r.choices, r.chosen);
  return picks?.chosen ? picks.choices.find((c) => c.id === picks.chosen)?.label : undefined;
}
