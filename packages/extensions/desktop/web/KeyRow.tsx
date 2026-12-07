/**
 * The key row under the live desktop: the terminal key row's look (`.keys` / `.key`, the same
 * order — Esc, Tab, the arrows, ^C, Return) plus Backspace, the sticky ⌘ ⌥ ⌃ ⇧ and the way into
 * typing. The terminal's own row (`core/session/TermArea.tsx` `SPECIAL_KEYS`) is not exported and
 * types PTY bytes, so this row is built from the same pieces rather than borrowed.
 *
 * A held modifier is drawn lit and SAYS what it does in its title; it applies to the next key (or
 * one typed character) and clears. While one is held the row grows the keys that FINISH a chord,
 * right after the modifiers: a one-key box (the phone keyboard's next character, ⌘⇧ + s) and the
 * digits 1–0 in one tap each (⌘⇧5). The person caused that change of width by tapping a modifier,
 * and letting go of it takes the keys away again.
 *
 * Right after `type` come ★ (the saved-shortcuts panel, `FavPanel.tsx`) and the person's saved
 * shortcuts, one tap each — first in the row so they are reached without scrolling it.
 */
import type { ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CornerDownLeft, Delete, Keyboard, Star } from "lucide-react";
import { useStore } from "@waterplane/sdk";
import { chordLabel, favLabel } from "./favs.ts";
import { favs } from "./state.ts";
import type { Modifier } from "../shared/wire.mts";
import { CHORD_DIGITS, MOD_GLYPH, MOD_NAME, MOD_ORDER, ROW_KEYS } from "./keys.ts";
import type { DesktopController } from "./controller.ts";
import { Button } from "@waterplane/kit";

const ICON = 16;
const GLYPH: Record<string, ReactNode> = {
  up: <ArrowUp size={ICON} />, down: <ArrowDown size={ICON} />, left: <ArrowLeft size={ICON} />, right: <ArrowRight size={ICON} />,
  ret: <CornerDownLeft size={ICON} />, bksp: <Delete size={ICON} />,
};
const ROW = { touchAction: "pan-x", flex: "0 0 auto" } as const;

export function KeyRow({ ctl, held, typing, onType, saving, onSaved }: {
  ctl: DesktopController; held: readonly Modifier[]; typing: boolean; onType(): void; saving: boolean; onSaved(): void;
}) {
  const saved = useStore(favs);
  const chord = held.map((m) => MOD_GLYPH[m]).join("");
  return (
    <div className="keys" style={ROW}>
      <Button className={typing ? "active" : undefined} title={typing ? "close the typing box (what you wrote stays)" : "type words on the desktop"}
        aria-label="type" onClick={onType}><Keyboard size={ICON} /> type</Button>
      <Button className={saving ? "active" : undefined} aria-label="saved shortcuts"
        title={saving ? "close saved shortcuts" : "saved shortcuts — add your own, one tap each in this row"} onClick={onSaved}><Star size={ICON} /></Button>
      {saved.map((f) => (
        <Button key={`${f.mods.join()}-${f.key}`} title={`send ${chordLabel(f)}`} onClick={() => ctl.pressFav(f)}>{favLabel(f)}</Button>
      ))}
      {MOD_ORDER.map((m) => {
        const on = held.includes(m);
        return (
          <Button key={m} className={on ? "active" : undefined} aria-pressed={on}
            title={on ? `${MOD_NAME[m]} is held for the next key — tap to let go` : `${MOD_NAME[m]} — held for the next key, then released`}
            onClick={() => ctl.toggleMod(m)}>{MOD_GLYPH[m]}</Button>
        );
      })}
      {held.length > 0 && (
        <>
          {/* Raw on purpose: a one-character box whose value is read and emptied on every input
              (`chordFromTyped`) — the kit's prompt box is for words, not one key. */}
          <input aria-label={`${chord} plus the next key you type`} title={`${chord} + the next key you type here`}
            placeholder={`${chord} + key`} value="" className="chord-key"
            autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="go"
            onChange={(e) => { ctl.pressChord(e.target.value, true); }} />
          {CHORD_DIGITS.map((d) => (
            <Button key={d} title={`${chord}${d}`} aria-label={`${chord} ${d}`} onClick={() => ctl.pressChord(d)}>{d}</Button>
          ))}
        </>
      )}
      {ROW_KEYS.map((k) => (
        <Button key={k.id} title={k.title} aria-label={k.title} onClick={() => ctl.pressRowKey(k)}>{GLYPH[k.id] ?? k.label}</Button>
      ))}
    </div>
  );
}
