/**
 * Which catalog lines a session's target can use (R-workspaces-002). A workspace is not a code repo:
 * it has no Changes view of a project and no build commands, so those lines are ABSENT there (a
 * line that cannot work is not drawn, never dimmed). Pure, so a node test pins it.
 */
import { isWorkspaceTarget, type RepoTarget } from "@waterplane/shared";

/** Toolbar ids that are about a code repo and nothing else. */
const REPO_ONLY: ReadonlySet<string> = new Set(["diff", "build"]);

export function toolbarItemFitsTarget(id: string, target: Pick<RepoTarget, "kind"> | null | undefined): boolean {
  return !(REPO_ONLY.has(id) && isWorkspaceTarget(target));
}
