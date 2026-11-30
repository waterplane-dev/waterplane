/**
 * The plugins' picture tiles on a REPO'S CARD (plugin API 2.13, `api.tile`), in the empty left column of
 * its stats block under the pending lines. One compact tile per RUNNING plugin that registered one AND whose
 * `tile.repos` holds this repo (switched on on the repo's set-up page, `RepoSimulators.tsx`): the picture on
 * the left (tap enlarges), the title, the status lines and the age on the right, a refresh button, and a
 * small "auto · 2 s" tag while this phone's switch is on. Nothing is drawn for a repo it is off for. The
 * plugin ships no UI. The state is per plugin id, so one plugin on in several repos shares one picture.
 */
import { useEffect } from "react";
import type { PluginView } from "@waterplane/shared";
import { Tag } from "../../kit";
import { useNow } from "../../useNow";
import { useStore } from "../../sdk";
import { allPlugins, autoOn, tiles } from "./store";
import { TileAge, TileLines, TilePicture, TileRefresh } from "./TileParts";
import { EMPTY_TILE } from "./tileLogic";
import { mountTile, openTile } from "./tileActions";

/** The plugins with a tile to draw (running, and the host says it has one). */
export function tilePlugins(list: PluginView[] | null): PluginView[] {
  return (list ?? []).filter((p) => p.state === "active" && p.tile);
}

/** The tiles switched on for the repo whose main worktree is at `worktreePath`. */
export function tilesForRepo(list: PluginView[] | null, worktreePath: string): PluginView[] {
  return tilePlugins(list).filter((p) => p.tile?.repos?.includes(worktreePath));
}

export function RepoTiles({ worktreePath }: { worktreePath: string }) {
  const list = tilesForRepo(useStore(allPlugins), worktreePath);
  if (list.length === 0) return null;
  return <>{list.map((p) => <TileCard key={p.manifest.id} p={p} />)}</>;
}

function TileCard({ p }: { p: PluginView }) {
  const id = p.manifest.id;
  const s = useStore(tiles)[id] ?? EMPTY_TILE;
  const auto = !!useStore(autoOn)[id];
  const now = useNow(1000);
  useEffect(() => mountTile(id), [id]);
  return (
    <div className="tile-card in-repo" data-tile={id}>
      <TilePicture s={s} onTap={() => openTile(id)} />
      <div className="tile-body">
        <div className="tile-head">
          <b className="tile-title">{p.tile?.title}</b>
          {auto && <Tag title="this phone asks the desktop for a new picture every 2 s">auto · 2 s</Tag>}
          <TileRefresh p={p} s={s} />
        </div>
        <TileLines s={s} />
        <TileAge s={s} now={now} brief />
      </div>
    </div>
  );
}
