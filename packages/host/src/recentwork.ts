/**
 * What was asked, answered, committed and decided in each project since a moment: `api.recentWork` (plugin API 2.26).
 * Reads only. The parts: `recentwork/logread.ts` (a log's lines from a time on), `recentwork/turnlog.ts` (its turns).
 *
 * A project is a primary checkout the host lists with every worktree of it. Its conversations are the ones whose
 * folder under Claude Code's `projects/` is one of those checkouts', or whose log says it ran inside one of them (a
 * session started in a subfolder, a worktree removed since). A log untouched since the start is never opened, at most
 * `LOGS_AT_ONCE` are open on the whole host, and one that cannot be read is skipped.
 */
import { open, readdir, stat } from "node:fs/promises";
import { basename, dirname, join, sep } from "node:path";
import type { PluginRepoWork, PluginWorkCommit, PluginWorkConversation, PluginWorkNote, PluginWorkTurn, RepoTarget } from "@waterplane/shared";
import { repoShown } from "@waterplane/shared";
import { archivedTitle } from "./archive.js";
import { claudeProjectDir } from "./claudeconfig.js";
import { cleanGitEnv, execFileP } from "./proc.js";
import { yieldLoop } from "./recentwork/logread.js";
import { turnsOfLog } from "./recentwork/turnlog.js";

const LOGS_AT_ONCE = 2, REPOS_AT_ONCE = 4;
const GIT_MS = 20_000;
const COMMITS_MAX = 2000, BODY_MAX = 4000;
/** Where a repo writes down why it is built the way it is. */
export const NOTE_DIRS = ["docs/decisions", "docs/adr", "docs/architecture"] as const;
const NOTES_MAX = 40, NOTE_CHARS = 4000;

/** At most `n` running at once; the rest wait their turn. */
function limiter(n: number): <T>(fn: () => Promise<T>) => Promise<T> {
  const waiting: (() => void)[] = [];
  const state = { running: 0 };
  return async (fn) => {
    if (state.running >= n) await new Promise<void>((r) => { waiting.push(r); });
    else state.running++;
    try { return await fn(); } finally { const next = waiting.shift(); if (next) next(); else state.running--; }
  };
}
const logLane = limiter(LOGS_AT_ONCE);

export interface RecentWorkQuery { from: number; to?: number; repoIds?: readonly string[] }
export interface RecentWorkDeps {
  /** Every checkout the host lists (`discoverTargets`). */
  targets(): Promise<RepoTarget[]>;
  /** A file of a checkout through the plugin API's own guards (`repoScope(t).readFile`), null for a refused one. */
  readFile(t: RepoTarget, relPath: string, maxBytes: number): string | null;
  /** The conversations working right now, by id: their last turn is not finished. */
  working(): ReadonlySet<string>;
  /** The tab names this host knows, by conversation id. */
  names?(): ReadonlyMap<string, string>;
}

interface Project { main: RepoTarget; all: RepoTarget[] }
/** `dir`: the checkout whose own folder under `projects/` holds it, null for one found by what it says. */
interface Log { path: string; dir: string | null }

/** The listed checkouts folded into projects: a clone's worktrees follow its primary in the list. */
export function projectsOf(targets: readonly RepoTarget[]): Project[] {
  const out: Project[] = [];
  for (const t of targets) {
    const last = out.at(-1);
    if (!t.isPrimary && last && last.main.repoName === t.repoName && last.main.where === t.where) last.all.push(t);
    else out.push({ main: t, all: [t] });
  }
  return out;
}

/** The folder a log's conversation ran in, off its first records; null when it does not say. */
async function cwdOf(path: string): Promise<string | null> {
  const fh = await open(path, "r");
  try {
    const { buffer, bytesRead } = await fh.read(Buffer.alloc(64 * 1024), 0, 64 * 1024, 0);
    const m = /"cwd":("(?:[^"\\]|\\.)*")/.exec(buffer.toString("utf8", 0, bytesRead));
    return m?.[1] ? String(JSON.parse(m[1])) : null;
  } catch { return null; } finally { await fh.close().catch(() => {}); }
}

/** Which project each log touched since `from` belongs to. */
async function logsOf(projects: readonly Project[], from: number): Promise<Map<Project, Log[]>> {
  const out = new Map<Project, Log[]>();
  /** Claude Code's folder of a checkout → its project, and the checkout. */
  const owner = new Map<string, { project: Project; dir: string }>();
  const checkouts: { path: string; project: Project }[] = [];
  for (const project of projects) for (const t of project.all) {
    owner.set(claudeProjectDir(t.worktreePath), { project, dir: t.worktreePath });
    checkouts.push({ path: t.worktreePath, project });
  }
  const inside = (cwd: string): Project | null => checkouts
    .filter((c) => cwd === c.path || cwd.startsWith(c.path + sep))
    .sort((a, b) => b.path.length - a.path.length)[0]?.project ?? null;
  const heads = [...owner.keys()].map((d) => `${basename(d)}-`);
  for (const root of new Set([...owner.keys()].map((d) => dirname(d)))) {
    const names = await readdir(root).catch(() => [] as string[]);
    for (const name of names) {
      const dir = join(root, name), own = owner.get(dir);
      if (!own && !heads.some((h) => name.startsWith(h))) continue;
      const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".jsonl"));
      for (const f of files) {
        const path = join(dir, f);
        const st = await stat(path).catch(() => null);
        if (!st?.isFile() || st.mtimeMs < from) continue;
        const cwd = own ? null : await cwdOf(path).catch(() => null);
        const project = own?.project ?? (cwd ? inside(cwd) : null);
        if (project) out.set(project, [...(out.get(project) ?? []), { path, dir: own?.dir ?? null }]);
      }
      await yieldLoop();
    }
  }
  return out;
}

async function turnsOf(logs: readonly Log[], span: { from: number; to: number }, working: ReadonlySet<string>): Promise<PluginWorkTurn[]> {
  const lists = await Promise.all(logs.map(({ path }) => logLane(async () => {
    const id = basename(path, ".jsonl");
    try { return await turnsOfLog(path, id, { ...span, open: working.has(id) }); } catch { return []; }
  })));
  const seen = new Set<string>();
  return lists.flat().sort((a, b) => a.at - b.at).filter((t) => {
    // A forked conversation starts as a copy of its parent, times included.
    const key = `${t.at}\0${t.answer.slice(0, 200)}`;
    return !seen.has(key) && !!seen.add(key);
  });
}

/** The conversations of `turns`, named as the archive names them. */
function conversationsOf(turns: readonly PluginWorkTurn[], logs: readonly Log[], names: ReadonlyMap<string, string>): PluginWorkConversation[] {
  const dirs = new Map(logs.map((l) => [basename(l.path, ".jsonl"), l.dir]));
  return [...new Set(turns.map((t) => t.sessionId))].map((id) => {
    const dir = dirs.get(id) ?? null;
    return { id, title: names.get(id) || (dir ? archivedTitle(dir, id) : ""), dir };
  });
}

const git = async (dir: string, args: string[]): Promise<string> =>
  (await execFileP("git", ["-C", dir, "--no-optional-locks", ...args], { timeout: GIT_MS, maxBuffer: 32 * 1024 * 1024, env: cleanGitEnv() })).stdout;
/** Every branch, without the stash and git's own notes. */
const LOG = ["log", "--no-color", "--no-show-signature", "--no-merges", "--exclude=refs/stash", "--exclude=refs/notes/*", "--all"];
const span = (from: number, to: number): string[] => [`--since=${new Date(from).toISOString()}`, `--until=${new Date(to).toISOString()}`];

export async function commitsOf(dir: string, from: number, to: number): Promise<PluginWorkCommit[]> {
  const out = await git(dir, [...LOG, ...span(from, to), `--max-count=${COMMITS_MAX}`, "--format=%H%x1f%ct%x1f%at%x1f%s%x1f%b%x1e"]).catch(() => "");
  const seen = new Set<string>();
  return out.split("\x1e").flatMap((r) => {
    const [sha, ct, at, subject, body] = r.replace(/^\n/, "").split("\x1f");
    // The same change on two branches (a rebase, a cherry-pick) keeps its author time.
    if (!sha || subject === undefined || seen.has(`${at}\0${subject}`)) return [];
    seen.add(`${at}\0${subject}`);
    return [{ sha, at: Number(ct) * 1000, subject, body: (body ?? "").trim().slice(0, BODY_MAX) }];
  });
}

async function notesOf(p: Project, from: number, to: number, readFile: RecentWorkDeps["readFile"]): Promise<PluginWorkNote[]> {
  const out = await git(p.main.worktreePath, [...LOG, ...span(from, to), "--name-only", "-z", "--format=", "--", ...NOTE_DIRS]).catch(() => "");
  const names = [...new Set(out.split("\0").map((n) => n.replace(/^\n+/, "")).filter(Boolean))]
    .filter((n) => /\.(md|mdx|txt|adoc|rst)$/i.test(n) && !/^(readme|index|template)\./i.test(basename(n)));
  const notes: PluginWorkNote[] = [];
  for (const path of names.slice(0, NOTES_MAX)) {
    // A note of a branch is in that branch's worktree only.
    for (const t of p.all) {
      const text = readFile(t, path, NOTE_CHARS * 4);
      if (text?.trim()) { notes.push({ path, text: text.slice(0, NOTE_CHARS) }); break; }
    }
  }
  return notes;
}

export async function recentWork(deps: RecentWorkDeps, q: RecentWorkQuery): Promise<PluginRepoWork[]> {
  const from = Number(q?.from), to = q?.to === undefined ? Date.now() : Number(q.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) return [];
  const all = projectsOf(await deps.targets());
  const wanted = q.repoIds ? new Set(q.repoIds) : null;
  const logs = await logsOf(all, from), working = deps.working(), names = deps.names?.() ?? new Map<string, string>();
  const repoLane = limiter(REPOS_AT_ONCE);
  const out = await Promise.all(all.filter((p) => !wanted || p.all.some((t) => wanted.has(t.id))).map((p) => repoLane(async (): Promise<PluginRepoWork> => {
    // A general-purpose folder's commits are the host's own snapshots, not work.
    const isRepo = p.main.kind !== "workspace";
    const [turns, commits] = await Promise.all([
      turnsOf(logs.get(p) ?? [], { from, to }, working),
      isRepo ? commitsOf(p.main.worktreePath, from, to) : [],
    ]);
    const notes = commits.length ? await notesOf(p, from, to, deps.readFile) : [];
    return { repoId: p.main.id, name: repoShown(p.main), dir: p.main.worktreePath, turns, conversations: conversationsOf(turns, logs.get(p) ?? [], names), commits, notes };
  })));
  return out.filter((r) => r.turns.length || r.commits.length);
}
