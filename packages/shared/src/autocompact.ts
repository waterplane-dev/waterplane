/**
 * The CLI's `autoCompactWindow` as the repo-setup checklist reads it: which
 * value a session the daemon spawns in a repo would see, where it came from, and what
 * that means for how large one conversation's window can grow.
 *
 * Why a row at all: a subagent in one repo ran 819 requests averaging 484k of
 * context and peaking at 967k of a 1M window — about a quarter of a week's
 * usage — because `auto` compacts near the MODEL's own window, and on a 1M
 * model that is ~1M re-read on every step. A size here caps it.
 *
 * **Precedence.** The environment variable beats every settings file — verified
 * in the installed CLI bundle (2026-09): the resolver checks
 * `CLAUDE_CODE_AUTO_COMPACT_WINDOW` first and returns `source:"env"` unless the
 * value is invalid, and only then falls through to the merged settings value.
 * Between the settings files this uses Claude Code's DOCUMENTED merge order,
 * local (`.claude/settings.local.json`) > project (`.claude/settings.json`) >
 * user (`~/.claude/settings.json`); the merge itself is generic in the bundle
 * and was measured for this key on 2.1.353 (`claude -p "/context"` prints the
 * window in force, 2026-12-20): a repo's top-level value beats a per-model one
 * in the user file.
 *
 * **Only a number counts in a settings file** (measured 2026-12-21 on 2.1.353 with
 * `claude -p "/context"`): `300000` moves the window, while `"300k"`, `"300000"`, `"400k"` and `"auto"`
 * as text are ignored without a word, as is a number under 100k, and the next layer decides. The
 * env var still takes `300k`. So a file's text value is listed in `ignored` and decides nothing,
 * and every write here is a number.
 *
 * **Per model.** `modelSettings.<model>.autoCompactWindow` (what `/autocompact`
 * saves) beats the top-level key of the SAME file, for that model only; the
 * first file that says either decides. Managed/policy settings and a
 * `--settings` flag are not read: the daemon's own `--settings` carries hooks only.
 *
 * Pure: the host reads the files and hands their text in, so every rule here is
 * pinned in `packages/shared/test/autocompact.test.mjs` with no disk.
 */
import { BRAND } from "./brand.js";
import { normalizeModel } from "./pricing.js";
import { wordOf } from "./wordof.js";

/** Where the effective value came from. `unset` = nobody said, which the CLI
 *  treats as `auto`. */
export type AutoCompactSource = "env" | "local" | "project" | "user" | "unset";

export type AutoCompactValue =
  | { kind: "auto" }
  | { kind: "size"; tokens: number }
  /** Present but not a size the rule can read — never guessed into a number. */
  | { kind: "unparseable"; raw: string };

/** At or under this, the row passes. Above it, one conversation may still grow
 *  to half a 1M window before it compacts. */
export const AUTO_COMPACT_OK_MAX = 500_000;

/** What the checklist's write offers when nobody chose otherwise. */
export const AUTO_COMPACT_SUGGESTED = "400k";

/** The windows Settings offers as the one the checklist writes. */
export const AUTO_COMPACT_CHOICES: readonly string[] = ["200k", "300k", "400k", "500k", "700k"];

/** The range a chosen default may take. Under 100k a long tool result alone
 *  can fill the window; at or past 1M the choice caps nothing on a 1M model. */
export const AUTO_COMPACT_MIN = 100_000;
export const AUTO_COMPACT_MAX = 900_000;

/**
 * A chosen default as it will be written, or an error in words. Refuses rather
 * than clamps: a stored repaired value is a number the person did not choose,
 * quoted back to them in a sentence that says they did.
 */
export function cleanAutoCompactDefault(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const v = parseAutoCompactWindow(raw);
  if (v.kind !== "size") return { ok: false, error: `${JSON.stringify(raw)} is not a window size (expected e.g. "400k")` };
  if (v.tokens < AUTO_COMPACT_MIN || v.tokens > AUTO_COMPACT_MAX) {
    return { ok: false, error: `${formatTokenWindow(v.tokens)} is outside ${formatTokenWindow(AUTO_COMPACT_MIN)}–${formatTokenWindow(AUTO_COMPACT_MAX)}` };
  }
  return { ok: true, value: formatTokenWindow(v.tokens) };
}

/**
 * Checklist fix ids that CHOOSE a setting rather than repair a convention.
 * They are never in "Fix all", never counted as "one-tap fixable", and the
 * phone draws them behind a two-tap confirm. One list, read by both ends.
 */
export const CONFIRM_GATED_FIXES: readonly string[] = ["auto-compact", "android-toolchain", "signing-key", "protect-main", "era-seen", "local-ci-status", "efficiency-rules"];

/**
 * The `android-toolchain` fix installs a JDK and the Android SDK and accepts the SDK licence on
 * the person's behalf, so its confirm text IS the consent text: what, how big, where, and the
 * licence link. Shared so the phone's armed button and the host's log quote one sentence.
 *
 * The SIZE is never a constant here: what is downloaded depends on what this desktop already has
 * (a JDK alone is ~200 MB, everything ~500 MB). `androidToolchainConsent(bytes)` puts in the
 * figure the host derived (`toolchain.ts` `planToolchain().installBytes`, served by
 * `GET /api/onboard/plan`); the bare constant is that sentence for a caller that has no figure,
 * and says so instead of guessing one.
 */
export function androidToolchainConsent(bytes?: number | null): string {
  const size = typeof bytes === "number" && Number.isFinite(bytes) && bytes > 0
    ? `about ${fmtDownload(bytes)} to download`
    : "the download size depends on what is already installed";
  return `Install a JDK and the Android SDK into your home directory (${size}, no sudo) and accept the Android SDK licence: https://developer.android.com/studio/terms`;
}
export const ANDROID_TOOLCHAIN_CONSENT = androidToolchainConsent(null);

/** "160 MB" / "1.2 GB", rounded to tens of MB: an estimate, shown as one. */
function fmtDownload(bytes: number): string {
  const mb = Math.max(10, Math.round(bytes / 1048576 / 10) * 10);
  return mb >= 1000 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`;
}

/** What the phone says before the `signing-key` fix runs: where it goes, its mode, why it matters. */
export const SIGNING_KEY_CONSENT =
  "Creates an Android signing key on this desktop in <config dir>/keys/ (readable only by you, mode 600) and points this repo's gitignored keystore.properties at it. " +
  "Back it up: lose it and installed apps can no longer be updated.";

/** The env var the CLI reads, ahead of every settings file. */
export const AUTO_COMPACT_ENV = "CLAUDE_CODE_AUTO_COMPACT_WINDOW";

/**
 * Read one value as the CLI's setting is written: `"auto"`, a size with a `k`/`M`
 * suffix (`"400k"`, `"1M"`, `"1.5M"`), a bare integer string, or a JSON number.
 * Anything else is `unparseable` carrying what was there — a row that quoted
 * a guessed number for `"lots"` would be a wrong number, and heuristics here
 * degrade to absent, never to wrong.
 */
export function parseAutoCompactWindow(raw: unknown): AutoCompactValue {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? { kind: "size", tokens: Math.round(raw) } : { kind: "unparseable", raw: String(raw) };
  }
  if (typeof raw !== "string") return { kind: "unparseable", raw: JSON.stringify(raw) ?? String(raw) };
  const s = raw.trim();
  if (/^auto$/i.test(s)) return { kind: "auto" };
  const m = /^(\d+(?:\.\d+)?)\s*([kKmM]?)$/.exec(s);
  if (!m) return { kind: "unparseable", raw };
  const mult = m[2] === "" ? 1 : /k/i.test(m[2]!) ? 1_000 : 1_000_000;
  const tokens = Math.round(Number(m[1]) * mult);
  return tokens > 0 ? { kind: "size", tokens } : { kind: "unparseable", raw };
}

/** One settings file as the host read it. `text: null` = the file is absent. */
export interface SettingsLayer {
  path: string;
  text: string | null;
}

export interface AutoCompactInputs {
  /** `CLAUDE_CODE_AUTO_COMPACT_WINDOW` in the environment a spawned session gets. */
  env?: string;
  local: SettingsLayer;
  project: SettingsLayer;
  user: SettingsLayer;
  /** The model the window is asked for, as the log or the launch names it. Without it, per-model
   *  values are listed in `perModel` instead of deciding. */
  model?: string | null;
}

/** One `modelSettings` window that is in force: no higher file overrides it. */
export interface ModelWindow {
  model: string;
  raw: string;
  value: AutoCompactValue;
  source: Exclude<AutoCompactSource, "env" | "unset">;
}

export interface AutoCompactResolution {
  source: AutoCompactSource;
  /** The value exactly as written at that source; absent when unset. */
  raw?: string;
  value: AutoCompactValue;
  /** Where the winning value lives (the file, or the env var's name). */
  where?: string;
  /** Settings files that exist but are not a JSON object — the CLI cannot
   *  read them either, so a key in one decides nothing. Named, never skipped
   *  in silence. */
  unreadable: string[];
  /** Per-model windows in force beside `value`, which is then every OTHER model's. Absent when
   *  there are none, or when a model was asked for. */
  perModel?: ModelWindow[];
  /** Values in a settings file the CLI skips (text, or a number under `FILE_WINDOW_MIN`). Absent when none. */
  ignored?: { where: string; raw: string; model?: string }[];
}

/** The smallest number a settings file's window is honoured at (99999 is ignored, 100000 is not). */
export const FILE_WINDOW_MIN = 100_000;
/** Whether the CLI takes this settings-file value at all (see the header). */
export const fileWindowTaken = (raw: unknown): boolean => typeof raw === "number" && Number.isFinite(raw) && raw >= FILE_WINDOW_MIN;

const rawText = (raw: unknown): string => (typeof raw === "string" ? raw : JSON.stringify(raw) ?? String(raw));

/** One settings file's object: `undefined` when absent, `null` when it is not a JSON object. */
function objectOf(text: string | null): Record<string, unknown> | null | undefined {
  if (text == null) return undefined;
  let obj: unknown;
  try { obj = JSON.parse(text); } catch { return null; }
  return obj && typeof obj === "object" && !Array.isArray(obj) ? obj as Record<string, unknown> : null;
}

/** The `modelSettings` windows of one file, in file order. */
function modelWindowsOf(obj: Record<string, unknown>, source: ModelWindow["source"], where: string, ignored: NonNullable<AutoCompactResolution["ignored"]>): ModelWindow[] {
  const ms = obj.modelSettings;
  if (!ms || typeof ms !== "object" || Array.isArray(ms)) return [];
  return Object.entries(ms as Record<string, unknown>).flatMap(([model, v]) => {
    const raw = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>).autoCompactWindow : undefined;
    if (raw === undefined) return [];
    if (!fileWindowTaken(raw)) { ignored.push({ where, raw: rawText(raw), model }); return []; }
    return [{ model, raw: rawText(raw), value: parseAutoCompactWindow(raw), source }];
  });
}

const modelKey = (m: string): string => normalizeModel(m) ?? m.trim().toLowerCase();

/** env > local > project > user > unset, a file's per-model value ahead of its top-level one
 *  (see the header for what was measured). */
export function resolveAutoCompact(inp: AutoCompactInputs): AutoCompactResolution {
  const unreadable: string[] = [];
  const ignored: NonNullable<AutoCompactResolution["ignored"]> = [];
  const layers: [Exclude<AutoCompactSource, "env" | "unset">, SettingsLayer][] =
    [["local", inp.local], ["project", inp.project], ["user", inp.user]];
  const want = inp.model ? modelKey(inp.model) : null;
  const perModel: ModelWindow[] = [];
  let win: { source: AutoCompactSource; raw: unknown; where: string } | null =
    inp.env != null && inp.env.trim() !== "" ? { source: "env", raw: inp.env, where: AUTO_COMPACT_ENV } : null;
  let first: { source: AutoCompactSource; where: string } | null = null;
  for (const [source, l] of layers) {
    const obj = objectOf(l.text);
    if (obj === null) { unreadable.push(l.path); continue; }
    if (obj === undefined || win) continue;
    const own = modelWindowsOf(obj, source, l.path, ignored);
    const hit = want === null ? undefined : own.find((m) => modelKey(m.model) === want);
    if (hit) { win = { source, raw: hit.raw, where: l.path }; continue; }
    if (want === null) {
      // A model a higher file already decided keeps that file's value.
      const fresh = own.filter((m) => !perModel.some((p) => modelKey(p.model) === modelKey(m.model)));
      if (fresh.length) { perModel.push(...fresh); first ??= { source, where: l.path }; }
    }
    if (obj.autoCompactWindow !== undefined) {
      if (fileWindowTaken(obj.autoCompactWindow)) win = { source, raw: obj.autoCompactWindow, where: l.path };
      else ignored.push({ where: l.path, raw: rawText(obj.autoCompactWindow) });
    }
  }
  const extra = { ...(perModel.length ? { perModel } : {}), ...(ignored.length ? { ignored } : {}) };
  if (!win) return { source: first?.source ?? "unset", ...(first ? { where: first.where } : {}), value: { kind: "auto" }, unreadable, ...extra };
  return { source: win.source, raw: rawText(win.raw), value: parseAutoCompactWindow(win.raw), where: win.where, unreadable, ...extra };
}

/** `400k`, `1M`, `1.5M` — the way the setting is written. */
export function formatTokenWindow(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${+(n / 1_000).toFixed(1)}k`;
  return String(n);
}

const SOURCE_WORDS: Record<AutoCompactSource, string> = {
  env: `the ${AUTO_COMPACT_ENV} environment variable of the ${BRAND.displayName} daemon (it beats every settings file)`,
  local: "this repo's .claude/settings.local.json",
  project: "this repo's .claude/settings.json",
  user: "your user settings (~/.claude/settings.json)",
  unset: "nowhere — no settings file and no environment variable sets it",
};

export const AUTO_MEANS =
  "auto is Claude Code's own choice per model: measured on 2.1.353 (2026-12-21), Fable 5.2, Sonnet 5.5 and Haiku 5.5 all grow to their full 1M before compacting, so one long agent can re-read ~1M on every step.";

export interface AutoCompactVerdict {
  status: "pass" | "warn";
  detail: string;
  /** Where the value that decided the status is set: the offending one on a warn. */
  source: AutoCompactSource;
  /** That value is one model's own, which a top-level write to the SAME file cannot beat. */
  perModel?: true;
}

/**
 * The row: its level and its sentence. Pass at a size ≤ 500k — or ≤ the
 * default the person chose in Settings, when that is larger, so the value the
 * checklist itself writes can never read as a warning; otherwise a WARN, never
 * a fail — nothing is broken, a conversation is only allowed to grow
 * expensive. That matches `context-weight`, the other row about what a repo
 * costs to run.
 */
export function autoCompactVerdict(r: AutoCompactResolution, chosen?: string): AutoCompactVerdict {
  const v = verdictOf(r, chosen);
  // A value somebody wrote that the CLI skips is never a pass: what they chose is not happening.
  return r.ignored?.length ? { ...v, status: "warn" } : v;
}

function verdictOf(r: AutoCompactResolution, chosen?: string): AutoCompactVerdict {
  const c = chosen ? parseAutoCompactWindow(chosen) : null;
  const okMax = Math.max(AUTO_COMPACT_OK_MAX, c?.kind === "size" ? c.tokens : 0);
  const from = `Set in ${wordOf(SOURCE_WORDS, r.source, "a place this version cannot name")}.`;
  const skipped = r.ignored?.length
    ? ` Claude Code ignores ${r.ignored.map((x) => `${x.model ? `${x.model}'s ` : ""}${JSON.stringify(x.raw)} in ${x.where}`).join(", ")}: a settings file's window counts only as a number of at least ${formatTokenWindow(FILE_WINDOW_MIN)} (400000, not "400k").`
    : "";
  const broken = (r.unreadable.length
    ? ` Not valid JSON (the CLI cannot read it either, so it decides nothing): ${r.unreadable.join(", ")}.`
    : "") + skipped;
  const v = r.value;
  // Windows chosen per model (`/autocompact` saves them so): each is a size somebody picked, and
  // `v` is only what the models without one get. An "auto" there is listed, never judged.
  const per = r.perModel ?? [];
  if (per.some((m) => m.value.kind !== "auto") || (per.length && v.kind === "size")) {
    const say = (x: AutoCompactValue) => x.kind === "size" ? formatTokenWindow(x.tokens) : x.kind === "auto" ? "auto" : `${JSON.stringify(x.raw)} (not a size this check can read)`;
    const bad = (x: AutoCompactValue) => x.kind === "unparseable" || (x.kind === "size" && x.tokens > okMax);
    const list = per.map((m) => `${m.model} ${say(m.value)} (${wordOf(SOURCE_WORDS, m.source, "a place this version cannot name")})`).join(", ");
    const rest = v.kind === "auto" ? "Every other model uses auto." : `Every other model: ${say(v)}. ${from}`;
    const means = v.kind === "auto" || per.some((m) => m.value.kind === "auto") ? ` ${cap(AUTO_MEANS)}` : "";
    const off = per.find((m) => bad(m.value));
    return {
      status: off || bad(v) ? "warn" : "pass",
      detail: `autoCompactWindow is set per model: ${list}. ${rest}${means}${broken}`,
      source: off?.source ?? r.source, ...(off ? { perModel: true as const } : {}),
    };
  }
  const source = r.source;
  if (r.source === "unset") {
    return { source, status: "warn", detail: `autoCompactWindow is unset, so the CLI uses auto: ${AUTO_MEANS}${broken}` };
  }
  if (v.kind === "auto") {
    return { source, status: "warn", detail: `autoCompactWindow is "auto". ${from} ${cap(AUTO_MEANS)}${broken}` };
  }
  if (v.kind === "unparseable") {
    return {
      source,
      status: "warn",
      detail: `autoCompactWindow is ${JSON.stringify(v.raw)}, which is not a size this check can read (expected "auto", "400k", "1M"…). ${from}${broken}`,
    };
  }
  const size = formatTokenWindow(v.tokens);
  if (v.tokens <= okMax) {
    return { source, status: "pass", detail: `autoCompactWindow is ${size}: a conversation compacts before its window passes ~${size}. ${from}${broken}` };
  }
  return {
    source,
    status: "warn",
    detail: `autoCompactWindow is ${size}: a conversation can grow to ~${size} before it compacts, and every step re-reads that window. ${from}${broken}`,
  };
}

function cap(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1); }

/**
 * Set `autoCompactWindow` in a settings file's text, keeping every other key
 * and its order (an existing key keeps its place; a new one is appended), in the
 * CLI's own 2-space-indent + trailing-newline form. `text: null` = no file yet.
 *
 * Refuses — writes nothing — when the file is there but is not a JSON object:
 * rewriting it would delete whatever the person had in it.
 */
export function withAutoCompactWindow(
  text: string | null, value: string,
): { ok: true; text: string } | { ok: false; error: string } {
  let obj: Record<string, unknown> = {};
  if (text != null && text.trim() !== "") {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch (e) {
      return { ok: false, error: `not valid JSON, left as it is (${(e as Error).message})` };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "not a JSON object, left as it is" };
    }
    obj = parsed as Record<string, unknown>;
  }
  // A number: the CLI ignores a text window in a settings file (see the header).
  const v = parseAutoCompactWindow(value);
  if (v.kind !== "size" || v.tokens < FILE_WINDOW_MIN) return { ok: false, error: `${JSON.stringify(value)} is not a window of at least ${formatTokenWindow(FILE_WINDOW_MIN)}` };
  obj.autoCompactWindow = v.tokens;
  return { ok: true, text: JSON.stringify(obj, null, 2) + "\n" };
}
