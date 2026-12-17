/**
 * Topics (R-workspaces-004): each task in a workspace gets its own direct subfolder, so files of
 * unrelated tasks never mix. The slug is a PURE function of the typed words and the date — no model,
 * no network — so naming a topic works offline, instantly and on a local backend (R-workspaces-007).
 *
 * Containment: a topic is a direct child of a marked workspace folder and nothing else. Typed words are
 * slugged (a slug cannot hold a separator) and the result must still resolve to a direct child
 * (`childOf`); an EXISTING topic named by a client ("Make it a repo") is a folder name, not a path
 * (`folderNameRefusal`, `workspacepromote.ts`).
 * The workspace itself arrives through the existing `containRepoDir` / `inRoot` guards, never loosened here.
 *
 * The workspace's git (the session-end commit and the queue every git write goes through) is
 * `workspacegit.ts`, not here.
 */
import { existsSync, lstatSync, mkdirSync, readdirSync, rmSync, statSync, symlinkSync } from "node:fs";
import { basename, join, resolve, sep } from "node:path";
import { BRAND, type LaunchOpts } from "@waterplane/shared";
import { targetId } from "./repos.js";
import { fitTabName, isWorkspace, readWorkspaceMarker, workspaceOfCwd, WORKSPACE_STATE } from "./workspace.js";

const STOP = new Set([
  "a", "an", "the", "and", "or", "but", "of", "to", "in", "on", "at", "for", "with", "from", "by", "about",
  "is", "are", "was", "were", "be", "been", "am", "do", "does", "did", "can", "could", "would", "should", "will",
  "i", "me", "my", "we", "you", "your", "it", "its", "this", "that", "these", "those", "please", "help", "need", "want",
  "how", "what", "why", "when", "where", "which", "who", "some", "any", "so", "as", "if", "then", "than", "just",
]);

const pad = (n: number): string => String(n).padStart(2, "0");
export const ymd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const ymdHm = (d: Date): string => `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * Lowercase, accents folded, stop words dropped, first 4 words, at most 40 characters, `-` joined.
 * Words in any script survive (letters and digits only); nothing left falls back to `YYYY-MM-DD-topic`.
 */
export function topicSlug(text: string, now: Date = new Date()): string {
  const words = text.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const kept = words.filter((w) => !STOP.has(w));
  let slug = "";
  for (const w of (kept.length ? kept : [])) {
    if (slug.split("-").filter(Boolean).length >= 4) break;
    const next = slug ? `${slug}-${w}` : w;
    if (next.length > 40) { if (!slug) slug = w.slice(0, 40); break; }
    slug = next;
  }
  return slug || `${ymd(now)}-topic`;
}

/**
 * Why typed words may not start a topic, or null. Only "nothing typed": the words are SLUGGED, never
 * used as a path, and a slug cannot hold a separator, so "TCP/IP basics" and "../x" are ordinary
 * launches (`topicSlug`: `tcp-ip-basics`, `x`). Containment is `childOf` on the slugged result.
 */
export function topicNameRefusal(name: string): string | null {
  return name.trim() ? null : "A topic needs a name.";
}

/** The topics of a workspace: its direct, non-hidden subfolders, newest activity first. */
export function listTopics(ws: string): { name: string; mtime: number }[] {
  if (!isWorkspace(ws)) return [];
  const out: { name: string; mtime: number }[] = [];
  let ents: import("node:fs").Dirent[] = [];
  try { ents = readdirSync(ws, { withFileTypes: true }); } catch { return []; }
  for (const e of ents) {
    if (!e.isDirectory() || e.name.startsWith(".") || e.name === "node_modules") continue;
    try { out.push({ name: e.name, mtime: statSync(join(ws, e.name)).mtimeMs }); } catch { /* vanished */ }
  }
  return out.sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name));
}

/** A direct child of `ws` named `name`, resolved; null when it would land anywhere else. */
function childOf(ws: string, name: string): string | null {
  const p = resolve(ws, name);
  return p.startsWith(resolve(ws) + sep) && resolve(ws, name, "..") === resolve(ws) ? p : null;
}

/**
 * Give a topic its inbox: `<topic>/.claude/inbox` is a relative link to the workspace's own
 * `.claude/inbox`. The phone uploads to the WORKSPACE target (`/api/repos/<ws>/inbox`, the only target
 * it can address before a topic exists) and the prompt names the file `.claude/inbox/x.jpg`, which the
 * agent reads from its cwd, the topic. The link makes that one path true for both without a copy, for
 * an upload made before the session opened as well as one made in the middle of it. Best effort: a
 * filesystem that cannot link (a Windows volume without the right) leaves a topic that works, minus
 * attachments. A real folder the agent made there is never replaced.
 */
export function ensureTopicInbox(ws: string, topicPath: string): void {
  try {
    mkdirSync(join(ws, WORKSPACE_STATE, "inbox"), { recursive: true });
    mkdirSync(join(topicPath, WORKSPACE_STATE), { recursive: true });
    const link = join(topicPath, WORKSPACE_STATE, "inbox");
    try { lstatSync(link); return; } catch { /* absent: make it */ }
    symlinkSync(join("..", "..", WORKSPACE_STATE, "inbox"), link, "dir");
  } catch { /* best effort */ }
}

/** A topic leaving its workspace (made a repo): its inbox link would dangle, so it goes. A real folder stays. */
export function releaseTopicInbox(topicPath: string): void {
  const link = join(topicPath, WORKSPACE_STATE, "inbox");
  try { if (lstatSync(link).isSymbolicLink()) rmSync(link); } catch { /* none */ }
}

/** Make a NEW topic folder (`-2`, `-3` on a collision). The workspace must be a marked folder. */
export function createTopic(ws: string, requested: string, now: Date = new Date()): { topic: string; path: string } | { error: string } {
  if (!isWorkspace(ws)) return { error: `That folder is not a ${BRAND.slug} workspace.` };
  const bad = topicNameRefusal(requested);
  if (bad) return { error: bad };
  const base = topicSlug(requested, now);
  for (let n = 1; n < 1000; n++) {
    const topic = n === 1 ? base : `${base}-${n}`;
    const path = childOf(ws, topic);
    if (!path) return { error: "A topic is a folder name, not a path." };
    if (existsSync(path)) continue;
    try { mkdirSync(path); } catch (err) { return { error: `Could not make the topic folder: ${String(err)}` }; }
    ensureTopicInbox(ws, path);
    return { topic, path };
  }
  return { error: "No free topic folder name." };
}

/** What a launch with `topic` runs in: an existing topic exactly as named, else a new one. */
export function resolveTopic(ws: string, name: string, now?: Date): { topic: string; path: string; created: boolean } | { error: string } {
  if (!isWorkspace(ws)) return { error: `That folder is not a ${BRAND.slug} workspace.` };
  const bad = topicNameRefusal(name);
  if (bad) return { error: bad };
  const existing = listTopics(ws).find((t) => t.name === name.trim());
  if (existing) {
    const path = childOf(ws, existing.name);
    if (path) { ensureTopicInbox(ws, path); return { topic: existing.name, path, created: false }; }
  }
  const made = createTopic(ws, name, now);
  return "error" in made ? made : { ...made, created: true };
}

/**
 * Where a session started at `cwd` with `launch` really runs: a launch that names a `topic` for a
 * workspace runs in that topic's folder (made when new), and the topic NEVER rides on into the stored
 * launch. The ONE resolution every opener shares (the create route and `sessions.create`, which the
 * backlog, schedules and fan-out call directly), so a start that names no topic and one that does
 * cannot disagree about where the session is. A start with no topic runs at the workspace root, which
 * is allowed: its outbox and inbox are the workspace's own and the gallery lists them.
 */
export function resolveWorkspaceStart(cwd: string, launch: LaunchOpts | undefined):
  { cwd: string; launch: LaunchOpts | undefined; topicTab?: string } | { error: string } {
  if (launch?.topic === undefined) return { cwd, launch };
  const { topic, ...rest } = launch;
  const bare = Object.keys(rest).length ? rest : undefined;
  if (typeof topic !== "string" || !isWorkspace(cwd)) return { cwd, launch: bare };
  const r = resolveTopic(cwd, topic);
  if ("error" in r) return r;
  return { cwd: r.path, launch: bare, topicTab: fitTabName(r.topic) }; // the tab wears the topic: no summary call is bought for it (R-workspaces-007)
}

/**
 * How the phone addresses a file a session at `cwd` wrote under its own `.claude/`, and where that
 * target's rules live: the target id, its directory and name, and the path the artifact route
 * resolves. A topic is never a target of its own, so a session in `<ws>/<topic>` is addressed as the
 * WORKSPACE (`repoId`, `repoDir`, `repoName`) with the topic as the path's first segment: the same
 * `relPath` the gallery lists, which the download and the viewer then find. This is the ONE place that
 * rule lives: the turn-end notifications and auto-pull (`server/scan.ts`) both ask it, and a pull rule
 * is read from `repoDir`, the workspace's own, never from a topic folder that has none.
 */
export function transportFileRef(cwd: string, relPath: string): { repoId: string; repoDir: string; repoName: string; relPath: string } {
  const w = workspaceOfCwd(cwd);
  if (w?.topic) return { repoId: targetId(w.ws), repoDir: w.ws, repoName: readWorkspaceMarker(w.ws)?.name ?? basename(w.ws), relPath: `${w.topic}/${relPath}` };
  return { repoId: targetId(cwd), repoDir: cwd, repoName: (w && readWorkspaceMarker(cwd)?.name) || basename(cwd), relPath };
}
