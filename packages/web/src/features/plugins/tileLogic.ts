/**
 * The main-view tile's pure half: when to poll, how an answer becomes what is shown, and the words.
 * No timers and no DOM here; `tileStore.ts` runs them. Rules (owner 2026-11-30): ONE refresh button, ONE
 * setting "auto-update every 2 s" (off by default, per phone), nothing else asks the desktop.
 */
import type { PluginTileAbout, PluginTileAnswer, PluginTileChoice, PluginTileLine, PluginTileUsedBy, RepoTarget } from "@waterplane/shared";
import { repoLabel } from "@waterplane/shared";

/** The auto-update period, measured from the previous answer landing. */
export const TILE_AUTO_MS = 2000;

/** What the tile shows for one plugin: only the LATEST picture, in memory (never stored). */
export interface TileState {
  /** A read is out. */
  inflight: boolean;
  /** When the last good answer landed (the host's `at`); null = none yet. */
  at: number | null;
  /** `data:` URL of the latest picture; null = none (see `note`). */
  src: string | null;
  /** When the picture was taken (ms). */
  capturedAt: number | null;
  lines: PluginTileLine[];
  note: string | null;
  /** The last refresh's refusal, in words; cleared by the next good answer. */
  error: string | null;
  /** What the tile could show instead (2.14), from the last good answer; empty = no row of choices. */
  choices: PluginTileChoice[];
  /** The id shown now, as the plugin said; null = it did not say. */
  chosen: string | null;
  /** The id a person just tapped, while that `choose` is out. */
  choosing: string | null;
  /** The last pick's refusal, in words; cleared by the next pick. */
  chooseError: string | null;
  /** The sessions using what the tile shows (2.15), from the last good answer; empty = nobody named. */
  usedBy: PluginTileUsedBy[];
  /** The app and the device the picture shows (2.21); null = the desktop named neither. */
  about: PluginTileAbout | null;
}

export const EMPTY_TILE: TileState = {
  inflight: false, at: null, src: null, capturedAt: null, lines: [], note: null, error: null,
  choices: [], chosen: null, choosing: null, chooseError: null, usedBy: [], about: null,
};

/** The facts that really are words; null when neither is (an older desktop sends none). */
export function cleanAbout(a: PluginTileAbout | null | undefined): PluginTileAbout | null {
  const word = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
  const app = word(a?.app), device = word(a?.device);
  return app || device ? { ...(app ? { app } : {}), ...(device ? { device } : {}) } : null;
}

/** A read begins: the previous picture and lines stay. */
export function startRead(prev: TileState | undefined): TileState {
  return { ...(prev ?? EMPTY_TILE), inflight: true };
}

/** An answer lands. A refusal keeps the previous picture and lines and states the error. */
export function landAnswer(prev: TileState | undefined, a: PluginTileAnswer): TileState {
  const p = prev ?? EMPTY_TILE;
  if (!a.ok) return { ...p, inflight: false, error: a.error || "the desktop refused" };
  // Fewer than two is no choice (an older desktop sends none); the chosen id only as one of them.
  const choices = Array.isArray(a.choices) && a.choices.length >= 2 ? a.choices : [];
  return {
    ...p,
    inflight: false,
    at: a.at,
    src: a.frame ? `data:${a.frame.mime};base64,${a.frame.data}` : null,
    capturedAt: a.frame ? a.frame.capturedAt : null,
    lines: a.lines,
    note: a.note ?? null,
    error: null,
    choices,
    chosen: choices.some((c) => c.id === a.chosen) ? a.chosen ?? null : null,
    // An older desktop sends none; an entry without both strings is dropped, never drawn as a blank name.
    usedBy: Array.isArray(a.usedBy) ? a.usedBy.filter((u) => typeof u?.sessionId === "string" && u.sessionId !== "" && typeof u.title === "string") : [],
    about: cleanAbout(a.about),
  };
}

/** A person tapped a choice: it is marked at once, the previous refusal goes. */
export function startChoose(prev: TileState | undefined, id: string): TileState {
  return { ...(prev ?? EMPTY_TILE), choosing: id, chooseError: null };
}

/** The pick was answered: null = taken (the refresh that follows shows it), else the refusal in words. */
export function landChoose(prev: TileState | undefined, error: string | null): TileState {
  return { ...(prev ?? EMPTY_TILE), choosing: null, chooseError: error };
}

/** The id to mark: the one being chosen, else the one the plugin says it shows. */
export function markedChoice(s: TileState): string | null {
  return s.choosing ?? s.chosen;
}

/** The sentence under the row after a refused pick. */
export function chooseErrorWords(s: TileState): string | null {
  return s.chooseError ? `Could not switch: ${s.chooseError}` : null;
}

/** The read could not be made at all (offline, a throw). Same keep-what-was rule. */
export function failRead(prev: TileState | undefined, why: string): TileState {
  return landAnswer(prev, { ok: false, error: why });
}

/** When what is SHOWN was made: the picture's own time, else the answer's. */
export function shownAt(s: TileState): number | null {
  return s.src ? (s.capturedAt ?? s.at) : s.at;
}

/** "12s ago" over `ago`'s own wording, or the sentence when nothing was ever read. */
export function ageWords(s: TileState, now: number, ago: (ts: number, now?: number) => string): string {
  const t = shownAt(s);
  return t === null ? "not read yet" : ago(t, now);
}

/** The error sentence with the age of what stays on screen ("Could not refresh: x. Showing the picture from 14s ago."). */
export function errorWords(s: TileState, now: number, ago: (ts: number, now?: number) => string): string | null {
  if (!s.error) return null;
  const t = shownAt(s);
  if (t === null) return `Could not read it: ${s.error}`;
  return `Could not refresh: ${s.error} Showing ${s.src ? "the picture" : "the last reading"} from ${ago(t, now)}.`;
}

/** Poll ONLY while the switch is on AND the page is visible AND a tile or the enlarged view is mounted, and never
 *  while the person looks back through the tile's past (R-plugins-068: a reading must not replace what they scrubbed to). */
export function shouldPoll(x: { auto: boolean; visible: boolean; mounted: number; lookingBack?: boolean }): boolean {
  return x.auto && x.visible && x.mounted > 0 && !x.lookingBack;
}

/** The first showing reads once per app run, and never while a read is out. */
export function needsFirstRead(readThisRun: boolean, s: TileState | undefined): boolean {
  return !readThisRun && !(s?.inflight);
}

/** The stored map ({ id: true }) read back; anything else is "off". */
export function parseAuto(raw: unknown): Record<string, true> {
  const out: Record<string, true> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (v === true) out[k] = true;
  }
  return out;
}

/** The next map with `id` switched; an off switch leaves no key (a default is never written back). */
/** The key of one tile on one repo card, for `folded`. */
export function tileFoldKey(id: string, worktreePath: string): string {
  return `${id}|${worktreePath}`;
}

export function withAuto(map: Record<string, true>, id: string, on: boolean): Record<string, true> {
  const next = { ...map };
  if (on) next[id] = true; else delete next[id];
  return next;
}

/** The one sentence beside the switch. */
export const AUTO_WARNING = "Costs mobile data, phone battery and desktop CPU while the tile is on screen.";

/**
 * The names the "Used by" line draws (2.15): the name the session's tab wears on THIS phone when the
 * phone lists that session (`tabOf`), else the desktop's own name for it. Blank names are dropped.
 */
export function usedByNames(usedBy: readonly PluginTileUsedBy[], tabOf: (sessionId: string) => string | null): { sessionId: string; name: string }[] {
  return usedBy
    .map((u) => ({ sessionId: u.sessionId, name: (tabOf(u.sessionId) ?? u.title).trim() }))
    .filter((u) => u.name !== "");
}

/**
 * What an armed two-tap action says (2.15, `PluginActionDef.confirm`): the plugin's own question and,
 * when sessions are using what the tile shows, who ("Shut down this emulator? In use by fix the tests.").
 */
export function actionConfirmWords(confirm: string, users: readonly string[]): string {
  const q = confirm.trim();
  return users.length ? `${q} In use by ${users.join(", ")}.` : q;
}

/** The CSS class for a line's tone (existing tokens). */
export function toneClass(t: PluginTileLine["tone"]): string {
  return t ? `tile-line tile-${t}` : "tile-line";
}

/** Up to two capitals naming a tile when only its icon fits (a header tab past two): "Garmin simulator" → "GS",
 *  "Android emulator" → "AE", "Xcode" → "X". Empty title → "". */
export function tileInitials(title: string): string {
  return title.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

/**
 * The marks for the tiles shown side by side, in order: each title's initials, except where two would read the
 * same ("Garmin simulator Edge", "Garmin simulator Fenix" are both "GS"). Those take the first two letters of
 * the first word the colliding titles do not all share ("Ed", "Fe"), and a mark still taken gets its position.
 */
export function tileMarks(titles: readonly string[]): string[] {
  const words = titles.map((t) => t.trim().split(/\s+/).filter(Boolean));
  const out = titles.map(tileInitials);
  for (const m of new Set(out)) {
    const at = out.flatMap((x, i) => (x === m ? [i] : []));
    if (at.length < 2) continue;
    for (const i of at) {
      const own = words[i]!.find((w) => !at.every((j) => words[j]!.some((v) => v.toLowerCase() === w.toLowerCase())));
      if (own) out[i] = own[0]!.toUpperCase() + own.slice(1, 2).toLowerCase();
    }
  }
  const seen = new Map<string, number>();
  for (const m of out) seen.set(m, (seen.get(m) ?? 0) + 1);
  const n = new Map<string, number>();
  return out.map((m) => {
    if ((seen.get(m) ?? 0) < 2) return m;
    const k = (n.get(m) ?? 0) + 1;
    n.set(m, k);
    return `${m}${k}`;
  });
}

/** The clone's main worktree, where a tile is switched on (`tile.repos`), for a session in any of its worktrees. */
export function tileRepoPath(repos: readonly RepoTarget[], here: RepoTarget | null): string | null {
  if (!here) return null;
  if (here.isPrimary) return here.worktreePath;
  const key = repoLabel(here);
  return repos.find((r) => r.isPrimary && repoLabel(r) === key)?.worktreePath ?? null;
}
