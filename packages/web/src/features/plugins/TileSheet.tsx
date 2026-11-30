/**
 * The enlarged tile: the picture at full width, the lines, refresh, this phone's "auto-update every
 * 2 s" switch with its cost warning, and the tile's declared actions (the same `plugin.action` as in
 * Settings, answered the same way). Reached by tapping the picture on the main view; Back closes it.
 */
import { Play, Radio } from "lucide-react";
import { useEffect } from "react";
import { useStore } from "../../sdk";
import { SheetHead } from "../../Sheet";
import { Hint } from "../../kit";
import { useNow } from "../../useNow";
import { SetAction, SetSwitch, SetWarn } from "../../SettingsKit";
import { runPluginAction } from "./actions";
import { actionKey } from "./logic";
import { allPlugins, autoOn, enlarged, results, tiles } from "./store";
import { TileAge, TileLines, TilePicture, TileRefresh } from "./TileParts";
import { AUTO_WARNING, EMPTY_TILE } from "./tileLogic";
import { closeTile, mountTile, setTileAuto } from "./tileActions";

export function TileSheet() {
  const id = useStore(enlarged);
  const p = useStore(allPlugins)?.find((x) => x.manifest.id === id);
  const s = useStore(tiles)[id ?? ""] ?? EMPTY_TILE;
  const autoMap = useStore(autoOn);
  const auto = id ? !!autoMap[id] : false;
  const res = useStore(results);
  const now = useNow(1000);
  useEffect(() => (id ? mountTile(id) : undefined), [id]);
  const title = p?.tile?.title ?? p?.manifest.name ?? "Tile";
  return (
    <div className="sheet">
      <SheetHead title={title} onClose={closeTile}>
        {p?.tile && <TileRefresh p={p} s={s} />}
      </SheetHead>
      {!p?.tile || !id ? (
        <Hint tone="warn">This tile is gone: the plugin is not running on the desktop right now.</Hint>
      ) : (
        <div className="form tile-sheet">
          <div className="tile-sheet-top">
            <TilePicture s={s} large />
            <TileLines s={s} />
            <TileAge s={s} now={now} />
          </div>
          <SetSwitch label="auto-update every 2 s" icon={Radio} on={auto} onChange={() => setTileAuto(id, !auto)}
            note="Off by default, and only on this phone.">
            <SetWarn tone="plain">{AUTO_WARNING}</SetWarn>
          </SetSwitch>
          {p.tile.actions.map((aid) => {
            const a = p.manifest.actions?.find((x) => x.id === aid);
            if (!a) return null;
            const r = res[actionKey(p.manifest.id, a.id)];
            return (
              <SetAction key={a.id} label={a.label} icon={Play} note={a.note} busy={r?.pending === true}
                onClick={() => runPluginAction(p.manifest.id, a.id)}>
                {r && !r.pending && <SetWarn tone={r.ok ? "plain" : "bad"}>{r.message}</SetWarn>}
              </SetAction>
            );
          })}
        </div>
      )}
    </div>
  );
}
