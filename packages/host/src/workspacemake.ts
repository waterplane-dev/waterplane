/**
 * Making a workspace (R-workspaces-001/003): where one may go, and the folder, git and marker it gets.
 *
 * Placement is the guard that keeps the launcher honest. Discovery stops at the first repo or marker
 * on a path, so a workspace INSIDE a repo is never listed (and its `.git` breaks the person's own
 * `git add -A`), and a workspace ABOVE repos swallows them. `createWorkspace` refuses both, never
 * loosens `inRoot`, and never touches an existing folder beyond the marker, `.gitignore` and `.git`.
 */
import { existsSync, mkdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { BRAND } from "@waterplane/shared";
import { inRoot, inRoots, rootsOf } from "./paths.js";
import { ensureGitignoreLines, initFolder } from "./scaffold.js";
import { gitIn } from "./workspacegit.js";
import { isWorkspace, readWorkspaceMarkerAsync, WORKSPACE_MARKER, WORKSPACE_STATE, writeMarker } from "./workspace.js";

/** Hidden folders and build output are never walked when looking for repos below a folder. */
const BELOW_SKIP = new Set(["node_modules", "dist", "build", "out", "target", "vendor", "venv", "__pycache__"]);
const BELOW_DEPTH = 4; // the discovery scan's own default depth (`repos.ts`)

/**
 * How far one look below a folder may go before it gives up. The walk is ASYNC, so these bound a
 * REQUEST's duration, not the event loop: generous enough that an ordinary large folder (a documents
 * folder with thousands of subfolders) is still answered, tight enough that a folder on a slow
 * filesystem answers in words instead of hanging the tap.
 */
export interface BelowLimits { maxDirs: number; maxMs: number }
export const BELOW_LIMITS: BelowLimits = { maxDirs: 20000, maxMs: 8000 };

const existsAsync = (p: string): Promise<boolean> => stat(p).then(() => true, () => false);

/**
 * A repo or a workspace marker at or below `top`, within the scan's depth: "found" (the first one),
 * "none", or "too-big" when a limit was hit before it could tell. Runs inside a request on the loop
 * that pumps every PTY, on folders such as `/mnt/c/Users/me/Documents` where a sync walk costs ~20 ms
 * a call over 9P (`files.ts`, `repos.ts`), so it never blocks: every step awaits. A folder too big to
 * look through is refused in words, never guessed to be empty.
 */
export async function holdsRepoBelow(
  top: string, limits: BelowLimits = BELOW_LIMITS, now: () => number = Date.now,
): Promise<"found" | "none" | "too-big"> {
  const t0 = now();
  let level = [top];
  let visited = 0;
  for (let depth = 0; level.length && depth <= BELOW_DEPTH; depth++) {
    const next: string[] = [];
    for (const dir of level) {
      if (++visited > limits.maxDirs || now() - t0 > limits.maxMs) return "too-big";
      if (await existsAsync(join(dir, ".git")) || await readWorkspaceMarkerAsync(dir)) return "found";
      if (depth >= BELOW_DEPTH) continue;
      let ents: import("node:fs").Dirent[];
      try { ents = await readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of ents) {
        if (e.isDirectory() && !e.name.startsWith(".") && !BELOW_SKIP.has(e.name)) next.push(join(dir, e.name));
      }
    }
    level = next;
  }
  return "none";
}

/** Why `dir` may not become a workspace although it is not itself a repo, or null. */
export async function placementRefusal(root: string, dir: string, limits?: BelowLimits): Promise<string | null> {
  const real = (p: string): string => { try { return realpathSync(p); } catch { return p; } };
  const roots = rootsOf(root).map(real);
  let p = dirname(dir);
  for (let guard = 0; guard < 64; guard++) {
    if (existsSync(join(p, ".git")) || isWorkspace(p)) return "That folder is inside a repo or a workspace already, so it cannot become a workspace.";
    if (roots.includes(p) || dirname(p) === p) break;
    p = dirname(p);
  }
  if (existsSync(dir)) {
    const below = await holdsRepoBelow(dir, limits);
    if (below === "found") return "That folder holds repos or a workspace, so it cannot become a workspace itself.";
    if (below === "too-big") return "That folder has too many subfolders to check for repos inside it, so it cannot become a workspace. Pick a smaller folder.";
  }
  return null;
}

/** `git init` the folder, with a repo-local identity so a commit never fails on a machine with none, and `.claude/` ignored. */
async function initLocalGit(dir: string): Promise<void> {
  const made = await initFolder(dir, dir);
  if ("error" in made) throw new Error(made.error);
  // Repo-local, so a commit never fails on a machine with no global identity — and never touches the person's own.
  await gitIn(dir, "config", "user.name", BRAND.slug);
  await gitIn(dir, "config", "user.email", `${BRAND.slug}@localhost`);
  ensureGitignoreLines(dir, [`${WORKSPACE_STATE}/`]);
}

/**
 * Make `path` a workspace. The folder is created when missing; an existing one is taken as it is
 * (its files are never touched beyond the marker, `.gitignore` and `.git`). A folder that is already
 * a git repo is refused: it is a repo, and a repo is never a workspace by accident.
 */
export async function createWorkspace(
  root: string, path: string, opts: { git: "local" | "none"; name?: string; limits?: BelowLimits },
): Promise<{ path: string; git: boolean } | { error: string }> {
  const dir = inRoots(root, path);
  if (!dir) return { error: `That folder is outside the folders ${BRAND.slug} works in.` };
  if (rootsOf(root).some((r) => inRoot(r, r) === dir)) return { error: "A workspace is a folder inside a root, not the root itself." };
  const existed = existsSync(dir);
  if (existed) {
    try { if (!statSync(dir).isDirectory()) return { error: "That is a file, not a folder." }; } catch { return { error: "No such folder." }; }
    if (existsSync(join(dir, ".git"))) return { error: "That folder is already a git repo, so it stays a repo." };
  }
  const clash = await placementRefusal(root, dir, opts.limits);
  if (clash) return { error: clash };
  if (!existed) mkdirSync(dir, { recursive: true });
  const name = (opts.name ?? basename(dir)).slice(0, 80);
  try {
    // The marker FIRST: it is the one thing that makes the folder ours, and a failed `git init` after it
    // leaves a workspace that simply has no history (`git: "local"` + no `.git` reads as no git), never a
    // `.git` with no marker that the next try refuses as "already a git repo".
    writeMarker(dir, { v: 1, name, git: opts.git });
    if (opts.git === "local") await initLocalGit(dir);
  } catch (err) {
    // Roll back what this call made, so the next try meets the folder as it was: a stale marker would make
    // it "hold a workspace" and a half `git init` would make it "already a repo".
    rmSync(join(dir, WORKSPACE_MARKER), { force: true });
    if (!existed) rmSync(dir, { recursive: true, force: true });
    return { error: `Could not set up the workspace: ${String(err)}` };
  }
  return { path: dir, git: opts.git === "local" };
}
