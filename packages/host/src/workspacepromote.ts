/**
 * "Make it a repo" (R-workspaces-005): a topic that grew into a project leaves its workspace and
 * becomes a git repo of its own, beside the workspace under the same root.
 *
 * It is a RENAME inside one root, never a copy: every containment guard stays what it was
 * (`inRoot` is realpath-resolved on both sides), and a rename across volumes is refused in words
 * rather than falling back to a copy that could leave two half folders. The order is chosen so
 * a failure never loses files: the folder moves first (nothing else has changed yet when that
 * fails); only then does the workspace's own history drop it (`git rm --cached` + one commit, so the
 * workspace's earlier commits keep every file the topic ever had); then the new repo is made.
 * Nothing here pushes or creates a remote — the next step the receipt names is `git remote add`.
 *
 * `promotePlan` is the read the sheet draws (refusals included); `promoteTopic` re-derives all of it,
 * because a plan is never trusted.
 */
import { existsSync, lstatSync, renameSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { BRAND, folderNameRefusal } from "@waterplane/shared";
import { inRoots, realResolve } from "./paths.js";
import { ensureGitignoreLines, firstCommit, initFolder } from "./scaffold.js";
import { workspaceGit, workspaceIn, WORKSPACE_STATE } from "./workspace.js";
import { releaseTopicInbox } from "./workspacetopic.js";
import { gitIn, hasRemote, leftOut, withWorkspaceGit } from "./workspacegit.js";

export interface PromotePlan {
  /** The workspace folder (absolute, as resolved). */
  ws: string;
  /** The topic folder it would move. */
  from: string;
  /** Where the new repo would be, when `name` is accepted. */
  to: string;
  name: string;
  /** The workspace keeps a local history, so the move is committed there. */
  git: boolean;
}

export interface PromoteReceipt {
  /** The new repo's folder. */
  path: string;
  name: string;
  /** The workspace's history still holds the topic's files (null: the workspace has no git). */
  keptInWorkspaceHistory: boolean;
  /** Seen in the receipt, not a failure. */
  warning?: string;
}

const inside = (child: string, parent: string): boolean => child === parent || child.startsWith(parent + sep);

/**
 * What a promote of `topic` would do, or the sentence that says why not. `liveCwds` are the working
 * folders of the sessions that exist right now (any state): one inside the topic blocks the move.
 */
export function promotePlan(
  root: string, workspace: string, topic: string, name: string | undefined, liveCwds: readonly string[],
): PromotePlan | { error: string } {
  const ws = workspaceIn(root, workspace);
  if (!ws) return { error: "That is not a workspace." };
  const badTopic = folderNameRefusal(topic ?? "", "topic");
  if (badTopic) return { error: badTopic };
  const from = join(ws, topic);
  let st;
  try { st = lstatSync(from); } catch { return { error: `There is no topic called ${topic} in this workspace.` }; }
  // A link is refused whole: moving it would move the link, and following it would move someone else's folder.
  if (st.isSymbolicLink() || !st.isDirectory()) return { error: `${topic} is not a plain folder, so it is not a topic.` };
  if (dirname(realResolve(from)) !== realResolve(ws)) return { error: `${topic} is not a direct folder of the workspace.` };
  if (existsSync(join(from, ".git"))) return { error: `${topic} is already a git repo, so there is nothing to turn into one.` };
  const real = realResolve(from);
  const busy = liveCwds.find((c) => inside(realResolve(c), real));
  if (busy) return { error: `A session is still open in ${topic}. Close it first, then make it a repo.` };
  const chosen = (name ?? topic).trim();
  const bad = folderNameRefusal(chosen, "repo name");
  if (bad) return { error: bad };
  const parent = dirname(ws);
  const to = join(parent, chosen);
  // The new repo sits in a configured root, found the same way a workspace is (realpath on both sides).
  if (!inRoots(root, to)) return { error: `That folder is outside the folders ${BRAND.slug} works in.` };
  if (existsSync(to) || lstatLinkExists(to)) return { error: `There is already a folder called ${chosen} beside the workspace. Pick another name.` };
  return { ws, from, to, name: chosen, git: workspaceGit(ws) };
}

/** `existsSync` follows links; a dangling link in the way still blocks the rename. */
function lstatLinkExists(p: string): boolean {
  try { lstatSync(p); return true; } catch { return false; }
}

const GITIGNORE = [`${WORKSPACE_STATE}/outbox/`, `${WORKSPACE_STATE}/inbox/`];

/** Move `topic` out of `workspace` and make it a repo. A refusal is a sentence and changes nothing. */
export async function promoteTopic(
  root: string, workspace: string, topic: string, name: string | undefined, liveCwds: readonly string[],
): Promise<PromoteReceipt | { error: string }> {
  const plan = promotePlan(root, workspace, topic, name, liveCwds);
  if ("error" in plan) return plan;
  try {
    renameSync(plan.from, plan.to);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EXDEV") return { error: `${plan.name} would be on another disk than the workspace, and a move across disks is never done here. Nothing was changed.` };
    return { error: `Could not move the folder: ${(err as Error).message}. Nothing was changed.` };
  }
  releaseTopicInbox(plan.to); // the topic's inbox was a link into the workspace's; as a repo it keeps its own
  let warning: string | undefined;
  if (plan.git) {
    // The workspace stops tracking the folder; its earlier commits keep every file. One git writer at a
    // time in that workspace (`withWorkspaceGit`): a session ending in another topic commits there too.
    // The same rule as the session-end commit: a workspace with a remote is the person's own, never ours to commit in.
    try {
      await withWorkspaceGit(plan.ws, async () => {
        if (await hasRemote(plan.ws)) { warning = "The workspace has a git remote, so its history was left alone."; return; }
        await gitIn(plan.ws, "rm", "-r", "--cached", "--ignore-unmatch", "-q", "--", topic);
        const changed = await gitIn(plan.ws, "diff", "--cached", "--quiet", "--", topic).then(() => false, () => true);
        if (changed) await gitIn(plan.ws, "commit", "-q", "--no-verify", "-m", `moved out: ${topic}`, "--", topic);
      });
    } catch (err) {
      warning = `The folder moved, but the workspace's history was not updated (${String((err as Error).message).split("\n")[0]}). The next automatic save there records it.`;
    }
  }
  const made = await initFolder(dirname(plan.to), plan.to);
  if ("error" in made) return { error: `The folder moved to ${plan.to}, but it could not be made a repo: ${made.error}` };
  try {
    ensureGitignoreLines(plan.to, GITIGNORE);
  } catch (err) {
    warning = [warning, `.gitignore not written: ${(err as Error).message}`].filter(Boolean).join(" ");
  }
  // The workspace kept files over 25 MB out of ITS history on purpose (`leftOut`); the repo's first commit
  // keeps them out too, and says so, rather than baking them into history a person then has to rewrite.
  let out: { skipped: string[]; nested: string[] } = { skipped: [], nested: [] };
  try { out = await leftOut(plan.to); } catch { /* an unreadable listing: commit as before */ }
  const bad = await firstCommit(plan.to, `start: ${topic}`, { exclude: [...out.skipped, ...out.nested] });
  if (bad) warning = [warning, bad].filter(Boolean).join(" ");
  const left = [...out.skipped, ...out.nested];
  if (left.length) warning = [warning, `Left out of the first commit (over 25 MB, or a git repo of its own): ${left.join(", ")}.`].filter(Boolean).join(" ");
  return { path: plan.to, name: plan.name, keptInWorkspaceHistory: plan.git, ...(warning ? { warning } : {}) };
}
