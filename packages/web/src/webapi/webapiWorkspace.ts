import type { PromoteResult, WorkspaceTopic } from "@waterplane/shared";
import { jgetBody, jpostAnswer } from "./webapiFetch";

/** What a host that predates the workspace routes is told (they never answer 404 themselves). */
const OLDER_HOST = "This desktop runs an older version that has no workspaces. Update it, then try again. Nothing was written.";

/** Workspaces: adding one, its topic folders, and "Make it a repo" for a topic. One slice of `api` (see api.ts). */
export const workspaceApi = {
  /** Make `path` (inside the code folder) a workspace; `git` "local" = history and undo on this desktop, never a remote. */
  addWorkspace: (path: string, git: "local" | "none", name?: string) =>
    jpostAnswer<{ path?: string; git?: boolean; error?: string }>("/api/workspace/add", { path, git, ...(name ? { name } : {}) }, OLDER_HOST),
  /** The topics of one workspace by absolute path, newest first; `outboxCount` is each topic's unread files. */
  workspaceTopics: (workspace: string) =>
    jgetBody<{ topics?: WorkspaceTopic[]; error?: string }>(`/api/workspace/topics?workspace=${encodeURIComponent(workspace)}`, undefined, undefined, OLDER_HOST),
  /** What "Make it a repo" would do for one topic, or why not (`error`); `confirm` is the one-shot token the move must echo. */
  promotePlan: (workspace: string, topic: string, name?: string) =>
    jgetBody<{ name?: string; git?: boolean; confirm?: string; error?: string }>(`/api/workspace/promote?workspace=${encodeURIComponent(workspace)}&topic=${encodeURIComponent(topic)}${name ? `&name=${encodeURIComponent(name)}` : ""}`, undefined, undefined, OLDER_HOST),
  /** Move the topic out of its workspace and make it a git repo (no remote); the host re-checks everything. */
  promoteTopic: (workspace: string, topic: string, name: string, confirm: string) =>
    jpostAnswer<PromoteResult>("/api/workspace/promote", { workspace, topic, name, confirm }, OLDER_HOST),
};
