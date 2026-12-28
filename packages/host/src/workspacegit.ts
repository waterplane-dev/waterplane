/**
 * Git in a workspace (R-workspaces-003): the one queue every write to it goes through
 * (`withWorkspaceGit`) and the automatic commit at a session's end. Local git only, no model — the
 * message is `<topic>: <yyyy-mm-dd HH:MM>`; files over 25 MB and folders that are git repos of their
 * own are left out of the commit and NAMED in the result the caller logs; a workspace whose marker
 * says `git: "none"` (or that has no `.git`, or a remote) is never touched; nothing here may fail a
 * session's end — every error is a returned reason.
 */
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { realResolve } from "./paths.js";
import { cleanGitEnv, execFileP as pexec } from "./proc.js";
import { workspaceGit } from "./workspace.js";
import { ymdHm } from "./workspacetopic.js";

export const AUTOCOMMIT_MAX_BYTES = 25 * 1024 * 1024;

export interface AutoCommitResult {
  committed: boolean;
  /** Workspace-relative paths left out for size. */
  skipped: string[];
  /** Workspace-relative folders that are git repos of their own: left out, a commit here would record only a gitlink. */
  nested?: string[];
  reason?: string;
}

/**
 * The one log line for a finished auto-commit, or null when there is nothing to say (a commit with
 * nothing left out, a quiet no-op). A failure is NEVER silent: a workspace whose commits stop working
 * would otherwise lose history and undo with no sign anywhere.
 */
export function describeAutoCommit(r: AutoCommitResult, label: string): string | null {
  const parts: string[] = [];
  if (r.skipped.length) parts.push(`left out (over 25 MB): ${r.skipped.join(", ")}`);
  if (r.nested?.length) parts.push(`left out (a git repo of its own): ${r.nested.join(", ")}`);
  const quiet = r.reason === "nothing changed" || r.reason === "no local git in this workspace";
  if (!r.committed && r.reason && !quiet) parts.unshift(`not committed: ${r.reason}`);
  if (!parts.length) return null;
  return `[workspace] ${label}${r.committed ? " committed" : ""}; ${parts.join("; ")}`;
}

/** The run each workspace's git writers are queued behind (key: the realpath of the workspace). */
const chains = new Map<string, Promise<unknown>>();

/**
 * Run `fn` as the ONLY git writer in workspace `ws`: calls for one workspace run one at a time, in
 * order, so two of them never race on `.git/index.lock` (two sessions ending together, or a session
 * ending while a topic is made a repo). A failure of one never blocks the next. EVERY write to a
 * workspace's git goes through here — the session-end commit and `promoteTopic` today — so the next
 * feature that touches it has an obvious place to go and cannot be the unguarded second writer.
 */
export function withWorkspaceGit<T>(ws: string, fn: () => Promise<T>): Promise<T> {
  const key = realResolve(ws);
  const run = (chains.get(key) ?? Promise.resolve()).then(fn);
  const tail = run.catch(() => {});
  chains.set(key, tail);
  // Forget a finished chain, so the map holds only workspaces with git work in flight.
  void tail.then(() => { if (chains.get(key) === tail) chains.delete(key); });
  return run;
}

/** Commit what changed in `ws` after a session ended there, behind `withWorkspaceGit`. */
export function autoCommitWorkspace(ws: string, topic: string | null, now: Date = new Date()): Promise<AutoCommitResult> {
  return withWorkspaceGit(ws, () => commitOnce(ws, topic, now));
}

/** One git call in `dir` as the host's own: no inherited `GIT_*` (a hook's `GIT_DIR` would aim it at another repo). */
export const gitIn = (dir: string, ...args: string[]) =>
  pexec("git", ["-c", "commit.gpgsign=false", ...args], { cwd: dir, env: cleanGitEnv(), maxBuffer: 64 * 1024 * 1024 });

/** A workspace with a remote is one the person made their own (a notes vault they push): never ours to commit in. */
export async function hasRemote(dir: string): Promise<boolean> {
  return (await gitIn(dir, "remote")).stdout.trim() !== "";
}

/**
 * What a commit in `dir` must leave out, from what git would add (changed and new, minus the ignored)
 * and what is staged already (an agent's own `git add` must not slip a file past the rule):
 * files over 25 MB (`skipped`) and folders that are git repos of their own (`nested`). One rule for the
 * session-end commit and for the first commit of a topic made a repo.
 */
export async function leftOut(dir: string): Promise<{ skipped: string[]; nested: string[] }> {
  const { stdout } = await gitIn(dir, "ls-files", "-z", "--others", "--modified", "--exclude-standard");
  const staged = async (...args: string[]) =>
    (await gitIn(dir, "diff", "--cached", "--name-only", "--no-renames", "-z", ...args)).stdout.split("\0").filter(Boolean);
  const added = new Set(await staged("--diff-filter=A"));
  const skipped: string[] = [];
  const nested: string[] = [];
  for (const p of new Set([...stdout.split("\0").filter(Boolean), ...await staged()])) {
    // `ls-files --others` names a folder that is a git repo of its own with a trailing slash. Left in, a
    // repo with no commit makes `git add` fail for the WHOLE workspace and one with commits is recorded
    // as a bare gitlink: neither is history, so it is excluded and NAMED.
    if (p.endsWith("/")) { nested.push(p.slice(0, -1)); continue; }
    try {
      const st = statSync(join(dir, p));
      // The same nested repo already staged: a newly added folder entry, named without the slash.
      if (st.isDirectory()) { if (added.has(p) && existsSync(join(dir, p, ".git"))) nested.push(p); }
      else if (st.size > AUTOCOMMIT_MAX_BYTES) skipped.push(p);
    } catch { /* deleted: staged as a deletion */ }
  }
  return { skipped, nested };
}

async function commitOnce(ws: string, topic: string | null, now: Date): Promise<AutoCommitResult> {
  const none: AutoCommitResult = { committed: false, skipped: [] };
  // The MARKER's choice, not a stray `.git`: a `git: "none"` folder the person later `git init`s is theirs.
  if (!workspaceGit(ws)) return { ...none, reason: "no local git in this workspace" };
  try {
    if (await hasRemote(ws)) return { ...none, reason: "this workspace has a git remote, so it is left alone" };
    const { skipped, nested } = await leftOut(ws);
    // An exclude pathspec does not unstage: take what was staged already out of the index (the file stays).
    const out = [...skipped, ...nested];
    let exclude = out;
    if (out.length) {
      await gitIn(ws, "reset", "-q", "--", ...out.map((p) => `:(literal)${p}`));
      // Read again: `git add` fails outright when an exclude names an ignored path (one added with -f).
      const still = await leftOut(ws);
      exclude = [...still.skipped, ...still.nested];
    }
    await gitIn(ws, "add", "-A", "--", ".", ...exclude.map((p) => `:(exclude,literal)${p}`));
    const staged = await gitIn(ws, "diff", "--cached", "--quiet").then(() => false, () => true);
    if (!staged) return { ...none, skipped, nested, reason: "nothing changed" };
    await gitIn(ws, "commit", "-q", "--no-verify", "-m", `${topic ?? "workspace"}: ${ymdHm(now)}`);
    return { committed: true, skipped, nested };
  } catch (err) {
    return { ...none, reason: `git failed: ${String((err as Error)?.message ?? err).split("\n")[0]}` };
  }
}
