/**
 * The only things that ask the desktop for a tile, and the ONE writer of its stores (`store.ts`):
 * `tiles` — `refreshTile` (start, land, fail) and `chooseTile` (a pick); `autoOn` — `setTileAuto`; `enlarged` — `openTile`/`closeTile`.
 * `openTileUser` is a tap on a "Used by" name (2.15): it opens that session, and asks the desktop nothing.
 *
 * The latest picture lives in `tiles` and nowhere else: never IndexedDB, localStorage, the gallery or a
 * cache (it is a picture of a desktop's screen). `refreshTile` is asked by exactly four things — a tap
 * on refresh, a tile's first showing in an app run (`mountTile`), the auto switch while the tile or
 * the enlarged view is on screen and the page visible (`syncPoll`), and once after a tap on one of its
 * choices was taken (`chooseTile`). Never on a push or a reconnect.
 */
import { core } from "../../sdk";
import { api } from "../../api";
import { tabLabel } from "../../sessionTabs";
import { LS, lsSetJson } from "../../storage.ts";
import { autoOn, enlarged, enlargedAt, folded, tiles } from "./store";
import {
  TILE_AUTO_MS, failRead, landAnswer, landChoose, needsFirstRead, shouldPoll, startChoose, startRead, tileFoldKey, withAuto,
  type TileState,
} from "./tileLogic";

const OFFLINE = "no connection — the picture is read from the desktop.";

const out = new Map<string, Promise<void>>();
const readThisRun = new Set<string>();
const mounted = new Map<string, number>();
const timers = new Map<string, number>();
/** Tiles whose enlarged view shows a PAST picture (R-plugins-068): the 2 s loop waits for them. A latch nobody watches. */
const lookingBack = new Set<string>();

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
  const want = shouldPoll({ auto: !!autoOn.get()[id], visible: visible(), mounted: mounted.get(id) ?? 0, lookingBack: lookingBack.has(id) });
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

/** The enlarged view went back in time (true) or back to live (false): the auto loop pauses or resumes, nothing is read. */
export function setTileLookingBack(id: string, on: boolean): void {
  if (on) lookingBack.add(id); else lookingBack.delete(id);
  syncPoll(id);
}

export function setTileAuto(id: string, on: boolean): void {
  const next = withAuto(autoOn.get(), id, on);
  lsSetJson(LS.pluginTileAuto, next);
  autoOn.set(next);
  syncPoll(id);
}

/** Fold (one line, nothing fetched) or unfold one tile on one repo card (its path) or view (`view:<name>`), on this phone. */
export function setTileFolded(id: string, at: string, fold: boolean): void {
  const next = withAuto(folded.get(), tileFoldKey(id, at), fold);
  lsSetJson(LS.pluginTileFolded, next);
  folded.set(next);
}

/** `at`: the repo card it was opened from (main worktree path); none = a session's header tab, or a view of the start page. */
export function openTile(id: string, at: string | null = null): void {
  enlarged.set(id);
  enlargedAt.set(at);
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

/**
 * A person tapped one of the tile's choices (2.14): ask the desktop to show that one, then read once so
 * the picture follows. A refusal is said in words under the row (`chooseErrorWords`), and nothing is read.
 * Only a tap calls this — no agent path, no tool, nothing automatic.
 * One pick at a time per tile; a tap while one is out is dropped.
 */
export async function chooseTile(id: string, choice: string): Promise<void> {
  if (tiles.get()[id]?.choosing) return;
  if (core().conn.status !== "open") {
    put(id, (p) => landChoose(p, "no connection — the desktop switches it, so it needs the link."));
    return;
  }
  put(id, (p) => startChoose(p, choice));
  let error: string | null;
  try {
    const a = await api.pluginTileChoose(id, choice);
    error = "error" in a ? a.error : null;
  } catch {
    error = "the desktop did not answer.";
  }
  // Taken: the pick stays marked until a reading made AFTER it lands (one already out may predate it).
  if (error === null) { await out.get(id); await refreshTile(id); }
  put(id, (p) => landChoose(p, error));
}

/** The name `sessionId`'s tab wears on this phone (`tabLabel`, as the strip draws it), or null when this phone does not list it. */
export function tabNameOf(sessionId: string): string | null {
  const c = core();
  const s = c.world.sessions.find((x) => x.id === sessionId);
  return s ? tabLabel(s, c.world.sessionRepo(s)?.repoName ?? "") : null;
}

/**
 * A tap on a "Used by" name (2.15, R-plugins-054): that session's screen. From the enlarged view the
 * sheet closes first (a sheet closes only itself). A session this phone no longer lists is said, never
 * guessed at. A person's tap only.
 */
export function openTileUser(sessionId: string): void {
  const c = core();
  const s = c.world.sessions.find((x) => x.id === sessionId);
  if (!s) { c.say.toast("that session is no longer open"); return; }
  if (enlarged.get() !== null) closeTile();
  c.nav.attach(s);
}
