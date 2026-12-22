/**
 * The enlarged tile: the row picking which one it shows (2.14, when offered), the picture at full width, the lines,
 * the "Used by" line (2.15: the sessions using what it shows, each a tap that opens it), refresh, this phone's
 * "auto-update every 2 s" switch with its cost warning, and the tile's declared actions (the same `plugin.action` as in
 * Settings, answered the same way). An action with `confirm` (2.15) takes two taps, and its armed sentence also
 * names who is using what it would shut down. Under the picture, time travel through its past pictures (R-plugins-068,
 * `TileHistory.tsx`): looking back shows a past picture and pauses the auto loop; the lines and buttons stay live.
 * Under that, `TilePicks`: select pictures (live or past) and open them in the annotator (R-plugins-071).
 * Reached by tapping the picture on the main view; Back closes it.
 */
import { Radio } from "lucide-react";
import { actionIcon } from "./ActionIcon";
import { useEffect } from "react";
import { useStore } from "../../sdk";
import { SheetHead } from "../../Sheet";
import { Hint } from "../../kit";
import { useNow } from "../../useNow";
import { SetAction, SetSwitch, SetWarn } from "../../SettingsKit";
import { runPluginAction } from "./actions";
import { actionKey } from "./logic";
import { allPlugins, autoOn, enlarged, results, tiles } from "./store";
import { TileAge, TileChooseError, TileChoices, TileLines, TilePicture, TileRefresh, TileUsedBy } from "./TileParts";
import { AUTO_WARNING, EMPTY_TILE, actionConfirmWords, usedByNames } from "./tileLogic";
import { closeTile, mountTile, setTileAuto, tabNameOf } from "./tileActions";
import { TileLookBack, TileScrub, useTileHistory } from "./TileHistory";
import { canScrub, secClock } from "./tileHistoryLogic";
import { TilePicks } from "./TilePicks";
import type { ShownPicture } from "./tilePicksLogic";

export function TileSheet() {
  const id = useStore(enlarged);
  const p = useStore(allPlugins)?.find((x) => x.manifest.id === id);
  const s = useStore(tiles)[id ?? ""] ?? EMPTY_TILE;
  const autoMap = useStore(autoOn);
  const auto = id ? !!autoMap[id] : false;
  const res = useStore(results);
  const now = useNow(1000);
  useEffect(() => (id ? mountTile(id) : undefined), [id]);
  const shows = s.choices.find((c) => c.id === s.chosen)?.label ?? null;
  const h = useTileHistory(id ?? "", s.at, s.src, shows);
  // A tap on refresh or a pick means "show me that": the sheet leaves the past picture so the new reading is seen.
  const leavePast = h.viewing ? h.live : undefined;
  const title = p?.tile?.title ?? p?.manifest.name ?? "Tile";
  // By entry, not by the pixels: while a past picture is still loading the one before it is on screen.
  const shown: ShownPicture | null = h.viewing ? { kind: "past", entry: h.viewing }
    : s.src ? { kind: "live", src: s.src, capturedAt: s.capturedAt ?? s.at ?? Date.now(), shows, about: s.about, lines: s.lines } : null;
  return (
    <div className="sheet">
      <SheetHead title={title} onClose={closeTile}>
        {p?.tile && <TileRefresh p={p} s={s} onTap={leavePast} />}
      </SheetHead>
      {!p?.tile || !id ? (
        <Hint tone="warn">This tile is gone: the plugin is not running on the desktop right now.</Hint>
      ) : (
        <div className="form tile-sheet">
          <div className="tile-sheet-top">
            <TileChoices p={p} s={s} onTap={leavePast} />
            {/* Looking back: the last fetched past picture (the live one until the first lands); never dimmed by a pick. */}
            <TilePicture s={h.viewing ? { ...s, src: h.src ?? s.src, choosing: null } : s} large
              alt={h.viewing ? "a past picture of the tile" : undefined} short={canScrub(h.hist)}
              loading={h.loading && h.viewing ? `loading ${secClock(h.viewing.capturedAt)}` : null} />
            <TileScrub v={h} />
            <TilePicks id={id} title={title} shown={shown} />
            <TileLookBack v={h} auto={auto} now={now} />
            <TileChooseError s={s} />
            <TileLines s={s} />
            <TileUsedBy s={s} />
            {!h.viewing && <TileAge s={s} now={now} />}
          </div>
          <SetSwitch label="auto-update every 2 s" icon={Radio} on={auto} onChange={() => setTileAuto(id, !auto)}
            note="Off by default, and only on this phone.">
            <SetWarn tone="plain">{AUTO_WARNING}</SetWarn>
          </SetSwitch>
          {p.tile.actions.map((aid) => {
            const a = p.manifest.actions?.find((x) => x.id === aid);
            if (!a) return null;
            const r = res[actionKey(p.manifest.id, a.id)];
            const ask = a.confirm?.trim();
            return (
              <SetAction key={a.id} label={a.label} icon={actionIcon(a)} note={a.note} busy={r?.pending === true}
                confirm={ask ? actionConfirmWords(ask, usedByNames(s.usedBy, tabNameOf).map((u) => u.name)) : undefined}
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
