/**
 * The auto-compact settings the phone may CHANGE, for one repo or for every repo, and the detectors
 * that say whether a change took.
 *
 * Claude Code moves these knobs from release to release, so a knob is offered only with a PROOF that
 * it changes what the CLI does on this desktop, and the proof is re-run rather than remembered:
 *
 * - **`autoCompactWindow`** — `claude -p "/context"` prints the window the CLI uses
 *   (`Tokens: 20k / 400k`), costs nothing (no request is sent; `total_cost_usd: 0`) and takes about
 *   1.5 s. The host runs it after every write and whenever the sheet opens on a new CLI version or
 *   settings file, and a value that does not show up there is an ALARM, never a quiet success.
 *   Measured 2026-12-21 on 2.1.353: the env var moved it to 300k, a per-model 400k moved Opus only
 *   (Haiku stayed at 1m), and `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=50` moved nothing — that one is not
 *   offered.
 * - **`idleCompaction`** — the CLI's own compaction of a large conversation about 54 minutes after
 *   its last message, just before the 1-hour prompt cache expires (`compactcause.ts`). Nothing prints
 *   it without waiting that long, so it is offered only once a live run showed the switch working
 *   (`IDLE_COMPACTION_PROOF`), and the alarm is the log itself: an idle compaction in a conversation
 *   that STARTED after the switch went off.
 *
 * Pure: the host reads files, runs the probe and scans the logs; every rule here is pinned in
 * `packages/shared/test/compactsettings.test.mjs` with no disk.
 */
import { AUTO_COMPACT_ENV, formatTokenWindow, parseAutoCompactWindow, type AutoCompactResolution, type SettingsLayer } from "./autocompact.js";
import type { CompactCause } from "./compactcause.js";

export type CompactScope = "repo" | "user";

/** What shows that a knob changes what the CLI does, and on which version that was shown. */
export interface CompactKnobProof {
  verifiedOn: string;
  how: string;
  /** Re-proved by the probe on this desktop each time it is read (the window), or only by the log afterwards. */
  live: boolean;
}

export const COMPACT_WINDOW_PROOF: CompactKnobProof = {
  verifiedOn: "2.1.353",
  how: "claude -p \"/context\" prints the window in force; checked again after every change. Written as a number: text such as \"400k\" is ignored by the CLI.",
  live: true,
};

/** Set by a live run; `null` keeps the switch off the phone. See the header. */
export const IDLE_COMPACTION_PROOF: CompactKnobProof | null = null;

/** The windows the sheet offers. There is no "auto" to write: the CLI ignores the text, so "auto"
 *  (or "inherit", for one repo) is the key removed. */
export const COMPACT_WINDOW_OPTIONS: readonly string[] = ["200k", "300k", "400k", "500k"];

/** A change for one settings file. `null` removes the key (the scope then inherits); absent leaves it. */
export interface CompactEdit {
  window?: string | null;
  idle?: boolean | null;
}

export type CompactEditResult = { ok: true; text: string; changed: boolean } | { ok: false; error: string };

/**
 * Apply `edit` to a settings file's text, keeping every other key in place. A window is written to
 * the top-level key AND over every `modelSettings.<model>.autoCompactWindow` already in the same file:
 * a per-model value beats the top-level one of its own file (`autocompact.ts`), so writing only the
 * top level would be a button that visibly does nothing for that model. Refuses a file that is not a
 * JSON object, and a window that is not one of the offered choices.
 */
export function withCompactEdit(text: string | null, edit: CompactEdit): CompactEditResult {
  let obj: Record<string, unknown> = {};
  if (text != null && text.trim() !== "") {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch (e) {
      return { ok: false, error: `not valid JSON, left as it is (${(e as Error).message})` };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, error: "not a JSON object, left as it is" };
    obj = parsed as Record<string, unknown>;
  }
  const before = JSON.stringify(obj);
  if (edit.window !== undefined) {
    if (edit.window !== null && !COMPACT_WINDOW_OPTIONS.includes(edit.window)) {
      return { ok: false, error: `${JSON.stringify(edit.window)} is not one of ${COMPACT_WINDOW_OPTIONS.join(", ")}` };
    }
    // Written as a NUMBER: a text window in a settings file is ignored by the CLI (`autocompact.ts`).
    const tok = edit.window === null ? null : parseAutoCompactWindow(edit.window);
    const val = tok?.kind === "size" ? tok.tokens : null;
    if (val === null) delete obj.autoCompactWindow;
    else obj.autoCompactWindow = val;
    const ms = obj.modelSettings;
    if (ms && typeof ms === "object" && !Array.isArray(ms)) {
      for (const v of Object.values(ms as Record<string, unknown>)) {
        if (!v || typeof v !== "object" || Array.isArray(v) || !("autoCompactWindow" in v)) continue;
        if (val === null) delete (v as Record<string, unknown>).autoCompactWindow;
        else (v as Record<string, unknown>).autoCompactWindow = val;
      }
    }
  }
  if (edit.idle !== undefined) {
    if (edit.idle === null) delete obj.idleCompaction;
    else obj.idleCompaction = edit.idle;
  }
  return { ok: true, text: JSON.stringify(obj, null, 2) + "\n", changed: JSON.stringify(obj) !== before };
}

/** Where `idleCompaction` is decided. */
export interface IdleCompactionResolution {
  /** `null`: a file says something that is not true/false — never guessed into on or off. */
  on: boolean | null;
  source: "local" | "project" | "user" | "unset";
  where?: string;
  raw?: string;
}

/** local > project > user, the CLI's documented merge order; unset means on (the CLI's default). */
export function resolveIdleCompaction(l: { local: SettingsLayer; project: SettingsLayer; user: SettingsLayer }): IdleCompactionResolution {
  for (const [source, layer] of [["local", l.local], ["project", l.project], ["user", l.user]] as const) {
    if (layer.text == null) continue;
    let obj: unknown;
    try { obj = JSON.parse(layer.text); } catch { continue; }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) continue;
    const v = (obj as Record<string, unknown>).idleCompaction;
    if (v === undefined) continue;
    if (typeof v === "boolean") return { on: v, source, where: layer.path };
    return { on: null, source, where: layer.path, raw: JSON.stringify(v) ?? String(v) };
  }
  return { on: true, source: "unset" };
}

/** A settings file's own two values, as the sheet shows a scope. */
export function compactValuesOf(text: string | null): { window: string | null; perModel: { model: string; raw: string }[]; idle: boolean | null; unreadable: boolean } {
  const none = { window: null, perModel: [], idle: null, unreadable: false };
  if (text == null || text.trim() === "") return none;
  let obj: unknown;
  try { obj = JSON.parse(text); } catch { return { ...none, unreadable: true }; }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { ...none, unreadable: true };
  const o = obj as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v) ?? String(v));
  const perModel: { model: string; raw: string }[] = [];
  const ms = o.modelSettings;
  if (ms && typeof ms === "object" && !Array.isArray(ms)) {
    for (const [model, v] of Object.entries(ms as Record<string, unknown>)) {
      if (v && typeof v === "object" && !Array.isArray(v) && (v as Record<string, unknown>).autoCompactWindow !== undefined) {
        perModel.push({ model, raw: str((v as Record<string, unknown>).autoCompactWindow) });
      }
    }
  }
  return {
    window: o.autoCompactWindow === undefined ? null : str(o.autoCompactWindow),
    perModel,
    idle: typeof o.idleCompaction === "boolean" ? o.idleCompaction : null,
    unreadable: false,
  };
}

/** What `claude -p "/context"` said: the model it would use and the window it would compact under. */
export interface ContextProbe { model: string | null; windowTok: number | null }

/** Parse the probe's markdown. A line it cannot read is `null`, never a guessed size. */
export function parseContextProbe(text: string): ContextProbe {
  const model = /\*\*Model:\*\*\s*([^\s*]+)/.exec(text)?.[1] ?? null;
  const m = /\*\*Tokens:\*\* ?[\d.]+[kKmM]? ?\/ ?([\d.]+[kKmM]?)/.exec(text);
  const v = m ? parseAutoCompactWindow(m[1]!) : null;
  return { model, windowTok: v?.kind === "size" ? v.tokens : null };
}

/** One compaction as the host read it off a conversation log of this repo. */
export interface CompactEvent {
  at: number;
  cause: CompactCause;
  preTokens: number | null;
  /** When the conversation's own log began: a setting changed after it may not have reached it. */
  startAt: number | null;
  /** The window the settings give this event's model, as they read NOW; null for auto or unknown. */
  expectedTok: number | null;
}

export type CompactAlarmKind = "ignored-value" | "probe-mismatch" | "probe-failed" | "env-wins" | "window-overrun" | "idle-after-off";

export interface CompactAlarm { kind: CompactAlarmKind; text: string; count?: number; at?: number }

export interface CompactAlarmInputs {
  /** The window the settings give the probed model; null when they say auto (nothing to compare). */
  expectedTok: number | null;
  probe: ContextProbe | null;
  probeError?: string | null;
  /** `CLAUDE_CODE_AUTO_COMPACT_WINDOW` in the daemon's own environment. */
  env?: string | null;
  /** When the deciding settings file last changed: only conversations begun after it are judged. */
  windowSince: number | null;
  idleOff: boolean;
  idleSince: number | null;
  events: readonly CompactEvent[];
  /** Window values a settings file holds that the CLI skips (`AutoCompactResolution.ignored`). */
  ignored?: readonly { where: string; raw: string; model?: string }[];
}

/** A window-full compaction fires a buffer BELOW the window; this much ABOVE it is not rounding. */
export const OVERRUN_SLACK = 1.02;
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1_000, b * 0.01);

/**
 * Every way the settings are visibly NOT doing what they say, as sentences. Empty is the claim that
 * nothing contradicts them, never that they were proven: the probe line says that.
 */
export function compactAlarms(i: CompactAlarmInputs): CompactAlarm[] {
  const out: CompactAlarm[] = [];
  for (const x of i.ignored ?? []) {
    out.push({ kind: "ignored-value", text: `${x.model ? `${x.model}'s window` : "The window"} ${JSON.stringify(x.raw)} in ${x.where} is ignored by Claude Code: a settings file's window counts only as a number (400000, not "400k"). Picking a size on this sheet rewrites it as one.` });
  }
  if (i.env != null && i.env.trim() !== "") {
    out.push({ kind: "env-wins", text: `${AUTO_COMPACT_ENV}=${i.env} is set where the desktop runs, and it beats every settings file: a window chosen here changes nothing for sessions this desktop starts.` });
  }
  if (i.probeError) {
    out.push({ kind: "probe-failed", text: `Could not ask the CLI which window it uses (${i.probeError}), so no change here is proven.` });
  } else if (i.probe && i.expectedTok != null) {
    const got = i.probe.windowTok;
    if (got == null) {
      out.push({ kind: "probe-failed", text: "The CLI answered /context in a shape this version cannot read, so the window is not proven. Claude Code may have changed it." });
    } else if (!near(got, i.expectedTok)) {
      out.push({
        kind: "probe-mismatch",
        text: `The settings say ${formatTokenWindow(i.expectedTok)}, but the CLI${i.probe.model ? ` (${i.probe.model})` : ""} reports a ${formatTokenWindow(got)} window. The setting is not taking effect — Claude Code may have renamed or dropped it.`,
      });
    }
  }
  if (i.windowSince != null) {
    const over = i.events.filter((e) => e.cause === "full" && e.expectedTok != null && e.preTokens != null
      && e.startAt != null && e.startAt >= i.windowSince! && e.preTokens > e.expectedTok * OVERRUN_SLACK);
    if (over.length) {
      const last = over.reduce((a, b) => (b.at > a.at ? b : a));
      out.push({
        kind: "window-overrun", count: over.length, at: last.at,
        text: `${over.length === 1 ? "A conversation" : `${over.length} conversations`} begun after the window was set ran past it before compacting (last: ${formatTokenWindow(last.preTokens!)} against ${formatTokenWindow(last.expectedTok!)}).`,
      });
    }
  }
  if (i.idleOff && i.idleSince != null) {
    const idle = i.events.filter((e) => e.cause === "idle" && e.startAt != null && e.startAt >= i.idleSince!);
    if (idle.length) {
      const last = idle.reduce((a, b) => (b.at > a.at ? b : a));
      out.push({
        kind: "idle-after-off", count: idle.length, at: last.at,
        text: `Idle compaction is off, yet ${idle.length === 1 ? "a conversation" : `${idle.length} conversations`} begun after that compacted after a break of about an hour. The switch is not taking effect.`,
      });
    }
  }
  return out;
}

/** The sheet's document for one repo. */
export interface CompactSettingsDoc {
  cwd: string;
  /** The model the probe asked about (the session's), or null for the CLI's default. */
  model: string | null;
  cliVersion: string | null;
  repo: { file: string; window: string | null; perModel: { model: string; raw: string }[]; idle: boolean | null; unreadable: boolean };
  user: { file: string; window: string | null; perModel: { model: string; raw: string }[]; idle: boolean | null; unreadable: boolean };
  window: AutoCompactResolution;
  idle: IdleCompactionResolution;
  env: string | null;
  probe: (ContextProbe & { at: number }) | { error: string; at: number } | null;
  alarms: CompactAlarm[];
  /** Compactions read off this repo's logs since the newer of the two settings changes, by cause. */
  seen?: { since: number; full: number; idle: number };
  knobs: { window: CompactKnobProof; idle: CompactKnobProof | null };
}

export interface CompactSettingsWrite { cwd: string; scope: CompactScope; model?: string | null; window?: string | null; idle?: boolean | null }
export type CompactSettingsReply = { ok: true; doc: CompactSettingsDoc; note: string } | { ok: false; error: string };
