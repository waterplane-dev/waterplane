/**
 * A plugin's tile, read and acted on (plugin API 2.14–2.18), for `PluginRegistry`: one joined reading
 * (`readTile`), its history pulled from the plugin and filed (`pullTileHistory`), the recorder's tick,
 * the history listing, and a person's choice (`chooseTile`). Split out of `pluginregistry.ts` (its line
 * budget); the registry keeps thin methods that call these, so routes and tests are unchanged.
 */
import { PLUGIN_TILE_CHOOSE_TIMEOUT_MS, PLUGIN_TILE_HISTORY_BATCH_MAX, PLUGIN_TILE_HISTORY_PAGES_MAX, PLUGIN_TILE_TIMEOUT_MS } from "@waterplane/shared";
import type { PluginTileAnswer, PluginTileDef, PluginTileHistoryAnswer } from "@waterplane/shared";
import type { PluginEntry, PluginRegistry } from "./pluginregistry.js";
import { cleanTileHistoryFrames, cleanTileReading, cleanTileUsers, tileShows, tileUsedBy } from "./plugintile.js";
import { liveSessionOfProbes } from "./plugintoolkit/sessionof.js";

const msgOf = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 400);

/**
 * `POST /api/plugin-tile/<id>`: one reading of the plugin's tile, cleaned (`plugintile.ts`).
 * Unknown plugin / no tile ⇒ 404, switched off or not running ⇒ 403, each in words. Concurrent asks
 * JOIN one `read()`. A throw or a timeout is a sentence for the phone, never the plugin's status line.
 * A reading's `users` (2.15) leave as `usedBy` (`tileUsers`), never as pids. Since 2.18 an accepted
 * picture (the cleaned bytes; never one `cleanTileReading` refused) goes into the tile's history while
 * the tile is on for a repo, and the plugin's `history()` is pulled after it (not awaited here).
 */
export function readTile(reg: PluginRegistry, pluginId: string, timeoutMs: number = PLUGIN_TILE_TIMEOUT_MS): Promise<{ status: number; body: PluginTileAnswer }> {
  const e = reg.byId(pluginId);
  if (!e) return Promise.resolve({ status: 404, body: { ok: false, error: "no such plugin" } });
  if (e.state !== "active") return Promise.resolve({ status: 403, body: { ok: false, error: `${e.manifest.name} is ${e.state === "off" ? "turned off" : "not running"}` } });
  const def = e.tile;
  if (!def) return Promise.resolve({ status: 404, body: { ok: false, error: `${e.manifest.name} has no tile` } });
  if (!e.tileRead) {
    const name = e.manifest.name;
    const run = (async (): Promise<PluginTileAnswer> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const raw = await Promise.race([
          Promise.resolve().then(() => def.read()),
          new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`did not answer within ${Math.round(timeoutMs / 1000)} s`)), timeoutMs); }),
        ]);
        const now = Date.now();
        const body = cleanTileReading(raw, now, name, typeof def.choose === "function");
        // Only the reading of the tile still registered may say what can be chosen.
        if (e.tile === def) e.tileChoices = new Set(body.ok ? (body.choices ?? []).map((c) => c.id) : []);
        // 2.18: the picture into the tile's history — only while the tile is on for a repo.
        if (body.ok && body.frame && e.tile === def && reg.tileRepos(pluginId).length > 0) {
          const shows = tileShows(raw);
          reg.tileHistory.record(pluginId, {
            mime: body.frame.mime, bytes: Buffer.from(body.frame.data, "base64"), capturedAt: body.frame.capturedAt, seenAt: now,
            ...(shows ? { shows } : {}), ...(body.about ? { about: body.about } : {}),
          });
        }
        if (body.ok && e.tile === def) void pullTileHistory(reg, e, def);
        // 2.15: the pids it names become the sessions they run under — for the phone only, never a pid.
        const pids = body.ok ? cleanTileUsers(raw) : [];
        if (body.ok && pids.length) {
          const usedBy = await tileUsers(reg, pids);
          if (usedBy.length) body.usedBy = usedBy;
        }
        return body;
      } catch (err) {
        return { ok: false, error: `${name}: ${msgOf(err)}` };
      } finally { if (timer) clearTimeout(timer); }
    })();
    const joined = run.finally(() => { if (e.tileRead === joined) e.tileRead = undefined; });
    e.tileRead = joined;
  }
  return e.tileRead.then((body) => ({ status: 200, body }));
}

/**
 * The plugin's own frames (2.18, `PluginTileDef.history`): asked with the newest `capturedAt` already
 * taken from it, cleaned (`cleanTileHistoryFrames`), filed by time. Joined while one runs; a throw or a
 * timeout is skipped (no status line). Only while the tile is still `def` and on for a repo.
 */
function pullTileHistory(reg: PluginRegistry, e: PluginEntry, def: PluginTileDef, timeoutMs: number = PLUGIN_TILE_TIMEOUT_MS): Promise<void> {
  const pull = def.history;
  const id = e.manifest.id;
  if (typeof pull !== "function") return Promise.resolve();
  if (e.tileHistoryPull) return e.tileHistoryPull;
  const run = (async (): Promise<void> => {
    if (reg.tileRepos(id).length === 0) return;
    // A full batch means the plugin may hold more: ask again from its newest frame, at most
    // PLUGIN_TILE_HISTORY_PAGES_MAX times, so a plugin keeping every frame drains in one tick.
    for (let page = 0; page < PLUGIN_TILE_HISTORY_PAGES_MAX; page++) {
      const since = reg.tileHistory.pluginSince(id);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const raw = await Promise.race([
          Promise.resolve().then(() => pull.call(def, since)),
          new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), timeoutMs); }),
        ]);
        if (e.tile !== def || e.state !== "active" || reg.tileRepos(id).length === 0) return;
        const frames = cleanTileHistoryFrames(raw, since, Date.now());
        if (frames.length) await reg.tileHistory.recordBatch(id, frames.map((f) => ({ ...f, seenAt: f.capturedAt })), frames[frames.length - 1]!.capturedAt);
        if (!Array.isArray(raw) || raw.length < PLUGIN_TILE_HISTORY_BATCH_MAX || frames.length === 0) return;
      } catch { return; /* skipped: nothing kept, status unchanged */ } finally { if (timer) clearTimeout(timer); }
    }
  })();
  const joined = run.finally(() => { if (e.tileHistoryPull === joined) e.tileHistoryPull = undefined; });
  e.tileHistoryPull = joined;
  return joined;
}

/** One background tick (`tilerecorder.ts`): the `readTile` path (joins a read in flight), then the history pull. True = it had a picture. */
export async function tileTick(reg: PluginRegistry, pluginId: string): Promise<boolean> {
  const r = await readTile(reg, pluginId);
  const e = reg.byId(pluginId);
  if (e?.tileHistoryPull) await e.tileHistoryPull;
  return r.status === 200 && r.body.ok && !!r.body.frame;
}

/**
 * `GET /api/plugin-tile/<id>/history` (2.18): the tile's history, newest first, and whether the core
 * records it on its own now. Unknown plugin ⇒ 404 in words; a plugin that is off or broken still lists
 * what it kept (with `recording: null`).
 */
export function tileHistoryAnswer(reg: PluginRegistry, pluginId: string): { status: number; body: PluginTileHistoryAnswer } {
  const e = reg.byId(pluginId);
  if (!e) return { status: 404, body: { ok: false, error: "no such plugin" } };
  const every = reg.tileRecorder.everyMs;
  const recording = every > 0 && e.state === "active" && !!e.tile && reg.tileRepos(pluginId).length > 0 ? { everyMs: every } : null;
  return { status: 200, body: { ok: true, entries: reg.tileHistory.list(pluginId), recording } };
}

/**
 * A tile reading's `users` (2.15) as the live sessions they run under (`tileUsedBy`). Every probe
 * failure is no session, never a wrong one: tmux unlisted ⇒ none, `ps` failed ⇒ only pids that are a
 * pane's own process. Nothing goes back to the plugin.
 */
async function tileUsers(reg: PluginRegistry, pids: readonly number[]): Promise<ReturnType<typeof tileUsedBy>> {
  try {
    const sessions = reg.deps.sessions;
    const probes = await (reg.deps.tileProbes?.(pids) ?? liveSessionOfProbes(pids, () => sessions.ourPanes()));
    return tileUsedBy(pids, sessions.list(), probes.panes, probes.ppid);
  } catch {
    return [];
  }
}

/**
 * `POST /api/plugin-tile/<id>/choose` (2.14): a person tapped one of the tile's choices. `choose()` is
 * called ONLY with an id the plugin's last reading offered; an id it did not is checked against one
 * fresh reading first, and refused in words if still absent. A throw or `timeoutMs` of silence is a 502 with a
 * sentence. Same 404/403 as `readTile`; a tile without `choose` is 404. Nothing is kept by the core.
 */
export async function chooseTile(reg: PluginRegistry, pluginId: string, choice: string, timeoutMs: number = PLUGIN_TILE_CHOOSE_TIMEOUT_MS): Promise<{ status: number; body: { ok: true } | { error: string } }> {
  const e = reg.byId(pluginId);
  if (!e) return { status: 404, body: { error: "no such plugin" } };
  if (e.state !== "active") return { status: 403, body: { error: `${e.manifest.name} is ${e.state === "off" ? "turned off" : "not running"}` } };
  const def = e.tile;
  if (!def) return { status: 404, body: { error: `${e.manifest.name} has no tile` } };
  const choose = def.choose;
  if (typeof choose !== "function") return { status: 404, body: { error: `${e.manifest.name}'s tile offers no choice` } };
  if (!e.tileChoices?.has(choice)) {
    await readTile(reg, pluginId);
    if (e.tile !== def || !e.tileChoices?.has(choice)) return { status: 409, body: { error: `${e.manifest.name} no longer offers that choice` } };
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(() => choose.call(def, choice)),
      new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`did not answer within ${Math.round(timeoutMs / 1000)} s`)), timeoutMs); }),
    ]);
    return { status: 200, body: { ok: true } };
  } catch (err) {
    return { status: 502, body: { error: `${e.manifest.name}: ${msgOf(err)}` } };
  } finally { if (timer) clearTimeout(timer); }
}
