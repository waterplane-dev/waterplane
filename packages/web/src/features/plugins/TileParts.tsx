/**
 * The pieces the main-view tile and its enlarged sheet share: the picture (or the note in its place),
 * the status lines, the age and error sentences, and the refresh button. Pure drawing — the state is
 * `tileStore.ts`'s and the words are `tileLogic.ts`'s.
 */
import { RotateCw } from "lucide-react";
import type { PluginView } from "@waterplane/shared";
import { ago } from "../../format";
import { Button, Hint } from "../../kit";
import { errorWords, ageWords, toneClass, type TileState } from "./tileLogic";
import { refreshTile } from "./tileActions";

/** The latest picture, or the note (or the honest "nothing yet") in its place. `onTap` enlarges. */
export function TilePicture({ s, onTap, large }: { s: TileState; onTap?: () => void; large?: boolean }) {
  const inner = s.src
    ? <img src={s.src} alt="the plugin's latest picture" draggable={false} />
    : <span className="tile-note">{s.note ?? (s.inflight ? "Reading the picture…" : s.at === null ? "No picture yet." : "No picture.")}</span>;
  const cls = `tile-pic${large ? " large" : ""}`;
  // A raw button, not the kit's `.key`: this is a picture-sized tap target, not a key (its title says what it does).
  return onTap
    ? <button className={cls} title="enlarge the picture" onClick={onTap}>{inner}</button>
    : <div className={cls}>{inner}</div>;
}

export function TileLines({ s }: { s: TileState }) {
  return <>{s.lines.map((l, i) => <div key={i} className={toneClass(l.tone)}>{l.text}</div>)}</>;
}

/** "12s ago" (what is shown) and, after a failed refresh, the sentence saying so. `brief` (the repo
 *  card's narrow tile): the failure is one word beside the age, the sentence is in the enlarged view. */
export function TileAge({ s, now, brief }: { s: TileState; now: number; brief?: boolean }) {
  const err = errorWords(s, now, ago);
  if (brief) {
    return <div className="tile-age">{ageWords(s, now, ago)}{err && <span className="tile-warn"> · couldn't read, tap the picture</span>}</div>;
  }
  return (
    <>
      <div className="tile-age">{ageWords(s, now, ago)}</div>
      {err && <Hint tone="warn">{err}</Hint>}
    </>
  );
}

export function TileRefresh({ p, s }: { p: PluginView; s: TileState }) {
  return (
    <Button title={`refresh ${p.tile?.title ?? p.manifest.name}`} aria-label="refresh" onClick={() => void refreshTile(p.manifest.id)}>
      <RotateCw size={14} className={s.inflight ? "spin" : undefined} />
    </Button>
  );
}
