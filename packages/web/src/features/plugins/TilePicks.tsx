/**
 * Under the enlarged tile's picture (R-plugins-071): select the picture shown (live or past), see what is
 * selected, and open the annotator on it. Core UI, so every plugin with a tile has it. Nothing when there is neither a
 * picture on screen nor one selected.
 */
import { Check, Pencil, Plus, RotateCw, X } from "lucide-react";
import { Button } from "../../kit";
import { useStore } from "../../sdk";
import { picking, picks } from "./store";
import { secClock } from "./tileHistoryLogic";
import { annotatePicks, clearPicks, dropPick, togglePick } from "./tilePickActions";
import { markUpWords, pickKey, type ShownPicture } from "./tilePicksLogic";

export function TilePicks({ id, title, shown }: { id: string; title: string; shown: ShownPicture | null }) {
  const list = useStore(picks);
  const busy = useStore(picking);
  if (!shown && list.length === 0) return null;
  const key = shown && pickKey(id, shown);
  const on = list.some((p) => p.key === key);
  const reading = key !== null && busy.includes(key);
  return (
    <div className="tile-picks">
      <div className="tile-picks-acts">
        {shown && (
          <Button aria-pressed={on} className={on ? "active" : ""} onClick={() => void togglePick(id, title, shown)}
            title={on ? "take this picture out of the selection" : "select this picture, then go to another one: several can be annotated together"}>
            {on ? <><Check size={16} /> selected</> : reading ? <><RotateCw size={16} className="spin" /> reading…</> : <><Plus size={16} /> select</>}
          </Button>
        )}
        <Button variant="primary" onClick={() => void annotatePicks(id, title, shown)}
          title="open in the annotator; the simulator, the app, the device and the time go along in words">
          <Pencil size={16} /> {markUpWords(list.length)}
        </Button>
        {list.length > 0 && <Button title="empty the selection" onClick={clearPicks}>clear</Button>}
      </div>
      {list.length > 0 && (
        <div className="tile-picks-strip">
          {list.map((p, i) => (
            // A raw button: a picture-sized tap target, as the tile's own picture is.
            <button key={p.key} className="tile-pick" title={`take out: ${p.facts}`} aria-label={`take out picture ${i + 1}, ${p.facts}`} onClick={() => dropPick(p.key)}>
              <img src={p.url} alt="" draggable={false} />
              {p.app && <span className="tile-pick-cap tile-pick-shows">{p.app}</span>}
              {p.caption && <span className="tile-pick-cap tile-pick-shows">{p.caption}</span>}
              <span className="tile-pick-cap">{i + 1} · {secClock(p.at)} <X size={12} aria-hidden="true" /></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
