/**
 * The only things that ask the desktop for a tile, and the ONE writer of its stores (`store.ts`):
 * `tiles` — `refreshTile` (start, land, fail); `autoOn` — `setTileAuto`; `enlarged` — `openTile`/`closeTile`.
 *
 * The latest picture lives in `tiles` and nowhere else: never IndexedDB, localStorage, the gallery or a
 * cache (it is a picture of a desktop's screen). `refreshTile` is asked by exactly three things — a tap
 * on refresh, a tile's first showing in an app run (`mountTile`), and the auto switch while the tile or
 * the enlarged view is on screen and the page visible (`syncPoll`). Never on a push or a reconnect.
 */
import { core } from "../../sdk";
import { api } from "../../api";
import { LS, lsSetJson } from "../../storage.ts";
import { autoOn, enlarged, tiles } from "./store";
import {
  TILE_AUTO_MS, failRead, landAnswer, needsFirstRead, shouldPoll, startRead, withAuto,
  type TileState,
} from "./tileLogic";

const OFFLINE = "no connection — the picture is read from the desktop.";

const out = new Map<string, Promise<void>>();
const readThisRun = new Set<string>();
const mounted = new Map<string, number>();
const timers = new Map<string, number>();

function put(id: string, f: (prev: TileState | undefined) => TileState): void {
  const cur = tiles.get();
  tiles.set({ ...cur, [id]: f(cur[id]) });
}

/** Ask the desktop for one reading. A read already out is the answer (never two at once). */
export function refreshTile(id: string): Promise<void> {
  const held = out.get(id);
  if (held) return held;
  readThisRun.add(id);
  if (core().conn.status !== "open") {
    put(id, (p) => failRead(p, OFFLINE));
    return Promise.resolve();
  }
  put(id, startRead);
  const p = api.pluginTile(id).then(
    (a) => put(id, (prev) => landAnswer(prev, a)),
    () => put(id, (prev) => failRead(prev, "the desktop did not answer.")),
  ).finally(() => { out.delete(id); syncPoll(id); });
  out.set(id, p);
  return p;
}

const visible = (): boolean => typeof document === "undefined" || document.visibilityState !== "hidden";

/** Start or stop the 2 s loop for one plugin from the one decision (`shouldPoll`). The next ask is
 *  scheduled when the previous answer has landed, so two never overlap. */
function syncPoll(id: string): void {
  const want = shouldPoll({ auto: !!autoOn.get()[id], visible: visible(), mounted: mounted.get(id) ?? 0 });
  const t = timers.get(id);
  if (!want) {
    if (t !== undefined) { clearTimeout(t); timers.delete(id); }
    return;
  }
  if (t !== undefined || out.has(id)) return; // already waiting, or a read is out (its landing calls us again)
  timers.set(id, window.setTimeout(() => { timers.delete(id); void refreshTile(id); }, TILE_AUTO_MS));
}

function onVisibility(): void {
  for (const id of mounted.keys()) syncPoll(id);
}

// One listener for the whole run: it only re-decides each mounted tile's loop (`syncPoll`).
if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);

/** A tile (or the enlarged view) is on screen: the first showing reads once per app run; the loop runs while the switch is on. Returns the unmount. */
export function mountTile(id: string): () => void {
  mounted.set(id, (mounted.get(id) ?? 0) + 1);
  if (needsFirstRead(readThisRun.has(id), tiles.get()[id])) void refreshTile(id);
  else syncPoll(id);
  return () => {
    const n = (mounted.get(id) ?? 1) - 1;
    if (n <= 0) mounted.delete(id); else mounted.set(id, n);
    syncPoll(id);
  };
}

export function setTileAuto(id: string, on: boolean): void {
  const next = withAuto(autoOn.get(), id, on);
  lsSetJson(LS.pluginTileAuto, next);
  autoOn.set(next);
  syncPoll(id);
}

export function openTile(id: string): void {
  enlarged.set(id);
  core().nav.open("pluginTile");
}

export function closeTile(): void {
  core().nav.close("pluginTile");
  enlarged.set(null);
}

/**
 * Switch one plugin's tile on or off for ONE repo's card (the repo's set-up page → Simulators). The desktop keeps
 * it for every phone and answers by broadcasting `plugin.list`, which is what moves `allPlugins` (its one writer
 * is the manifest's handler, never this). Resolves to a sentence when it did not take, else null.
 */
export async function setTileRepo(id: string, repo: string, on: boolean): Promise<string | null> {
  if (core().conn.status !== "open") return OFFLINE_SWITCH;
  try {
    const a = await api.pluginTileRepo(id, repo, on);
    return "error" in a ? a.error : null;
  } catch {
    return "the desktop did not answer.";
  }
}

const OFFLINE_SWITCH = "no connection — the desktop keeps this switch, so it needs the link.";
