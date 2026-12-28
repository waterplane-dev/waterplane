/**
 * Dictation setup (`dictatesetup.ts`): POST starts ONE job on a person's tap,
 * GET reads it. The model choice beside it: GET lists, POST keeps a choice. Not on the passive allowlist (`passive.ts` default-denies): a
 * kids' device installs nothing. Side-effecting ⇒ POST only; a refusal is a 409
 * with a sentence and starts nothing.
 */
import { json, readBody } from "./apiio.js";
import { route, type ApiEntry } from "./apitable.js";
import { chooseDictateModel, dictateModels, dictateSetupState, startDictateSetup } from "../dictatesetup.js";

export const DICTATE_ROUTES: readonly ApiEntry[] = [
  route("GET", "/api/host/dictate/setup", async ({ res }) => {
    json(res, dictateSetupState());
    return true;
  }),
  // Body `{model: id}` → 202 `{ok:true}`, or 409 `{ok:false, error}`.
  route("POST", "/api/host/dictate/setup", async ({ req, res }) => {
    let body: { model?: unknown } | null = {};
    try { body = JSON.parse((await readBody(req, 4096)).toString("utf8") || "{}"); } catch { /* refused below */ }
    const r = startDictateSetup(body?.model);
    json(res, r.ok ? { ok: true } : { ok: false, error: r.error }, r.ok ? 202 : 409);
    return true;
  }),
  // The models dictation can use now, or 409 `{error}` when this desktop cannot dictate.
  route("GET", "/api/host/dictate/models", async ({ res }) => {
    const r = await dictateModels();
    json(res, r, "error" in r ? 409 : 200);
    return true;
  }),
  // Body `{model: id | null}` (null = automatic) → the new list, or 409 `{ok:false, error}`.
  route("POST", "/api/host/dictate/models", async ({ req, res }) => {
    let body: { model?: unknown } | null = {};
    try { body = JSON.parse((await readBody(req, 4096)).toString("utf8") || "{}"); } catch { /* refused below */ }
    const r = await chooseDictateModel(body?.model);
    json(res, r.ok ? r.models : { ok: false, error: r.error }, r.ok ? 200 : 409);
    return true;
  }),
];
