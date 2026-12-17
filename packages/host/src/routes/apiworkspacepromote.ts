/**
 * "Make it a repo" for a workspace topic (`workspacepromote.ts`, R-workspaces-005). The GET draws the
 * confirm: it says what would happen, or why not, and mints the one-shot token the POST must echo
 * from a browser's Origin (`confirmgate.ts`: the second tap on the sheet IS the consent, so a script
 * or an agent cannot move a person's folder). The POST re-derives everything. Never in `passive.ts`.
 */
import { PROMOTE_SCOPE, confirmGate, gateRefusal, promoteBind } from "../confirmgate.js";
import { discoverTargets, targetId } from "../repos.js";
import { promotePlan, promoteTopic } from "../workspacepromote.js";
import { json, readJson } from "./apiio.js";
import { route, type ApiEntry } from "./apitable.js";

export const WORKSPACE_PROMOTE_ROUTES: readonly ApiEntry[] = [
  route("GET", "/api/workspace/promote", async ({ res, url }, ctx) => {
    const workspace = url.searchParams.get("workspace") || "";
    const topic = url.searchParams.get("topic") || "";
    const name = url.searchParams.get("name") || undefined;
    const plan = promotePlan(ctx.root, workspace, topic, name, ctx.sessions.list().map((s) => s.cwd));
    if ("error" in plan) return json(res, { error: plan.error }, 400), true;
    json(res, { name: plan.name, git: plan.git, confirm: confirmGate.mint(PROMOTE_SCOPE, promoteBind(plan.ws, topic)) });
    return true;
  }),
  route("POST", "/api/workspace/promote", async ({ req, res }, ctx) => {
    const { workspace, topic, name, confirm } = await readJson(req);
    const ws = String(workspace || "");
    const t = String(topic || "");
    const plan = promotePlan(ctx.root, ws, t, name ? String(name) : undefined, ctx.sessions.list().map((s) => s.cwd));
    if ("error" in plan) return json(res, { error: plan.error }, 400), true;
    const why = gateRefusal(req, confirm, PROMOTE_SCOPE, promoteBind(plan.ws, t));
    if (why) return json(res, { error: `${why} — nothing was moved` }, 403), true;
    const r = await promoteTopic(ctx.root, ws, t, name ? String(name) : undefined, ctx.sessions.list().map((s) => s.cwd));
    // A refusal leaves the token good for the corrected retry; a move uses it up.
    if ("error" in r) return json(res, r, 400), true;
    confirmGate.consume(confirm);
    // Rescan now so the phone's next list already holds the new repo, and hand back its id to open.
    await discoverTargets(ctx.root).catch(() => []);
    json(res, { ...r, id: targetId(r.path) });
    return true;
  }),
];
