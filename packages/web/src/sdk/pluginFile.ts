/**
 * `pluginFileBytes(path)`: one file a plugin's desktop half offers (`api.offerFile` answers with the path), read into memory
 * for the sheet that asked: a sound to play, a picture to draw. Same token and origin gates as every `/api` call.
 *
 * Nothing is saved: a file the person wants to KEEP goes through `core().files.downloadArtifact`, the one download path.
 * The desktop deletes the offer once its last byte went out, so after a failure ask the plugin for a new path. Silent
 * (`bgFetch`): whoever asks shows the wait itself.
 */
import { bgFetch } from "../webapi/webapiFetch.ts";
import { readBodyFused } from "../webapi/webapiBody.ts";

/** The file, or why not as a sentence. Never rejects. */
export async function pluginFileBytes(path: string): Promise<Blob | { error: string }> {
  const m = /^\/api\/plugin-file\/([a-z0-9-]+)\/([\w-]+)$/.exec(path);
  if (!m) return { error: "That is not a file an extension offers." };
  try {
    const r = await bgFetch(`/api/plugin-file/${m[1]}/${m[2]}`, { cache: "no-store" }, 20_000);
    if (r.ok) return await readBodyFused(r, 15_000);
    const b = await r.json().catch(() => null) as { error?: unknown } | null;
    return { error: typeof b?.error === "string" ? b.error : `The desktop did not send it (${r.status}).` };
  } catch { return { error: "The connection to the desktop dropped before all of it was here." }; }
}
