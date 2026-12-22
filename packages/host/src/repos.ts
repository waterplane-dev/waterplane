import { createHash } from "node:crypto";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { BRAND, isCodeRepo, twinWheres, type RepoTarget } from "@waterplane/shared";
import { RUNNING_IN_WSL, wslMountPath } from "./branddirs.js";
import { env } from "./env.js";
import { rootsOf } from "./paths.js";
import { execFileP as pexec } from "./proc.js";
import { displayNameOf, noteScannedNames } from "./reponames.js";
import { setupUnseen } from "./setupprefs.js";
import { isWorkspace, readWorkspaceMarker, workspaceGit, WORKSPACE_STATE } from "./workspace.js";


export function targetId(worktreePath: string): string {
  return createHash("sha1").update(worktreePath).digest("hex").slice(0, 10);
}

export async function gitWorktrees(repoDir: string): Promise<{ path: string; branch: string }[]> {
  try {
    const { stdout } = await pexec("git", ["worktree", "list", "--porcelain"], { cwd: repoDir });
    const out: { path: string; branch: string }[] = [];
    let cur: { path?: string; branch?: string } = {};
    for (const line of stdout.split("\n")) {
      if (line.startsWith("worktree ")) {
        if (cur.path) out.push({ path: cur.path, branch: cur.branch ?? "(detached)" });
        // A worktree Windows git made (Claude Code's `.claude/worktrees/…` on a `/mnt/c` checkout)
        // is recorded as `C:/dev/…`; under WSL that is its `/mnt/c` mount, not a relative path.
        const p = line.slice("worktree ".length).trim();
        cur = { path: RUNNING_IN_WSL ? wslMountPath(p) : p };
      } else if (line.startsWith("branch ")) {
        cur.branch = line.slice("branch ".length).replace("refs/heads/", "").trim();
      } else if (line.startsWith("detached")) {
        cur.branch = "(detached)";
      }
    }
    if (cur.path) out.push({ path: cur.path, branch: cur.branch ?? "(detached)" });
    // git keeps listing a linked worktree whose folder was deleted (`rm -rf`, a
    // reaped /tmp) until someone prunes it. Listed, every route on it spawns git
    // in a cwd that is gone — which Node words as `spawn git ENOENT`. Checked on
    // the folder, not on git's `prunable` line: under WSL, Linux git marks every
    // Windows-made `C:/…` worktree prunable although its /mnt/c folder is there.
    const live = await Promise.all(out.map((w) => stat(w.path).then((s) => s.isDirectory(), () => false)));
    return out.filter((_, i) => live[i]);
  } catch {
    return [{ path: repoDir, branch: "(unknown)" }];
  }
}

const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", "target",
  ".next", ".turbo", ".cache", "vendor", "venv", ".venv", "__pycache__",
]);

const DEFAULT_MAX_DEPTH = 4;

/**
 * A repo's worktrees without spawning git when there is only the main one — the
 * common case, and the expensive one: `git worktree list` is a process per repo
 * per scan, ~1.6 s each from WSL on a `/mnt/c` checkout (36 repos took 57 s).
 * A `.git` DIRECTORY with no `worktrees/` inside has exactly one worktree: the
 * repo dir (realpath'd, as git prints it — the target id is a hash of it) on the
 * branch `HEAD` names. Anything else (linked worktrees, a `.git` FILE of a
 * worktree or submodule, an unreadable HEAD) asks git, as before.
 */
async function repoWorktrees(repoDir: string): Promise<{ path: string; branch: string }[]> {
  const gitDir = join(repoDir, ".git");
  try {
    if ((await stat(gitDir)).isDirectory()) {
      const linked = await readdir(join(gitDir, "worktrees")).catch(() => [] as string[]);
      if (linked.length === 0) {
        const head = (await readFile(join(gitDir, "HEAD"), "utf8")).trim();
        const ref = /^ref:\s*refs\/heads\/(.+)$/.exec(head);
        const branch = ref ? ref[1] : /^[0-9a-f]{40,64}$/.test(head) ? "(detached)" : null;
        if (branch) return [{ path: await realpath(repoDir), branch }];
      }
    }
  } catch { /* fall through to git */ }
  return gitWorktrees(repoDir);
}

/**
 * The folder a clone is NAMED after: its main checkout, not whichever of its folders the walk met
 * first. A linked worktree beside the repo that sorts before it (`garmin-auto-screen` next to
 * `garmin-monorepo`) used to rename the whole card, and with it the colour and fold keys. `dir`
 * stays the answer when it is the main checkout itself (a symlink keeps its own name) or when
 * git's first entry is no checkout (a bare repo's `.bare`, a submodule's git dir).
 */
async function cloneDir(dir: string, primary: string | undefined): Promise<string> {
  const isMain = (d: string) => stat(join(d, ".git")).then((s) => s.isDirectory(), () => false);
  return primary && !(await isMain(dir)) && (await isMain(primary)) ? primary : dir;
}

/** A caller's own copy. The seen mark is read HERE, not in the scan: a listing answered from the
 *  last scan must not offer a set-up page that was closed since. */
function copyOut(t: RepoTarget): RepoTarget {
  return { ...t, ...(isCodeRepo(t) && setupUnseen(t.worktreePath) ? { setupUnseen: true as const } : {}) };
}

/** One scan per root at a time: the launcher, the setup sweep and the transport survey ask at
 *  once, and on a slow disk each full walk is seconds. A caller arriving mid-scan shares it. */
const inflight = new Map<string, Promise<RepoTarget[]>>();

/**
 * Recursively scan `root` for directories containing a `.git` entry, then
 * enumerate every worktree of each. One target per worktree. Stops descending
 * once a repo is found (nested submodules are ignored). Comma-separated roots
 * are scanned independently and de-duplicated by worktree path.
 *
 * Async all the way down and one `readdir` per directory (entry types from the
 * listing, a `stat` only for a symlink): it used to be `readdirSync` plus a
 * `statSync` per entry, which over WSL's 9P bridge to `/mnt/c` was ~20 ms each
 * — minutes of a blocked event loop per scan, the host deaf to everything else.
 * Concurrent calls share one scan; each caller gets its own copies (callers
 * fill in counts on them).
 */
export async function discoverTargets(root: string): Promise<RepoTarget[]> {
  let p = inflight.get(root);
  if (!p) {
    p = scanTargets(root)
      .then((ts) => { lastScan.set(root, ts); return ts; })
      .finally(() => inflight.delete(root));
    inflight.set(root, p);
  }
  return (await p).map(copyOut);
}

/** The newest finished scan per root — `listTargets`' answer while the next one runs. */
const lastScan = new Map<string, RepoTarget[]>();

/**
 * For the launcher's listing ONLY: a fresh scan when it finishes within `budgetMs` (always, on a
 * local disk — a repo made a moment ago is listed), else the last finished scan, with the fresh one
 * carrying on for the next listing; the first call waits for a scan. A walk of `/mnt/c` from WSL
 * is seconds even done well, and the list is fetched on every launcher open. Anything that DECIDES
 * with the list — `containRepoDir`, a worktree just created — calls `discoverTargets`, never this.
 */
export async function listTargets(root: string, budgetMs = 1500): Promise<RepoTarget[]> {
  const fresh = discoverTargets(root);
  const last = lastScan.get(root);
  if (!last) return fresh;
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((r) => { timer = setTimeout(() => r(null), budgetMs); });
  const won = await Promise.race([fresh.catch(() => null), late]);
  clearTimeout(timer);
  return won ?? last.map(copyOut);
}

/**
 * The last finished scan, walking only when there has been none — for a host-side TICK that maps an
 * id it already holds to its path (`gitnotify.ts`' push-failure watch), where a ROOT walk every
 * minute is seconds of disk on WSL. Never for a decision on a client-named directory.
 */
export async function cachedTargets(root: string): Promise<RepoTarget[]> {
  const last = lastScan.get(root);
  return last ? last.map(copyOut) : discoverTargets(root);
}

const SCRATCH_WORKTREE_RE = new RegExp(`^${BRAND.slug}-(probe|own-backfill)-`);

async function scanTargets(root: string): Promise<RepoTarget[]> {
  const maxDepth = Number(env("MAX_DEPTH") ?? DEFAULT_MAX_DEPTH);
  const roots = rootsOf(root);
  const seen = new Set<string>();
  const targets: RepoTarget[] = [];
  const cloneOf = new Map<RepoTarget, string>(); // target → the clone dir it was found under

  const visit = async (dir: string, depth: number): Promise<void> => {
    if (depth > maxDepth) return;
    let entries: import("node:fs").Dirent[];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    // A marked folder is ONE target, with or without git: checked before `.git` so a git workspace
    // is not listed twice and its topic subfolders are never walked as repos (R-workspaces-001).
    const marker = entries.some((e) => e.name === WORKSPACE_STATE) ? readWorkspaceMarker(dir) : null;
    if (marker) {
      if (!seen.has(dir)) {
        seen.add(dir);
        const t: RepoTarget = {
          id: targetId(dir), kind: "workspace", git: workspaceGit(dir), repoName: marker.name, branch: "",
          isPrimary: true, worktreePath: dir, outboxCount: 0, changedCount: 0,
        };
        targets.push(t);
        cloneOf.set(t, dir);
      }
      return;
    }

    if (entries.some((e) => e.name === ".git")) {
      const worktrees = await repoWorktrees(dir);
      const clone = await cloneDir(dir, worktrees[0]?.path);
      const name = basename(clone) || clone;
      for (let i = 0; i < worktrees.length; i++) {
        const wt = worktrees[i];
        if (!wt) continue;
        if (seen.has(wt.path)) continue;
        seen.add(wt.path);
        // The probe's and the own-readings backfill's scratch checkouts are linked worktrees for a while; they are not a place to work.
        if (i > 0 && SCRATCH_WORKTREE_RE.test(basename(wt.path))) continue;
        const t: RepoTarget = {
          id: targetId(wt.path),
          repoName: name,
          branch: wt.branch,
          isPrimary: i === 0,
          worktreePath: wt.path,
          outboxCount: 0,
          changedCount: 0,
        };
        targets.push(t);
        cloneOf.set(t, clone);
      }
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (SKIP_DIRS.has(entry.name)) continue;
      const sub = join(dir, entry.name);
      if (!entry.isDirectory()) {
        // A symlink may point at a directory (statSync followed it); anything else is a file.
        if (!entry.isSymbolicLink()) continue;
        try {
          if (!(await stat(sub)).isDirectory()) continue;
        } catch {
          continue;
        }
      }
      await visit(sub, depth + 1);
    }
  };

  for (const r of roots) {
    await visit(r, 0);
  }
  // Two clones with one folder name read alike on the phone (2026-10-28: a burn went to a
  // rewrite leftover). Every worktree of a clone carries its clone's `where`.
  const wheres = twinWheres([...cloneOf].map(([t, dir]) => ({ name: t.repoName, dir })));
  for (const [t, dir] of cloneOf) { const w = wheres.get(dir); if (w) t.where = w; }
  // The name a person gave a clone to be SHOWN as (`reponames.ts`), keyed by its primary
  // checkout and carried by every worktree of it. Display only: `repoName` is untouched.
  const primaryOf = new Map<string, string>();
  for (const [t, dir] of cloneOf) if (t.isPrimary) primaryOf.set(dir, t.worktreePath);
  for (const [t, dir] of cloneOf) { const n = displayNameOf(primaryOf.get(dir) ?? ""); if (n) t.displayName = n; }
  noteScannedNames(root, targets);
  return targets;
}

export async function findTarget(root: string, id: string): Promise<RepoTarget | null> {
  const all = await discoverTargets(root);
  return all.find((t) => t.id === id) ?? null;
}

/**
 * Folders straight under a root that rescan skips because no `.git` is in or
 * below them — a folder dragged in with the Finder, a download. Discovery lists
 * only git checkouts (`scanTargets`), so without this the folder is simply
 * missing from the launcher and nothing says why. Only DIRECT children of a
 * root, and only ones holding no discovered worktree: a grouping folder
 * (`~/dev/org/` with repos inside) is not one. Reads the targets it is given —
 * no second walk.
 */
export async function plainFolders(root: string, targets: readonly RepoTarget[]): Promise<{ name: string; path: string }[]> {
  const roots = rootsOf(root);
  const out: { name: string; path: string }[] = [];
  for (const r of roots) {
    let entries: import("node:fs").Dirent[];
    try { entries = await readdir(r, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (e.name.startsWith(".") || SKIP_DIRS.has(e.name)) continue;
      const path = join(r, e.name);
      if (!e.isDirectory()) {
        if (!e.isSymbolicLink()) continue;
        try { if (!(await stat(path)).isDirectory()) continue; } catch { continue; }
      }
      const real = await realpath(path).catch(() => path);
      const holdsRepo = targets.some((t) => [path, real].some((p) => t.worktreePath === p || t.worktreePath.startsWith(p + "/")));
      if (holdsRepo) continue;
      if (isWorkspace(path)) continue; // a workspace the last scan has not caught up with yet
      // A `.git` the scan has not caught up with yet (listTargets may answer from the last scan).
      try { await stat(join(path, ".git")); continue; } catch { /* none: a plain folder */ }
      out.push({ name: e.name, path });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
