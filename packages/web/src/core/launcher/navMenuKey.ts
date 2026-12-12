/**
 * Alt+K (⌥K on a Mac) opens and shuts the launcher's ☰ menu from the keyboard.
 *
 * WHY THIS KEY. Free in the same three places Alt+G had to be
 * (`core/session/fullScreenKey.ts`): the browser (Alt+D/E/F, Firefox's menu
 * letters in English and German: F E V S B T H, D B A C L X H), claude's own
 * keys (Alt+W, +O, +P, +T, +M, +V, readline B/D/F/Y) and this app's (Alt+G,
 * Alt+N). Live only while the launcher is mounted — its own screen on a phone,
 * the side column on the wide layout — and no dialog owns the keyboard.
 */
import { registerShortcut } from "../../shortcuts.ts";

/** The slice of a keydown the decision reads (fakeable in a node test). */
export interface NavKey {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  isComposing: boolean;
  repeat: boolean;
}

/** Alt+K and nothing else held. ⌥K types "˚" on a Mac, so a non-letter
 *  falls back to the physical key; a letter is believed as printed. */
export function isNavMenuPress(e: NavKey): boolean {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || e.repeat) return false;
  return /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() === "k" : e.code === "KeyK";
}

/** The chord as this keyboard prints it. */
export const navMenuKeyLabel = (mac: boolean): string => (mac ? "⌥K" : "Alt+K");

/** What already owns the keyboard: an in-app dialog (`primaryKey.ts`'s set). */
const DIALOGS = ".bl-modal-backdrop, [role=dialog][aria-modal=true]";

export interface NavMenuKeyDeps {
  open(): boolean;
  toggle(): void;
}

/** Installed by the launcher while it is mounted. Capture phase, so a focused
 *  xterm beside it (wide layout) does not send the press to the CLI. */
export function installNavMenuKey(d: NavMenuKeyDeps, win: Window = window): () => void {
  const free = () => !win.document.querySelector(DIALOGS);
  const onKey = (e: KeyboardEvent) => {
    // A repeat is swallowed, not ignored: let through, the CLI would get it.
    if (!isNavMenuPress({ ...pick(e), repeat: false }) || !free()) return;
    e.preventDefault();
    e.stopPropagation();
    if (isNavMenuPress(pick(e))) d.toggle();
  };
  win.addEventListener("keydown", onKey, true);
  const off = registerShortcut({
    id: "launcher.menu", mods: ["alt"], key: "K",
    what: () => (d.open() ? "close the menu" : "menu"),
    when: free,
  });
  return () => { win.removeEventListener("keydown", onKey, true); off(); };
}

/** An event's fields are getters on its prototype; a spread would copy none. */
function pick(e: KeyboardEvent): NavKey {
  const { key, code, ctrlKey, metaKey, shiftKey, altKey, isComposing, repeat } = e;
  return { key, code, ctrlKey, metaKey, shiftKey, altKey, isComposing, repeat };
}
