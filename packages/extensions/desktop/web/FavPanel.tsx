/**
 * Saved shortcuts — the person's own chords for the key row (`favs.ts`). Opened by the row's ★;
 * each saved one is a one-tap button at the start of the row, and is listed here with its remove.
 *
 * The add form sits ABOVE the list (ux §5: no button after a list's last row): the modifiers, the
 * key, an optional name. "save <chord>" offers the last chord sent in this view — one tap, never a
 * save by itself.
 */
import { useState } from "react";
import { core, useStore } from "@waterplane/sdk";
import { Button } from "@waterplane/kit";
import { Plus, X } from "lucide-react";
import type { Modifier } from "../shared/wire.mts";
import { addFav, chordLabel, favLabel, removeFav } from "./favs.ts";
import { toggleMod } from "./keys.ts";
import { favs, setFavs, useKeyWords } from "./state.ts";
import type { DesktopController } from "./controller.ts";

const PANEL = { flex: "0 0 auto", maxHeight: "45%", overflowY: "auto", touchAction: "pan-y", background: "var(--panel)", borderTop: "1px solid var(--line)", padding: "8px" } as const;

export function FavPanel({ ctl, last, onClose }: { ctl: DesktopController; last: { mods: Modifier[]; key: string } | null; onClose(): void }) {
  const list = useStore(favs);
  const w = useKeyWords();
  const [mods, setMods] = useState<Modifier[]>([]);
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const save = (m: readonly Modifier[], k: string, n: string): boolean => {
    const next = addFav(list, m, k, n, w);
    if (typeof next === "string") { core().say.toast(next); return false; }
    setFavs(next);
    core().say.toast(`Saved ${chordLabel(next[next.length - 1]!, w)} — it is at the start of the key row.`);
    return true;
  };
  const lastSaved = last ? list.some((f) => f.key === last.key && f.mods.join() === last.mods.join()) : true;
  return (
    <div style={PANEL} className="fav-panel">
      <div className="fav-add">
        {w.order.map((m) => {
          const on = mods.includes(m);
          return (
            <Button key={m} className={on ? "active" : undefined} aria-pressed={on} title={`${w.names[m]} — part of the shortcut`}
              onClick={() => setMods(toggleMod(mods, m))}>{w.mods[m]}</Button>
          );
        })}
        {/* Raw on purpose, like the type panel's masked field: two short one-line fields the kit has no piece for. */}
        <input className="fav-key" aria-label="key" placeholder="key" value={key} onChange={(e) => setKey(e.target.value)}
          title="one character, or a key name: Esc, Tab, Space, Return, F5, up…"
          autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} />
        <input className="fav-name" aria-label="name (optional)" placeholder="name (optional)" value={name} onChange={(e) => setName(e.target.value)}
          autoComplete="off" />
        <Button title="save this shortcut to the key row" onClick={() => { if (save(mods, key, name)) { setKey(""); setName(""); setMods([]); } }}>
          <Plus size={16} /> save
        </Button>
      </div>
      {last && !lastSaved && (
        <div className="fav-add">
          <Button title="save the last shortcut sent in this view" onClick={() => save(last.mods, last.key, "")}>
            <Plus size={16} /> save {chordLabel(last, w)} <span className="muted">— last sent</span>
          </Button>
        </div>
      )}
      {list.length === 0 ? (
        <p className="muted fav-empty">No saved shortcuts yet. Pick the modifiers, write a key (5, s, Space, F5) and tap save — it becomes a one-tap button at the start of the key row.</p>
      ) : (
        <ul className="fav-list">
          {list.map((f, i) => (
            <li key={`${f.mods.join()}-${f.key}`}>
              <Button title={`send ${chordLabel(f, w)} to the desktop`} onClick={() => ctl.pressFav(f)}>{favLabel(f, w)}</Button>
              <span className="spacer" />
              <Button aria-label={`remove ${favLabel(f, w)}`} title={`remove ${favLabel(f, w)} from the key row`}
                onClick={() => { setFavs(removeFav(list, i)); core().say.toast(`Removed ${favLabel(f, w)}.`); }}><X size={16} /></Button>
            </li>
          ))}
        </ul>
      )}
      <div className="queue-row-acts">
        <span className="spacer" />
        <Button title="close — the saved shortcuts stay on the key row" onClick={onClose}><X size={16} /> close</Button>
      </div>
    </div>
  );
}
