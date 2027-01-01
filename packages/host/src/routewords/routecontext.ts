/**
 * What the model that writes the start page's words (`routewords.ts`) is told about this desktop: every repo with the first sentence of its
 * README, its open sessions, and how earlier requests to it began.
 *
 * All of it is already in memory or one small file away: no log is walked and no git is run, because a person is
 * waiting. The earlier requests are the closed rows' and the open sessions' own first prompts. Never the sent log: it
 * holds what was typed into shells too, tokens and passwords among it, and a row of a session that is gone does not
 * say whether it was one. The words are private: they go into the prompt and nowhere else, never into a log line or
 * an error.
 */
import { lstat, open } from "node:fs/promises";
import { join, sep } from "node:path";
import { isAutomaticOrigin, isWorkspaceTarget, repoShown, type ClosedSession, type RepoTarget, type SessionInfo } from "@waterplane/shared";
import { projectsOf } from "../recentwork.js";

/** Open session titles, and earlier requests, told per repo. */
const MAX_OPEN = 20;
const MAX_ASKED = 10;
const ASKED_CHARS = 90;
const TITLE_CHARS = 80;
const DESC_CHARS = 160;
const README_BYTES = 6 * 1024;
/** A README's first sentence hardly ever changes. */
const README_KEEP_MS = 60 * 60_000;

export interface RouteRepo {
  readonly id: string;
  /** As the person sees it (`repoShown`). */
  readonly name: string;
  /** Its folder's name, where that is another one. */
  readonly folder?: string;
  readonly desc: string;
  readonly open: readonly { readonly id: string; readonly title: string }[];
  /** How earlier requests to it began, newest first. */
  readonly asked: readonly string[];
  /** All of them that are kept: more are told of the repos used most, and a word is tried on every one (`goodWords`). */
  readonly askedAll: readonly string[];
}

export interface RouteContext {
  /** Used last first. */
  readonly repos: readonly RouteRepo[];
  /** Names, newest first. */
  readonly last: readonly string[];
}

export interface RouteSources {
  targets(): Promise<readonly RepoTarget[]>;
  sessions(): readonly Pick<SessionInfo, "id" | "cwd" | "running" | "tabTitle" | "firstPrompt" | "backend" | "origin" | "createdAt" | "lastTurnAt">[];
  closed(): readonly Pick<ClosedSession, "cwd" | "firstPrompt" | "kind" | "itemId" | "openedAt" | "closedAt" | "launch">[];
  /** The first sentence of a checkout's README, or "". Absent: read from disk, kept for an hour. */
  readme?(dir: string): Promise<string>;
}

const oneLine = (s: string): string => s.replace(/[\s\p{Cc}]+/gu, " ").trim();
const cut = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** The first sentence of prose in a README: no heading, badge row, link row, table, list or code. "" when there is none. */
export function readmeSentence(md: string): string {
  let fenced = false, para = "";
  for (const raw of md.replace(/\r/g, "").split("\n")) {
    if (/^\s*(```|~~~)/.test(raw)) { fenced = !fenced; continue; }
    if (fenced) continue;
    const line = raw.replace(/^\s*>\s?/, "").replace(/<[^<>]*>/g, " ").trim();
    // Underlined: what stands above it was a title.
    if (/^(={3,}|-{3,})$/.test(line)) { para = ""; continue; }
    if (!line || /^(#|\||[-*+] |\d+\. |\*{3,}|\[[^\]]+\]:)/.test(line)) { if (para) break; continue; }
    const text = line.replace(/!\[[^[\]]*\]\([^()]*\)/g, " ");
    // A row of links alone is navigation or badges, not a sentence.
    if (!para && text.replace(/\[[^[\]]*\]\([^()]*\)/g, "").replace(/[^\p{L}]/gu, "").length < 8) continue;
    para += ` ${text}`;
  }
  const words = oneLine(para.replace(/\[([^[\]]*)\]\([^()]*\)/g, "$1").replace(/[*_`]+/g, ""));
  const end = /^.{12,}?[.!?](?=\s|$)/u.exec(words);
  return cut(end ? end[0] : words, DESC_CHARS);
}

const readmes = new Map<string, { readonly line: string; readonly at: number }>();

async function readmeOf(dir: string): Promise<string> {
  const kept = readmes.get(dir), now = Date.now();
  if (kept && now - kept.at < README_KEEP_MS) return kept.line;
  let line = "";
  for (const name of ["README.md", "readme.md", "Readme.md"]) {
    const path = join(dir, name);
    // `lstat`: a README that is a link may lead out of the repo.
    if (!(await lstat(path).catch(() => null))?.isFile()) continue;
    const fh = await open(path, "r").catch(() => null);
    if (!fh) continue;
    try {
      const { buffer, bytesRead } = await fh.read(Buffer.alloc(README_BYTES), 0, README_BYTES, 0);
      line = readmeSentence(buffer.toString("utf8", 0, bytesRead));
    } catch { /* unreadable: the repo goes by its name */ } finally { await fh.close().catch(() => {}); }
    break;
  }
  readmes.set(dir, { line, at: now });
  return line;
}

/** How a request began, without the files that came with it; "" for one that says nothing about a repo ("yes", "/compact"). */
function askedLine(text: string | undefined): string {
  const t = oneLine((text ?? "").replace(/\.claude\/(?:in|out)box\/\S+/g, " ").replace(/\(marked:[^)]*\)/g, " "));
  return t.length < 12 || t.startsWith("/") ? "" : t.slice(0, ASKED_CHARS);
}

/** One person's first prompts, newest first: the open sessions' and the closed rows'. A shell's are left out by name: this
 *  host records none, but `closed.json` may still hold a row of one that did (until 2026-10-05). */
function firstPrompts(src: RouteSources): { dir: string; line: string; at: number }[] {
  const rows: { dir: string; line: string; at: number }[] = [];
  const add = (dir: string, text: string | undefined, at: number): void => { const line = askedLine(text); if (line) rows.push({ dir, line, at }); };
  for (const s of src.sessions()) if (s.backend !== "shell" && !isAutomaticOrigin(s.origin)) add(s.cwd, s.firstPrompt, s.createdAt);
  for (const c of src.closed()) if (c.launch?.backend !== "shell" && (!c.kind || !isAutomaticOrigin({ kind: c.kind, itemId: c.itemId }))) add(c.cwd, c.firstPrompt, c.openedAt ?? c.closedAt);
  return rows.sort((a, b) => b.at - a.at);
}

/** `recent`: the ids of the repos this phone used last, newest first (a worktree's id counts for its repo). */
export async function routeContext(src: RouteSources, recent: readonly string[] = []): Promise<RouteContext> {
  const projects = projectsOf(await src.targets());
  const dirs = projects.flatMap((p) => p.all.map((t) => ({ dir: t.worktreePath, id: p.main.id }))).sort((a, b) => b.dir.length - a.dir.length);
  const repoOf = (dir: string): string | undefined => dirs.find((d) => dir === d.dir || dir.startsWith(d.dir + sep))?.id;

  const openIn = new Map<string, { id: string; title: string }[]>(), askedIn = new Map<string, string[]>(), used: string[] = [];
  for (const id of recent) { const p = projects.find((x) => x.all.some((t) => t.id === id)); if (p) used.push(p.main.id); }
  // Newest first: the cap below must cost the sessions nobody has touched for longest, not the one just opened.
  const touched = (s: { createdAt: number; lastTurnAt?: number }): number => Math.max(s.createdAt, s.lastTurnAt ?? 0);
  for (const s of [...src.sessions()].sort((a, b) => touched(b) - touched(a))) {
    // Words sent to a shell are run by it: never a place to suggest. Nor is a session on its way out.
    const repo = s.backend === "shell" || !s.running ? undefined : repoOf(s.cwd), title = cut(oneLine(s.tabTitle || askedLine(s.firstPrompt)), TITLE_CHARS);
    if (!repo || !title) continue;
    const list = openIn.get(repo) ?? [];
    if (list.length < MAX_OPEN) openIn.set(repo, [...list, { id: s.id, title }]);
  }
  for (const r of firstPrompts(src)) {
    const repo = repoOf(r.dir);
    if (!repo) continue;
    used.push(repo);
    const list = askedIn.get(repo) ?? [];
    if (!list.includes(r.line)) askedIn.set(repo, [...list, r.line]);
  }

  const readme = src.readme ?? readmeOf;
  const repos = await Promise.all(projects.map(async ({ main: t }): Promise<RouteRepo> => {
    const name = repoShown(t), desc = isWorkspaceTarget(t) ? "general folder for things that belong to no repo" : await readme(t.worktreePath);
    return { id: t.id, name, ...(t.displayName && t.displayName !== t.repoName ? { folder: t.repoName } : {}), desc, open: openIn.get(t.id) ?? [], asked: (askedIn.get(t.id) ?? []).slice(0, MAX_ASKED), askedAll: askedIn.get(t.id) ?? [] };
  }));
  const order = [...new Set(used)], place = (id: string): number => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
  const byUse = [...repos].sort((a, b) => place(a.id) - place(b.id));
  return { repos: byUse, last: byUse.slice(0, Math.min(6, order.length)).map((r) => r.name) };
}
