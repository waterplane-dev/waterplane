/**
 * The picker's pure half — which rows, in what order and under what name — so `RepoPicker.test.mjs`
 * can pin it under node (the picker itself is TSX). Workspaces come first and are named as what they
 * are (R-workspaces-002): the send screen never calls one a repo.
 */
import type { RepoTarget } from "@waterplane/shared";
import { branchLabel, isWorkspaceTarget, repoBranchLabel, repoShown, withShownName } from "@waterplane/shared";

/** Primaries, plus any worktree that is currently picked (never hide a choice). */
export function visibleRepos(repos: RepoTarget[], withWorktrees: boolean, keep: readonly string[] = []): RepoTarget[] {
  if (withWorktrees) return repos;
  const keepSet = new Set(keep);
  return repos.filter((r) => r.isPrimary || keepSet.has(r.worktreePath));
}

/** Workspaces first (R-workspaces-002), each side in the order it arrived; `repos` itself when it holds none. */
const workspacesFirst = (repos: RepoTarget[]): RepoTarget[] =>
  repos.some(isWorkspaceTarget) ? [...repos.filter(isWorkspaceTarget), ...repos.filter((r) => !isWorkspaceTarget(r))] : repos;

/** What a target is called: "workspace" for one, else "repo" (R-workspaces-002 — the send screen never calls a workspace a repo). */
export function targetNoun(repos: readonly RepoTarget[], path: string | null | undefined): "workspace" | "repo" {
  return isWorkspaceTarget(repos.find((r) => r.worktreePath === path)) ? "workspace" : "repo";
}

/**
 * The places a SWEEP (Fan out, "several repos", one at a time) can name: repos, never a workspace.
 * A workspace's fresh session starts in a topic folder the person names (R-workspaces-004), and a
 * durable `fanout.run` / backlog item carries a folder, not a topic. A workspace in a sweep would start at its
 * root and mix its files with every other task. `keep` stays listed (an answer already given is never hidden).
 */
export const sweepRepos = (repos: RepoTarget[], keep: readonly string[] = []): RepoTarget[] =>
  repos.some(isWorkspaceTarget) ? repos.filter((r) => !isWorkspaceTarget(r) || keep.includes(r.worktreePath)) : repos;

/** `dirs` without the workspace folders: what the "several repos" choice starts from when the words came from one. */
export const sweepDirs = (repos: readonly RepoTarget[], dirs: readonly string[]): string[] =>
  dirs.filter((d) => !isWorkspaceTarget(repos.find((r) => r.worktreePath === d)));

/** `home` first, then workspaces, everything else in the order it arrived. */
export function orderRepos(repos: RepoTarget[], home?: string | null): RepoTarget[] {
  repos = workspacesFirst(repos);
  if (!home) return repos;
  const at = repos.findIndex((r) => r.worktreePath === home);
  if (at < 0) return repos;
  const homeRepo = repos[at];
  if (!homeRepo) return repos;
  return [homeRepo, ...repos.slice(0, at), ...repos.slice(at + 1)];
}

/** The title a repo row carries: its name, or its branch when it is a worktree. */
export const repoTitle = (r: RepoTarget) => (r.isPrimary ? repoShown(r) : r.branch);
/** The line under it — the other half of the same two facts, or nothing when
 *  the branch is the ordinary one (`shared/naming.ts`'s `branchLabel`). */
export const repoBranchLine = (r: RepoTarget) => (isWorkspaceTarget(r) ? "workspace" : r.isPrimary ? (branchLabel(r) ?? "") : `worktree · ${repoShown(r)}`);
/** The `<option>` label: both facts on one line, since a select has one. */
export const repoOptionLabel = (r: RepoTarget) => (isWorkspaceTarget(r) ? `${repoShown(r)} · workspace` : repoBranchLabel(withShownName(r)));

