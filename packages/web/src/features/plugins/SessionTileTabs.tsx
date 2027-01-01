/**
 * The simulators (any plugin tile, API 2.13) as TABS in a session's header, beside `[Claude | Remote desktop]`
 * (the owner's ask, 2026-12-05): a tile that is on for the session's repo AND open on this phone's repo card
 * gets a tab, and the tap opens the same enlarged view a tap on the picture on Home does (`openTile`). No ×:
 * the tab follows the tile's own switches (the repo's set-up page, the card's on/off), so folding the tile on
 * the card takes the tab down too.
 *
 * Icon only, like every tab beside a view (`PairTabsSeg`), and the icon must still tell two simulators apart,
 * so it IS the tile's latest picture when this phone has one (a watch face, a phone screen, round), else a
 * small badge with a short mark (`tileMarks`: initials, kept apart when two would match). The header never fetches a picture: it shows what the card already read.
 */
import type { PointerEvent } from "react";
import type { PluginView } from "@waterplane/shared";
import { useStore } from "../../sdk";
import { allPlugins, folded, tiles } from "./store";
import { tileFoldKey } from "./tileLogic";
export { tileMarks, tileRepoPath } from "./tileLogic";
import { tilesForRepo } from "./PluginTiles";
import { openTile } from "./tileActions";

/** The tiles with a header tab for a session whose repo's main worktree is `at` (on there, open on this phone). */
export function useSessionTiles(at: string | null): PluginView[] {
  const list = useStore(allPlugins);
  const fold = useStore(folded);
  if (!at) return [];
  return tilesForRepo(list, at).filter((p) => !fold[tileFoldKey(p.manifest.id, at)]);
}

/** `mark` is this tile's short name among the tabs shown (`tileMarks`), drawn while there is no picture. */
export function SessionTileTab({ p, mark, onPointerDown }: { p: PluginView; mark: string; onPointerDown?: (e: PointerEvent) => void }) {
  const id = p.manifest.id;
  const title = p.tile?.title ?? p.manifest.name;
  const src = useStore(tiles)[id]?.src ?? null;
  return (
    <button className="pair-tab pair-tile" role="tab" aria-selected="false" data-tile={id}
      onPointerDown={onPointerDown} aria-label={`open ${title}`} title={`open ${title} — the same view as its picture on Home`}
      onClick={() => openTile(id)}>
      {/* The face: the tile's latest picture as a round thumbnail, else a badge with its mark. */}
      {src
        ? <img className="pair-tile-pic" src={src} alt="" draggable={false} />
        : <span className="pair-tile-badge" aria-hidden="true">{mark}</span>}
    </button>
  );
}
