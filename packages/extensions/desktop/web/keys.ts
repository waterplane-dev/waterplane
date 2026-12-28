/**
 * Keys and typed words → `DesktopInput` events. Pure (`keys.test.mjs`).
 *
 * The sticky modifiers ⌘ ⌥ ⌃ ⇧ apply to the NEXT key and then clear, the way a phone keyboard's
 * shift does, so ⌘ then `s` is one ⌘S and nothing stays held by accident. Typed text goes as
 * `text` events of at most `TEXT_MAX` characters (code points, never a split surrogate pair), and a
 * line break is a `Return` key of its own — the helper types text with a unicode string, which
 * carries no Return.
 */
import { NAMED_KEYS, TEXT_MAX, type DesktopInput, type DesktopOs, type DesktopStatus, type Modifier } from "../shared/wire.mts";

export const MOD_ORDER: readonly Modifier[] = ["cmd", "alt", "ctrl", "shift"];

/** What the watched desktop calls its keys: a Mac's signs (⌘⇧5), or a PC keyboard's words
 *  (Ctrl+Shift+5). `order` is how that system writes a chord; what is sent and stored keeps
 *  `MOD_ORDER`. `keys` are the named keys drawn otherwise than by their name. */
export interface KeyWords { mods: Record<Modifier, string>; names: Record<Modifier, string>; order: readonly Modifier[]; join: string; keys: Record<string, string> }
const ANY_KEYS = { Escape: "Esc", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", PageUp: "PgUp", PageDown: "PgDn" };
export const MAC_KEYS: KeyWords = {
  mods: { cmd: "⌘", alt: "⌥", ctrl: "⌃", shift: "⇧" }, names: { cmd: "Command", alt: "Option", ctrl: "Control", shift: "Shift" },
  order: MOD_ORDER, join: "", keys: { ...ANY_KEYS, Return: "↩", Backspace: "⌫", Delete: "⌦" },
};
const pcKeys = (cmd: string): KeyWords => {
  const mods = { cmd, alt: "Alt", ctrl: "Ctrl", shift: "Shift" };
  return { mods, names: mods, order: ["cmd", "ctrl", "alt", "shift"], join: "+", keys: { ...ANY_KEYS, Return: "Enter", Delete: "Del" } };
};
const PC_KEYS = { windows: pcKeys("Win"), linux: pcKeys("Super") };
/** An older host does not say which system it is: the Mac's signs, as they always were. */
export const keyWords = (os: DesktopOs | undefined): KeyWords => (os === "windows" || os === "linux" ? PC_KEYS[os] : MAC_KEYS);
/** The held modifiers as that system writes them. */
export const modText = (w: KeyWords, mods: readonly Modifier[]): string => w.order.filter((m) => mods.includes(m)).map((m) => w.mods[m]).join(w.join);

/** A stored typing draft (`state.ts`, an older build may have written it) → the composer's one-box
 *  list. A string is kept as it is, words never trimmed away; anything else is an empty box. */
export function cleanDraft(v: unknown): string[] {
  return [typeof v === "string" ? v : ""];
}

/** Toggle one modifier in the held set (kept in `MOD_ORDER`). */
export function toggleMod(held: readonly Modifier[], m: Modifier): Modifier[] {
  const on = held.includes(m) ? held.filter((x) => x !== m) : [...held, m];
  return MOD_ORDER.filter((x) => on.includes(x));
}

/** One key with whatever is held — and the held set after it (empty: they apply once). */
export function pressKey(held: readonly Modifier[], key: string): { ev: DesktopInput; held: Modifier[] } {
  return { ev: { k: "key", key, mods: MOD_ORDER.filter((m) => held.includes(m)) }, held: [] };
}

/** The digits a chord can end on in one tap (⌘⇧3/4/5, ⌘1 for a tab), shown in the key row only
 *  while a modifier is held — the row has no other way to finish one. */
export const CHORD_DIGITS: readonly string[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];

/** What a phone keyboard put in the key row's one-key box → the chord that ends the held set, or
 *  null (nothing typed, or only a line break). Read from the INPUT's value, never `keydown`: an
 *  Android soft keyboard reports every key as "Unidentified". The last character typed counts,
 *  and a letter goes lower case, as a hardware keyboard's chord does (`keyboardEvent`). */
export function chordFromTyped(held: readonly Modifier[], typed: string): DesktopInput | null {
  const c = [...typed.replace(/[\r\n]/g, "")].pop();
  if (!c) return null;
  return pressKey(held, /^[A-Z]$/.test(c) ? c.toLowerCase() : c).ev;
}

/** Typed words → events: text chunks of at most `max` code points, a `Return` key per line break.
 *  With modifiers held and exactly one character typed, it is that KEY with them (⌘ + s). */
export function textEvents(s: string, held: readonly Modifier[] = [], max = TEXT_MAX): DesktopInput[] {
  const chars = [...s.replace(/\r\n?/g, "\n")];
  if (held.length && chars.length === 1 && chars[0] !== "\n") return [pressKey(held, chars[0]!).ev];
  const out: DesktopInput[] = [];
  let run: string[] = [];
  const flush = () => {
    for (let i = 0; i < run.length; i += max) out.push({ k: "text", s: run.slice(i, i + max).join("") });
    run = [];
  };
  for (const c of chars) {
    if (c === "\n") { flush(); out.push({ k: "key", key: "Return", mods: [] }); }
    else run.push(c);
  }
  flush();
  return out;
}

/** The characters of `s` the desktop's keyboard layout has no keys for, each once. None when the
 *  desktop named no layout (macOS and Windows type any text). */
export function untypeable(s: string, keyboard: DesktopStatus["keyboard"]): string[] {
  if (!keyboard) return [];
  const known = new Set([...keyboard.chars, "\n", "\r", "\t"]);
  return [...new Set(s.normalize("NFC"))].filter((c) => !known.has(c));
}

/** The key row, in the terminal key row's order and words, plus Backspace (a desktop has no
 *  composer to correct in). `^C` is Control-C, exactly what the label says. */
export interface RowKey { id: string; label: string; title: string; key: string; mods?: Modifier[] }
export const ROW_KEYS: readonly RowKey[] = [
  { id: "esc", label: "Esc", title: "Esc", key: "Escape" },
  { id: "tab", label: "Tab", title: "Tab", key: "Tab" },
  { id: "up", label: "up", title: "up arrow", key: "ArrowUp" },
  { id: "down", label: "down", title: "down arrow", key: "ArrowDown" },
  { id: "left", label: "left", title: "left arrow", key: "ArrowLeft" },
  { id: "right", label: "right", title: "right arrow", key: "ArrowRight" },
  { id: "ctrlc", label: "^C", title: "Control-C", key: "c", mods: ["ctrl"] },
  { id: "bksp", label: "bksp", title: "Backspace — delete the character before the cursor", key: "Backspace" },
  { id: "ret", label: "ret", title: "Return", key: "Return" },
];

/** A row key pressed with what is held; its own modifiers (^C's Control) are added. */
export function rowKeyEvent(held: readonly Modifier[], k: RowKey): DesktopInput {
  const mods = MOD_ORDER.filter((m) => held.includes(m) || (k.mods ?? []).includes(m));
  return { k: "key", key: k.key, mods };
}

/** The parts of a `KeyboardEvent` a hardware keyboard's press is read from. */
export interface KeyPress { key: string; code: string; metaKey: boolean; altKey: boolean; ctrlKey: boolean; shiftKey: boolean; isComposing?: boolean }

/** A hardware keyboard's key → one event for the desktop, or null when it is not one to send
 *  (a modifier alone, a dead key mid-compose, a key the helper has no name for). A character with
 *  no ⌘ ⌥ ⌃ goes as TEXT (the browser already applied Shift and the layout); with one it is that
 *  KEY with them, read off `code` so ⌥S is S and not the layout's ß. The sticky row's `held`
 *  modifiers are added, as for any other key. */
export function keyboardEvent(e: KeyPress, held: readonly Modifier[] = []): DesktopInput | null {
  if (e.isComposing) return null;
  const on = (m: Modifier) => held.includes(m) || (m === "cmd" ? e.metaKey : m === "alt" ? e.altKey : m === "ctrl" ? e.ctrlKey : e.shiftKey);
  const mods = MOD_ORDER.filter(on);
  const chord = mods.some((m) => m !== "shift");
  const key = e.key === "Enter" ? "Return" : e.key;
  if ((NAMED_KEYS as readonly string[]).includes(key)) return { k: "key", key, mods };
  if ([...key].length !== 1) return null;
  if (!chord) return { k: "text", s: key };
  const fromCode = /^Key([A-Z])$/.exec(e.code)?.[1]?.toLowerCase() ?? /^Digit(\d)$/.exec(e.code)?.[1];
  return { k: "key", key: fromCode ?? key.toLowerCase(), mods };
}
