/**
 * Ctrl/⌘+Return in the compose box sends (`useCompose.ts`'s `onComposeKey`) —
 * its line on the shortcut card (`shortcuts.ts`). Live while the caret is in
 * the compose box (`data-compose`, not the CLI pipe) with words in it, and no
 * dialog is up to take the same keys first (`primaryKey.ts`).
 */
import { registerShortcut } from "../../shortcuts.ts";
import { primaryButton } from "../layout/primaryKey.ts";

/** The focus slice the predicate reads (fakeable in a node test). */
export interface ComposeFocus {
  matches(sel: string): boolean;
  value?: string;
}

/** Would Ctrl/⌘+Return send right now? Pure over the focused element. */
export function composeSendLive(el: ComposeFocus | null | undefined, dialogUp: boolean): boolean {
  if (dialogUp || !el) return false;
  if (!el.matches("textarea[data-compose]:not(.pipe)")) return false;
  return (el.value ?? "").trim() !== "";
}

/** Install once (`main.tsx`); returns the removal. */
export function registerComposeShortcut(doc: Document = document): () => void {
  return registerShortcut({
    id: "composeSend",
    mods: ["ctrl", "meta"],
    key: "Enter",
    what: () => "send",
    when: () => composeSendLive(doc.activeElement as HTMLTextAreaElement | null, primaryButton(doc) != null),
  });
}

/** The slice of a keydown in the compose box that decides a send. */
export interface ComposeKey {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  keyCode: number;
  isComposing: boolean;
}

/**
 * What a key in the compose box does (`useCompose.ts`'s `onComposeKey`):
 * `mod` = Cmd/Ctrl+Return, which sends whatever `enterSends` says — the
 * desktop habit from every other chat box, and the one way to send with Enter
 * set to newline; `enter` = a plain Return with `enterSends` on; `null` = the
 * key's default action. Modifier+Return otherwise inserts a newline, and an
 * IME composition Return (Japanese/Chinese candidate pick) never submits.
 * Either send preventDefaults; whether there is anything to send is the hook's.
 */
export function composeKeyAction(e: ComposeKey, enterSends: boolean): "mod" | "enter" | null {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && !e.isComposing) return "mod";
  if (e.key !== "Enter" || !enterSends) return null;
  if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.isComposing || e.keyCode === 229) return null;
  return "enter";
}
