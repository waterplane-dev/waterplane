/**
 * The topic question of a fresh start at a WORKSPACE's own folder (R-workspaces-004: each topic is its
 * own folder, so two unrelated tasks never share one outbox). Called from ONE place: `useLaunch`'s
 * `askLaunchFirst`, which every start site goes through (`openRepo`, `openCwd`, `startSessionWithPrompt`);
 * a start site never calls this itself. Which starts ask is `launchPlan.workspaceToAsk`. Returns true
 * when it asked: `again` runs with the launch plus the chosen topic; `onCancel` is told if the question
 * is dismissed, so words the caller already took are given back.
 */
import { shownTitleIn, type LaunchOpts, type RepoTarget } from "@waterplane/shared";
import { askTopic } from "../../features/workspaces";
import { workspaceToAsk } from "./launchPlan.ts";
import { repoStartTitle } from "./startTitle.ts";

export function askTopicFirst(
  repos: readonly RepoTarget[], isShell: boolean, cwd: string, launch: LaunchOpts, skip: boolean,
  again: (withTopic: LaunchOpts) => void, onCancel?: () => void,
): boolean {
  const ws = workspaceToAsk(repos, cwd, launch, skip, isShell);
  if (!ws) return false;
  askTopic(ws.worktreePath, shownTitleIn(repos, repoStartTitle(ws)), (topic) => again({ ...launch, topic }), onCancel);
  return true;
}
