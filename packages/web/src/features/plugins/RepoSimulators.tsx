/**
 * The "Simulators" section of a repo's set-up page: one switch per running plugin that has a picture tile,
 * ON when this repo's worktree path is in the tile's `repos`. Default off. The desktop keeps the switch for
 * every phone (`plugin-tile/<id>/repo`); a refusal is said under the row in words. Absent when no plugin has a
 * tile. Handed to the set-up page through the manifest's `repoSetupSections` (a feature never imports a feature).
 */
import { useState } from "react";
import { MonitorSmartphone } from "lucide-react";
import type { RepoTarget } from "@waterplane/shared";
import { SetNote, SetSwitch, SetWarn } from "../../SettingsKit";
import { useStore } from "../../sdk";
import { allPlugins } from "./store";
import { tilePlugins } from "./PluginTiles";
import { setTileRepo } from "./tileActions";

export function RepoSimulators({ repo }: { repo: RepoTarget }) {
  const list = tilePlugins(useStore(allPlugins));
  const [said, setSaid] = useState<Record<string, string>>({});
  if (list.length === 0) return null;
  const at = repo.worktreePath;
  const flip = async (id: string, on: boolean) => {
    const why = await setTileRepo(id, at, on);
    setSaid((s) => { const n = { ...s }; if (why) n[id] = why; else delete n[id]; return n; });
  };
  return (
    // The set-up page's own group label (`.section`, as its other groups), not a settings heading.
    <section data-group="repo-simulators">
      <div className="section">Simulators</div>
      {list.map((p) => {
        const id = p.manifest.id;
        const on = !!p.tile?.repos?.includes(at);
        return (
          <SetSwitch key={id} label={p.tile?.title ?? p.manifest.name} icon={MonitorSmartphone} on={on}
            onChange={() => void flip(id, !on)}>
            {said[id] && <SetWarn>{said[id]}</SetWarn>}
          </SetSwitch>
        );
      })}
      <SetNote>A switch takes effect at once, on every phone — not part of the set-up below.</SetNote>
    </section>
  );
}
