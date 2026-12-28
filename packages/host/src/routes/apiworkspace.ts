/**
 * The workspace route (`workspace.ts`, R-workspaces-001/003): an existing folder becomes a workspace,
 * with `git: "local"` (a local-only git folder, never a remote) or `"none"` (the person's own folder,
 * no git feature). The list of workspaces is the existing target list (`GET /api/repos`, `kind`).
 * A write, so NOT in `passive.ts`: a passive (kids') token is refused it by default.
 */
import { countOutboxByTopic } from "../files.js";
import { workspaceIn } from "../workspace.js";
import { createWorkspace } from "../workspacemake.js";
import { createTopic, listTopics } from "../workspacetopic.js";
import { json, readJson } from "./apiio.js";
import { route, type ApiEntry } from "./apitable.js";

export const WORKSPACE_ROUTES: readonly ApiEntry[] = [
  route("POST", "/api/workspace/add", async ({ req, res }, ctx) => {
    const { path, git, name } = await readJson(req);
    if (git !== "local" && git !== "none") return json(res, { error: "git must be \"local\" or \"none\"" }, 400), true;
    const r = await createWorkspace(ctx.root, String(path || ""), { git, name: name ? String(name) : undefined });
    json(res, r, "error" in r ? 400 : 200);
    return true;
  }),
  // The topics of a workspace (R-workspaces-004), each with its own unread outbox count. A read, but
  // not in `passive.ts`: a passive token is refused it by default.
  route("GET", "/api/workspace/topics", async ({ res, url }, ctx) => {
    const ws = workspaceIn(ctx.root, url.searchParams.get("workspace") || "");
    if (!ws) return json(res, { error: "That is not a workspace." }, 400), true;
    const unread = countOutboxByTopic(ws);
    json(res, { topics: listTopics(ws).map((t) => ({ ...t, outboxCount: unread.get(t.name) ?? 0 })) });
    return true;
  }),
  // A NEW topic folder, named by the deterministic slug of what was typed (never a model). The launch
  // path makes its own through `LaunchOpts.topic`; this is for a person who names it before launching.
  route("POST", "/api/workspace/topic", async ({ req, res }, ctx) => {
    const { workspace, name } = await readJson(req);
    const ws = workspaceIn(ctx.root, String(workspace || ""));
    if (!ws) return json(res, { error: "That is not a workspace." }, 400), true;
    const r = createTopic(ws, String(name ?? ""));
    json(res, r, "error" in r ? 400 : 200);
    return true;
  }),
];
