/**
 * The auto-compact settings sheet's words, pure. The rules and the alarms are `@waterplane/shared`'s
 * `compactsettings.ts`; this only says what the desktop's document means, for one scope at a time.
 */
import { COMPACT_WINDOW_OPTIONS, formatTokenWindow, parseAutoCompactWindow, type CompactSettingsDoc } from "@waterplane/shared";

/** The chip value meaning "no window key here": the repo inherits, every repo falls back to auto. */
export const NONE = "none";

/** Which chip a scope's stored value lights, or null when it is set to something no chip offers. */
export function chipOf(raw: string | null): string | null {
  if (raw == null) return NONE;
  // Only a number counts in a settings file; a text value lights nothing (its alarm says why).
  if (!/^\d+$/.test(raw)) return null;
  const v = parseAutoCompactWindow(Number(raw));
  if (v.kind !== "size") return null;
  const f = formatTokenWindow(v.tokens);
  return COMPACT_WINDOW_OPTIONS.includes(f) ? f : null;
}

/** What a scope holds that no chip shows, said in a sentence; null when a chip shows it. */
export function strayValue(raw: string | null, perModel: readonly { model: string; raw: string }[]): string | null {
  const parts: string[] = [];
  if (raw != null && chipOf(raw) === null) parts.push(/^\d+$/.test(raw) ? `set to ${formatTokenWindow(Number(raw))}` : `holds the text ${JSON.stringify(raw)}, which Claude Code ignores`);
  for (const m of perModel) parts.push(`${m.model}: ${/^\d+$/.test(m.raw) ? formatTokenWindow(Number(m.raw)) : JSON.stringify(m.raw)}`);
  return parts.length ? `Now ${parts.join("; ")}. A size here replaces ${perModel.length ? "every one of these" : "it"}.` : null;
}

/** The proof line: what the CLI itself said, or why it could not be asked. */
export function proofLine(doc: CompactSettingsDoc): string {
  const p = doc.probe;
  const v = doc.cliVersion ? `Claude Code ${doc.cliVersion}` : "Claude Code";
  if (!p) return `${v} was not asked.`;
  if ("error" in p) return `${v} could not be asked which window it uses: ${p.error}.`;
  if (p.windowTok == null) return `${v} answered, but not in a shape this version can read.`;
  return `${v} reports a ${formatTokenWindow(p.windowTok)} window here${p.model ? ` for ${p.model}` : ""}.`;
}

/** Idle compaction, as it stands, and whether the switch is offered. */
export function idleLine(doc: CompactSettingsDoc): string {
  const st = doc.idle.on === null ? `set to ${doc.idle.raw ?? "something"} that is not true or false`
    : doc.idle.on ? "on" : "off";
  const where = doc.idle.source === "unset" ? " (Claude Code's default)" : doc.idle.where ? ` (${doc.idle.where})` : "";
  const seen = doc.seen ? ` Since the last settings change this repo saw ${doc.seen.idle} idle and ${doc.seen.full} window-full compaction${doc.seen.full === 1 ? "" : "s"}.` : "";
  return `Idle compaction is ${st}${where}.${seen}`;
}

export const IDLE_WHAT =
  "Claude Code compacts a conversation of 200k or more about 54 minutes after its last message, just before the one-hour cache expires, so coming back costs a summary instead of a full re-read.";

export const IDLE_NOT_OFFERED =
  "The switch (\"idleCompaction\": false) is not offered yet: nobody has seen it stop an idle compaction on this desktop. Until then the log is watched instead.";
