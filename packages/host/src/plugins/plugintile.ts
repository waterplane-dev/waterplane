/**
 * The pure half of `api.tile` (plugin API 2.13): what a plugin's `read()` answered, cleaned into
 * what the phone is sent. Nothing is kept: no cache, no file. The picture is trusted only by its
 * SIGNATURE (PNG or JPEG), never by the mime the plugin claimed.
 */
import {
  PLUGIN_TILE_FRAME_MAX, PLUGIN_TILE_LINES_MAX, PLUGIN_TILE_LINE_MAX,
  type PluginTileAnswer, type PluginTileLine,
} from "@waterplane/shared";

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

export function cleanTileReading(raw: unknown, now: number, name: string): PluginTileAnswer {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: `${name}: its tile answered something that is not a reading` };
  }
  const r = raw as { lines?: unknown; frame?: unknown; note?: unknown };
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
  return { ok: true, at: now, lines, frame, ...(note ? { note } : {}) };
}
