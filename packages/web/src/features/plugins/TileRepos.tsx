/**
 * Which repo cards a plugin's picture tile is on, drawn on the PLUGIN's own card (the plugin manager and
 * its settings): one line naming the repos it is on, each name a button that takes it off that card, and a
 * picker to put it on one more. The same switch as the repo's set-up page › Simulators (`RepoSimulators.tsx`),
 * seen from the plugin's side — both write `setTileRepo`, the desktop keeps it for every phone and pushes the
 * plugin list back, so the two agree. A kept path the desktop no longer lists as a repo is still named (by
 * its folder) so it can be taken off. Absent unless the plugin is running and has a tile.
 */
import { useState } from "react";
import { X } from "lucide-react";
import { isCodeRepo, repoShown } from "@waterplane/shared";
import type { PluginView } from "@waterplane/shared";
import { Button } from "../../kit";
import { useCore } from "../../sdk";
import { SetPick, SetWarn } from "../../SettingsKit";
import { setTileRepo } from "./tileActions";

export function TileRepos({ p }: { p: PluginView }) {
  const core = useCore();
  const [said, setSaid] = useState<string | null>(null);
  if (p.state !== "active" || !p.tile) return null;
  const id = p.manifest.id;
  const kept = p.tile.repos ?? [];
  const mains = core.world.repos.filter(isCodeRepo)
    .sort((a, b) => repoShown(a).localeCompare(repoShown(b)));
  const nameOf = (path: string) => {
    const r = mains.find((m) => m.worktreePath === path);
    return r ? repoShown(r) : path.split("/").filter(Boolean).pop() ?? path;
  };
  const rest = mains.filter((r) => !kept.includes(r.worktreePath));
  const flip = async (path: string, v: boolean) => setSaid(await setTileRepo(id, path, v));
  return (
    <>
      <div className="tile-repos">
        <span className="tile-repos-lead">{kept.length === 0 ? "On no repo card yet." : "On the cards of:"}</span>
        {kept.map((path) => (
          <Button key={path} title={`take the tile off ${nameOf(path)}'s card`} onClick={() => void flip(path, false)}>
            {nameOf(path)} <X size={12} />
          </Button>
        ))}
      </div>
      {rest.length > 0 && (
        <SetPick label="add a repo" control={
          <select value="" aria-label="show the tile on this repo's card" onChange={(e) => { if (e.target.value) void flip(e.target.value, true); }}>
            <option value="">pick…</option>
            {rest.map((r) => <option key={r.worktreePath} value={r.worktreePath}>{repoShown(r)}</option>)}
          </select>
        } />
      )}
      {said && <SetWarn>{said}</SetWarn>}
    </>
  );
}
