import type { PluginTileAnswer, PluginTileChoose, PluginTileRepoSet } from "@waterplane/shared";
import { nfetch } from "./webapiFetch";

/** Plugins' routes: README, asset files, the main-view tile. One slice of `api` (see api.ts). */
export const pluginsApi = {
  /** A plugin's README.md for the Plugins screen's About fold; a refusal is the host's own sentence. */
  pluginReadme: async (id: string): Promise<{ text: string } | { error: string }> => {
    const r = await nfetch(`/api/plugin-readme/${encodeURIComponent(id)}`, { cache: "no-store" }, 15_000);
    const b = await r.json().catch(() => ({})) as { text?: unknown; error?: unknown };
    return r.ok && typeof b.text === "string" ? { text: b.text } : { error: typeof b.error === "string" ? b.error : `the desktop did not send it (${r.status})` };
  },
  /** One file of an extension's `assets` folder (`GET /api/plugin/<id>/asset/<file>`), behind the
   *  same origin + token gates as every call here; the RESPONSE, so the caller can stream it with
   *  progress (`sdk/extAssets.ts`). The fuse covers the headers; the body is the caller's to time. */
  pluginAsset: (id: string, file: string, signal?: AbortSignal) =>
    nfetch(`/api/plugin/${encodeURIComponent(id)}/asset/${encodeURIComponent(file)}`, { signal, cache: "no-store" }, 30_000),
  /** A plugin's main-view tile (`api.tile`): one POST, one reading. Every failure is a sentence, never a throw
   *  from the host's answer; the caller keeps only the latest picture, in memory. */
  pluginTile: async (id: string): Promise<PluginTileAnswer> => {
    const r = await nfetch(`/api/plugin-tile/${encodeURIComponent(id)}`, { method: "POST" }, 20_000);
    const b = await r.json().catch(() => null) as { ok?: unknown; at?: unknown; lines?: unknown; error?: unknown } | null;
    if (r.ok && b && b.ok === true && typeof b.at === "number" && Array.isArray(b.lines)) return b as unknown as PluginTileAnswer;
    return { ok: false, error: typeof b?.error === "string" ? b.error : `the desktop did not send it (${r.status})` };
  },
  /** Switch a plugin's tile on or off for ONE repo's card (`PluginTileRepoSet`); the desktop keeps it for every phone and
   *  broadcasts `plugin.list`. A 404 is an older desktop; every refusal is a sentence. */
  pluginTileRepo: async (id: string, repo: string, on: boolean): Promise<{ ok: true; repos: string[] } | { error: string }> => {
    const body: PluginTileRepoSet = { repo, on };
    const r = await nfetch(`/api/plugin-tile/${encodeURIComponent(id)}/repo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, 15_000);
    if (r.status === 404) return { error: "this desktop runs an older version" };
    const b = await r.json().catch(() => null) as { ok?: unknown; repos?: unknown; error?: unknown } | null;
    if (r.ok && b && b.ok === true && Array.isArray(b.repos)) return { ok: true, repos: b.repos.filter((x): x is string => typeof x === "string") };
    return { error: typeof b?.error === "string" ? b.error : `the desktop did not answer (${r.status})` };
  },
  /** A person's tap on one of a tile's choices (`PluginTileChoose`, 2.14): which one it shows. A refusal is a sentence. */
  pluginTileChoose: async (id: string, choice: string): Promise<{ ok: true } | { error: string }> => {
    const body: PluginTileChoose = { choice };
    const r = await nfetch(`/api/plugin-tile/${encodeURIComponent(id)}/choose`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, 15_000);
    const b = await r.json().catch(() => null) as { ok?: unknown; error?: unknown } | null;
    if (r.ok && b && b.ok === true) return { ok: true };
    return { error: typeof b?.error === "string" ? b.error : r.status === 404 ? "this desktop runs an older version" : `the desktop did not answer (${r.status})` };
  },
};
