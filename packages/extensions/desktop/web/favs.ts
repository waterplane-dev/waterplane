/**
 * Saved shortcuts for the live desktop's key row: a person's own list of chords (⌘⇧5, ⌃⌥Space,
 * F5), each one tap away at the start of the row. Pure (`logic.test.mjs`); the one writer of the
 * stored list is `setFavs` in `state.ts`.
 *
 * A saved shortcut is what the person entered, never guessed: nothing is added by itself. The
 * "last shortcut sent" on the panel is an offer the person taps, not an automatic save.
 */
import { NAMED_KEYS, type DesktopInput, type Modifier } from "../shared/wire.mts";
import { MOD_GLYPH, MOD_ORDER } from "./keys.ts";

export interface Fav { mods: Modifier[]; key: string; name?: string }
export const FAV_MAX = 16;
const NAME_MAX = 24;

/** Words a person may write for a named key → the helper's name. */
const ALIAS: Record<string, string> = { esc: "Escape", enter: "Return", ret: "Return", del: "Delete", bksp: "Backspace", up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", pgup: "PageUp", pgdn: "PageDown" };

/** A typed key → the key the helper takes, or null: one character (a letter lower case), a named
 *  key in any case ("f5", "space", "Tab"), or a short alias ("esc", "enter"). */
export function cleanKey(s: string): string | null {
  const t = s.trim();
  if ([...t].length === 1) return /^[A-Z]$/.test(t) ? t.toLowerCase() : t;
  if (!t && s === " ") return "Space";
  const low = t.toLowerCase();
  if (ALIAS[low]) return ALIAS[low];
  return (NAMED_KEYS as readonly string[]).find((k) => k.toLowerCase() === low) ?? null;
}

const KEY_GLYPH: Record<string, string> = { Escape: "Esc", Return: "↩", Backspace: "⌫", Delete: "⌦", Space: "Space", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", PageUp: "PgUp", PageDown: "PgDn" };

/** The chord as drawn: modifiers in ⌘⌥⌃⇧ order, then the key (a letter upper case, as a menu shows it). */
export function chordLabel(f: { mods: readonly Modifier[]; key: string }): string {
  const key = KEY_GLYPH[f.key] ?? ([...f.key].length === 1 ? f.key.toUpperCase() : f.key);
  return MOD_ORDER.filter((m) => f.mods.includes(m)).map((m) => MOD_GLYPH[m]).join("") + key;
}

/** What a saved shortcut's button says: its name with the chord, or the chord alone. */
export const favLabel = (f: Fav): string => (f.name ? `${f.name} ${chordLabel(f)}` : chordLabel(f));

const same = (a: Fav, b: { mods: readonly Modifier[]; key: string }) => a.key === b.key && a.mods.join() === MOD_ORDER.filter((m) => b.mods.includes(m)).join();

/** One stored entry → a clean shortcut, or null. */
function cleanFav(v: unknown): Fav | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const key = typeof o.key === "string" ? cleanKey(o.key) : null;
  if (!key) return null;
  const mods = Array.isArray(o.mods) ? MOD_ORDER.filter((m) => (o.mods as unknown[]).includes(m)) : [];
  const name = typeof o.name === "string" ? o.name.trim().slice(0, NAME_MAX) : "";
  return name ? { mods, key, name } : { mods, key };
}

/** The stored list (anything an older build wrote) → clean shortcuts, no doubles, at most FAV_MAX. */
export function cleanFavs(v: unknown): Fav[] {
  const out: Fav[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    const f = cleanFav(x);
    if (f && !out.some((o) => same(o, f)) && out.length < FAV_MAX) out.push(f);
  }
  return out;
}

/** Add one: the new list, or a sentence saying why not (it is already there, or the list is full). */
export function addFav(list: readonly Fav[], mods: readonly Modifier[], keyText: string, name = ""): Fav[] | string {
  const key = cleanKey(keyText);
  if (!key) return keyText.trim() ? `"${keyText.trim()}" is not a key — one character, or a name like Esc, Tab, Space, F5, up.` : "Write the key first — one character, or a name like Esc, Tab, Space, F5.";
  const f: Fav = { mods: MOD_ORDER.filter((m) => mods.includes(m)), key };
  const n = name.trim().slice(0, NAME_MAX);
  if (n) f.name = n;
  if (list.some((o) => same(o, f))) return `${chordLabel(f)} is already saved.`;
  if (list.length >= FAV_MAX) return `${FAV_MAX} shortcuts are saved — remove one first.`;
  return [...list, f];
}

export const removeFav = (list: readonly Fav[], i: number): Fav[] => list.filter((_, j) => j !== i);

/** A saved shortcut → the key event it sends. */
export const favEvent = (f: Fav): DesktopInput => ({ k: "key", key: f.key, mods: [...f.mods] });

/** The last chord in a batch of sent events (a key with a modifier), or null — the panel's "save it" offer. */
export function lastChord(evs: readonly DesktopInput[]): { mods: Modifier[]; key: string } | null {
  for (let i = evs.length - 1; i >= 0; i--) {
    const e = evs[i]!;
    if (e.k === "key" && e.mods.length) return { mods: [...e.mods], key: e.key };
  }
  return null;
}
