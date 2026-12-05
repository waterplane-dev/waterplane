/**
 * Boot recovery's tmux half, moved whole from `sessions.ts`: list the server's panes, adopt each one
 * with a `live/` record under this root, then retire the records whose pane is provably gone. The
 * tmux call and the ORDER (arm the orphan sweep FIRST, adopt, reclaim last) are behaviour. Slices
 * do not import each other, so the facade hands in `tmux.ts`'s `adoptOrPark` and `reclaimStaleLive`.
 */
import { execFileSync } from "node:child_process";
import type { LiveMeta, SessionCore } from "./core.js";
import { TMUX_PREFIX, TMUX_SERVER } from "./knobs.js";

export function rediscover(
  core: SessionCore,
  adopt: (meta: LiveMeta) => void,
  reclaim: (names: Set<string> | null) => void,
): void {
  // The orphan sweep is armed from HERE, not from `main.ts`, because its whole correctness rests
  // on being asked after this has run: an id is alive if it is in the session map OR in `live/`,
  // and both are settled below. The timer is deferred and unref'd, so boot never waits on it.
  core.armOrphanSweep();
  let out = "";
  try { out = execFileSync("tmux", ["-L", TMUX_SERVER, "ls", "-F", "#{session_name}"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); }
  catch { reclaim(null); return; } // no server ⇒ nothing to re-attach; after a reboot this is the usual answer
  const names = new Set(out.split("\n").map((s) => s.trim()).filter(Boolean)); for (const name of names) {
    if (!name.startsWith(TMUX_PREFIX)) continue;
    const id = name.slice(TMUX_PREFIX.length);
    if (core.sessions.has(id)) continue;
    // Only adopt a session we have a persisted live-record for under THIS root.
    // Every session we spawn writes one immediately (persistLive), so a real
    // session always has it; a `waterplane_*` pane with no record is not ours (a
    // leaked/foreign session sharing the socket) — skip it rather than
    // synthesizing metadata and adopting (and thereby persisting) it, which is
    // how test-stub sessions used to naturalize into the real UI.
    const meta = core.loadLive(id);
    if (!meta) continue;
    try { adopt(meta); } catch { /* skip a session we can't attach */ } // unknown backend ⇒ parked: `parked()`
  }
  reclaim(names); // a failed `ls` is never read as empty (above: null); after adoption, so map + parked are the `keep`
}
