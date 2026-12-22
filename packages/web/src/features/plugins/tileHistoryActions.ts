/**
 * The only things that ask the desktop for a tile's PAST (R-plugins-068): the list (`loadTileHistory`) and one
 * picture's bytes (`historyPicture`, `prefetchPictures`). Writes no store: the list lives in the enlarged view's
 * own state, the pictures in a small in-memory LRU of object URLs (`HISTORY_CACHE_MAX`), each revoked when it is
 * pushed out. Never IndexedDB, localStorage, the gallery or a cache on disk (they are pictures of a desktop's screen).
 * Every failure is a sentence, never a throw.
 */
import type { PluginTileHistoryAnswer } from "@waterplane/shared";
import { core } from "../../sdk";
import { api } from "../../api";
import { HISTORY_CACHE_MAX, cleanHistory, createLru } from "./tileHistoryLogic";

const revoke = (url: string): void => { try { URL.revokeObjectURL(url); } catch { /* not ours to fail on */ } };
const pictures = createLru<{ src: string; blob: Blob }>(HISTORY_CACHE_MAX, (p) => revoke(p.src));
const out = new Map<string, Promise<{ src: string; blob: Blob } | { error: string }>>();
const key = (id: string, entryId: string): string => `${id}/${entryId}`;

/** The tile's history as the desktop lists it now (newest first), cleaned; a refusal or no link is a sentence. */
export async function loadTileHistory(id: string): Promise<PluginTileHistoryAnswer> {
  if (core().conn.status !== "open") return { ok: false, error: "no connection — the past pictures are on the desktop." };
  try {
    return cleanHistory(await api.pluginTileHistory(id));
  } catch {
    return { ok: false, error: "the desktop did not answer." };
  }
}

/** A picture already fetched, without asking anybody; null = not in memory. */
export function cachedPicture(id: string, entryId: string): string | null {
  return pictures.get(key(id, entryId))?.src ?? null;
}

/** One past picture as an object URL (from memory when it is there). One fetch per picture at a time. */
export function historyPicture(id: string, entryId: string): Promise<{ src: string; blob: Blob } | { error: string }> {
  const k = key(id, entryId);
  const have = pictures.get(k);
  if (have) return Promise.resolve(have);
  const held = out.get(k);
  if (held) return held;
  if (core().conn.status !== "open") return Promise.resolve({ error: "no connection — the past pictures are on the desktop." });
  const p = api.pluginTileHistoryFrame(id, entryId).then(
    (b): { src: string; blob: Blob } | { error: string } => {
      if (!(b instanceof Blob)) return { error: b.error };
      const src = URL.createObjectURL(b);
      const got = { src, blob: b };
      pictures.set(k, got);
      return got;
    },
    () => ({ error: "the desktop did not answer." }),
  ).finally(() => out.delete(k));
  out.set(k, p);
  return p;
}

/** One past picture's bytes, for a copy that outlives the cache (a selected picture, `tilePickActions.ts`). */
export async function historyBlob(id: string, entryId: string): Promise<Blob | { error: string }> {
  const r = await historyPicture(id, entryId);
  return "blob" in r ? r.blob : r;
}

/** Fetch ahead (the neighbours of the shown one), quietly: a failure here is said only if the person steps onto it. */
export function prefetchPictures(id: string, entryIds: readonly string[]): void {
  for (const e of entryIds) if (!pictures.has(key(id, e))) void historyPicture(id, e);
}
