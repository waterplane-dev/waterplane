/**
 * The plugins' picture tiles on a REPO'S CARD (plugin API 2.13, `api.tile`), a full-width strip under the
 * card's chips (the left column was too narrow: the tile pushed the chips down and cut its refresh off).
 * Each tile's head is a switch (this phone only): off folds it to that one line and fetches nothing. One compact tile per RUNNING plugin that registered one AND whose
 * `tile.repos` holds this repo (switched on on the repo's set-up page, `RepoSimulators.tsx`): the picture on
 * the left (tap enlarges), the title, the status lines, the "Used by" line naming the sessions using what it
 * shows (each a tap that opens it, 2.15) and the age on the right, an enlarge key and a refresh key in
 * the head (enlarge is the way to the plugin's buttons, picture or none), and a
 * small "auto · 2 s" tag while this phone's switch is on; above them, when the plugin offers 2 or more, a
 * one-line row picking which one it shows (`TileChoices`, 2.14). Nothing is drawn for a repo it is off for. The
 * plugin ships no UI. The state is per plugin id, so one plugin on in several repos shares one picture.
 */
import { useEffect } from "react";
import { Maximize2, MonitorSmartphone } from "lucide-react";
import type { PluginView } from "@waterplane/shared";
import { Button, Tag } from "../../kit";
import { useNow } from "../../useNow";
import { useStore } from "../../sdk";
import { allPlugins, autoOn, folded, tiles } from "./store";
import { TileAge, TileChooseError, TileChoices, TileLines, TileNoteLine, TilePicture, TileRefresh, TileUsedBy } from "./TileParts";
import { EMPTY_TILE, ageWords, errorWords, tileFoldKey, type TileState } from "./tileLogic";
import { ago } from "../../format";
import { mountTile, openTile, setTileFolded } from "./tileActions";

/** The plugins with a tile to draw (running, and the host says it has one). */
export function tilePlugins(list: PluginView[] | null): PluginView[] {
  return (list ?? []).filter((p) => p.state === "active" && p.tile);
}

/** The tiles switched on for the repo whose main worktree is at `worktreePath`. */
export function tilesForRepo(list: PluginView[] | null, worktreePath: string): PluginView[] {
  return tilePlugins(list).filter((p) => p.tile?.repos?.includes(worktreePath));
}

/** How many tiles the card of the repo at `worktreePath` draws (0 = no frame, no grip). */
export function useRepoTileCount(worktreePath: string): number {
  return tilesForRepo(useStore(allPlugins), worktreePath).length;
}

export function RepoTiles({ worktreePath }: { worktreePath: string }) {
  const list = tilesForRepo(useStore(allPlugins), worktreePath);
  if (list.length === 0) return null;
  return <div className="repo-tiles">{list.map((p) => <TileCard key={p.manifest.id} p={p} at={worktreePath} />)}</div>;
}

/** The tiles a person put on the start page's Sessions or Agents view (`tabTiles`, `agentTiles`): the same tile, for no
 *  repo in particular, so also one that is on for none. `view` keeps its fold apart from the repo cards'. */
export function ViewTiles({ ids, view }: { ids: readonly string[]; view: "sessions" | "agents" }) {
  const list = tilePlugins(useStore(allPlugins)).filter((p) => ids.includes(p.manifest.id));
  if (list.length === 0) return null;
  return <div className={`repo-tiles view-tiles in-${view}`}>{list.map((p) => <TileCard key={p.manifest.id} p={p} at={null} fold={`view:${view}`} />)}</div>;
}

/** `at`: the repo card's main worktree path, null on a view of the start page. */
function TileCard({ p, at, fold = at ?? "" }: { p: PluginView; at: string | null; fold?: string }) {
  const id = p.manifest.id;
  const open = !useStore(folded)[tileFoldKey(id, fold)];
  const title = p.tile?.title ?? p.manifest.name;
  return (
    <div className={`tile-card in-repo${open ? "" : " folded"}`} data-tile={id}>
      <div className="tile-head">
        {/* The switch IS the head (as a settings row's `.set-sw`): off folds the tile to this line and fetches nothing. */}
        <button className={`set-sw tile-toggle${open ? " on" : ""}`} aria-pressed={open}
          title={open ? `fold ${title} to one line on this phone (no pictures fetched)` : `show ${title}'s picture here`}
          onClick={() => setTileFolded(id, fold, open)}>
          <MonitorSmartphone size={14} className="set-ico" />
          <span className="tile-title">{title}</span>
          <span className="set-state">{open ? "on" : "off"}</span>
        </button>
        {/* Folded keeps the open and refresh keys' slot, so the on/off pill never moves under the thumb. */}
        {open ? <OpenHead p={p} at={at} /> : <span className="tile-refresh-slot" aria-hidden="true" />}
      </div>
      {open && <TileOpen p={p} at={at} />}
    </div>
  );
}

/**
 * The keys beside the switch, only on an open tile (only an open tile reads): enlarge it, then refresh.
 * The open key is there with or without a picture: a tile with none (nothing running) still has its buttons
 * (close, hold) in the enlarged view, and this is the one way to them.
 */
function OpenHead({ p, at }: { p: PluginView; at: string | null }) {
  const id = p.manifest.id;
  const s = useStore(tiles)[id] ?? EMPTY_TILE;
  return (
    <>
      <Button title={`enlarge ${p.tile?.title ?? p.manifest.name}, with its buttons`} aria-label="enlarge" onClick={() => openTile(id, at)}>
        <Maximize2 size={14} />
      </Button>
      <TileRefresh p={p} s={s} />
    </>
  );
}

/** What joins a picture-less tile's note line: its dim status lines, then the age (unless a failed read says it on its own line). */
function idleTail(s: TileState, now: number): string[] {
  const dim = s.lines.filter((l) => l.tone === "dim").map((l) => l.text);
  return errorWords(s, now, ago) ? dim : [...dim, ageWords(s, now, ago)];
}

function TileOpen({ p, at }: { p: PluginView; at: string | null }) {
  const id = p.manifest.id;
  const s = useStore(tiles)[id] ?? EMPTY_TILE;
  const auto = !!useStore(autoOn)[id];
  const now = useNow(1000);
  useEffect(() => mountTile(id), [id]);
  return (
    <>
      <div className="tile-row">
        {/* No picture (nothing running, not read yet): no empty box, the note is a line in the body. */}
        {s.src && <TilePicture s={s} onTap={() => openTile(id, at)} />}
        <div className="tile-body">
          <TileChoices p={p} s={s} />
          {/* No picture: the note, the dim lines and the age are ONE line ("The simulator is not running · 6s
              ago"), so a tile with nothing to show takes one line, not three. A failed read keeps its own line. */}
          {!s.src && <TileNoteLine s={s} tail={idleTail(s, now)} />}
          <TileLines s={s} skipDim={!s.src} />
          <TileUsedBy s={s} />
          {(s.src || errorWords(s, now, ago)) && <TileAge s={s} now={now} brief />}
          {auto && <Tag title="this phone asks the desktop for a new picture every 2 s">auto · 2 s</Tag>}
        </div>
      </div>
      <TileChooseError s={s} />
    </>
  );
}
