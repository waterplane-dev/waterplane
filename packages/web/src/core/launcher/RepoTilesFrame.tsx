/**
 * A repo card's plugin tiles (features/plugins `RepoTiles`: the simulators today, any plugin with a tile
 * tomorrow) as a frame a person can shorten, the way the launcher's top and the session header are
 * (`useDragCap`): drag the grip under it up to cut it, all the way to nothing, down to bring it back; a tap
 * on a shortened frame shows all of it. When cut, the strip scrolls inside its height; cut to less than one
 * tile's head, the grip says how many tiles it hides. One height for every card, per phone
 * (`LS.repoTilesH`) — the owner's asks, 2026-12-01: the tiles took most of the screen, then "allow me to
 * cover" all of them. No tiles, no frame and no grip.
 */
import type { ReactNode } from "react";
import { ChevronsDown } from "lucide-react";
import { LS } from "../../storage";
import { RepoTiles, useRepoTileCount } from "../../features/plugins";
import { useDragCap } from "../session/useDragCap";

/** One tile's head (its on/off switch) and the line above it: a cap below this shows no whole tile, so the grip counts them as hidden. */
const HEAD_PX = 49;

export function RepoTilesFrame({ worktreePath }: { worktreePath: string }): ReactNode {
  const n = useRepoTileCount(worktreePath);
  const { frame, cap, capped, cut, grip } = useDragCap({
    key: LS.repoTilesH,
    showAllEvent: "action:repoTiles.showAll", capEvent: "action:repoTiles.cap",
  });
  if (n === 0) return null;
  const tiles = n === 1 ? "1 plugin tile" : `${n} plugin tiles`;
  // A cap below one head would show a sliver of the first tile under a grip saying "hidden": it is drawn as 0.
  const hidden = cut && (cap ?? 0) < HEAD_PX;
  const words = hidden
    ? `${tiles} hidden — tap to show them, or drag down`
    : cut
      ? "plugin tiles shortened — tap to show all of them, or drag down for more"
      : "drag up to shorten or hide the plugin tiles on every repo card";
  return (
    <div className="repo-tiles-frame">
      {/* Hidden: invisible too, so its buttons leave the tab order and no screen reader reads them. */}
      <div ref={frame} className={`repo-tiles-box${capped ? " capped" : ""}${hidden ? " hidden" : ""}`}
        style={capped ? { maxHeight: `${hidden ? 0 : cap ?? 0}px` } : undefined}>
        <RepoTiles worktreePath={worktreePath} />
      </div>
      <div className={`sess-chrome-grip${cut ? " capped worded" : ""}`}
        role="separator" aria-orientation="horizontal" tabIndex={0}
        aria-label={words} title={words} {...grip}>
        {cut && <><ChevronsDown size={12} aria-hidden="true" /><span>{hidden ? `${tiles} hidden · tap to show` : "shortened · tap for all of it"}</span></>}
      </div>
    </div>
  );
}
