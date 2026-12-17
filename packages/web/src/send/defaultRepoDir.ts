import { isCodeRepo, type RepoTarget } from "@waterplane/shared";

/** The repo a send lands on when nothing names one: the first code repo, else any listed target
 *  (a workspace-only desktop still sends somewhere). A workspace never wins over a code repo. */
export function defaultRepoDir(repos: readonly RepoTarget[]): string {
  return (repos.find(isCodeRepo) ?? repos[0])?.worktreePath ?? "";
}
