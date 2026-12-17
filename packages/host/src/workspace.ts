/**
 * Workspaces (R-workspaces-001/003): a general-purpose folder beside the repos, where sessions work
 * on questions, research and documents instead of code.
 *
 * A folder is a workspace by an EXPLICIT marker, `<folder>/.claude/workspace.json`, never by shape:
 * a plain non-git folder can be one, and a repo is never one by accident. `repos.ts` checks the
 * marker BEFORE `.git`, so a workspace is one target and its topic subfolders are never walked as
 * repos. Git in a workspace is optional and always local: `git init`, a repo-local identity so a
 * commit never fails on a fresh machine, and no remote, ever, added from here.
 *
 * THIS FILE IS THE LEAF: the marker, "which workspace and topic does this cwd belong to" (the one
 * rule), the tab name and the git flag — what `repos.ts`, `files.ts` and the rest import. Making a
 * workspace is `workspacemake.ts`, the first-run default `workspacedefault.ts`, its backend choice
 * `workspacebackend.ts`, topics `workspacetopic.ts`, git `workspacegit.ts`, "Make it a repo"
 * `workspacepromote.ts`.
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { cleanTabTitle, MAX_TAB_CHARS } from "@waterplane/shared";
import { isPlainObject, writeTextAtomic } from "./jsonstore.js";
import { inRoots } from "./paths.js";

/** Where a workspace keeps its marker — the same `.claude/` that holds each topic's outbox and inbox. */
export const WORKSPACE_STATE = ".claude";
export const WORKSPACE_MARKER = `${WORKSPACE_STATE}/workspace.json`;
export const DEFAULT_WORKSPACE_NAME = "Workspace";
/** The state-dir file that remembers the first-run default workspace was handled (`workspacedefault.ts`); listed in `hoststore.ts`. */
export const DEFAULT_WORKSPACE_FILE = "default-workspace.json";

export interface WorkspaceMarker {
  v: 1;
  name: string;
  /** `local` = a git folder with no remote; `none` = the person's own folder, no git feature at all. */
  git: "local" | "none";
}

/**
 * The marker of a folder, or null when it is not a workspace (absent, unreadable or not ours).
 *
 * A PLAIN read: this is a probe the discovery scan runs on every folder with a `.claude` entry, and
 * `readJsonGuarded` would RENAME a file that does not parse to `*.corrupt-<ts>` — fine for a store the
 * host owns, wrong for a file in a folder it does not (a hand-edited marker with a trailing comma, or
 * another tool's `.claude/workspace.json` in somebody's repo). Anything unexpected is "not a workspace".
 */
export function readWorkspaceMarker(dir: string): WorkspaceMarker | null {
  let text: string;
  try { text = readFileSync(join(dir, WORKSPACE_MARKER), "utf8"); } catch { return null; }
  return parseMarker(text);
}

/** `readWorkspaceMarker` for a walk that must not block the loop (a folder on a slow filesystem). */
export async function readWorkspaceMarkerAsync(dir: string): Promise<WorkspaceMarker | null> {
  let text: string;
  try { text = await readFile(join(dir, WORKSPACE_MARKER), "utf8"); } catch { return null; }
  return parseMarker(text);
}

function parseMarker(text: string): WorkspaceMarker | null {
  let m: unknown;
  try { m = JSON.parse(text); } catch { return null; }
  if (!isPlainObject(m)) return null;
  const o = m as Partial<WorkspaceMarker>;
  if (o.v !== 1 || typeof o.name !== "string" || !o.name) return null;
  // Only an explicit "local" is a choice to have the host commit here. Anything else (absent, `false`,
  // "off", another tool's marker) reads as "none": a folder the person `git init`ed themselves is never
  // committed in behind their back.
  return { v: 1, name: o.name, git: o.git === "local" ? "local" : "none" };
}

export const isWorkspace = (dir: string): boolean => readWorkspaceMarker(dir) !== null;

/**
 * A folder name as a tab name that ALWAYS fits the strip (R-workspaces-007: a workspace tab is named
 * by its folder and never by a call). `cleanTabTitle` refuses what it cannot cut by words — one word
 * longer than the strip, such as a 40-character topic slug — and a refusal here would hand the tab to
 * the paid summary call. So an unfit name is CLIPPED (at a hyphen when there is one past the first
 * few letters), never refused, and the result reads back unchanged through `cleanTabTitle`, which is
 * what `loadSummary` runs it through after a restart.
 */
export function fitTabName(name: string): string {
  const clean = cleanTabTitle(name);
  if (clean) return clean;
  let s = name.replace(/…|\.{2,}/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_TAB_CHARS);
  const cut = s.lastIndexOf("-");
  if (cut >= 8) s = s.slice(0, cut);
  while (/[-\s.]$/.test(s)) s = s.slice(0, -1); // a loop, not `+$`: that regex is quadratic on a long run
  return cleanTabTitle(s) ?? DEFAULT_WORKSPACE_NAME;
}

/**
 * The workspace a session's cwd belongs to (the cwd itself, or its parent when it is a topic) with the
 * topic's folder name, else null. THE one rule: the tab name, the workspace-session test, the session-end
 * commit and the transport reference all ask it, so they cannot disagree about where a cwd lives.
 */
export function workspaceOfCwd(cwd: string): { ws: string; topic: string | null } | null {
  if (isWorkspace(cwd)) return { ws: cwd, topic: null };
  const up = dirname(cwd);
  return isWorkspace(up) ? { ws: up, topic: basename(cwd) } : null;
}

/** True when `cwd` is a workspace or a topic folder of one: a session there is a workspace session. */
export const isWorkspaceCwd = (cwd: string): boolean => workspaceOfCwd(cwd) !== null;

/**
 * The name a session started at `cwd` wears when `cwd` is a workspace (its name) or a topic of one
 * (the topic), else null. Read off the marker — never a model call (R-workspaces-007) — and always a
 * name that fits the tab strip (`fitTabName`).
 */
export function workspaceTabName(cwd: string): string | null {
  const w = workspaceOfCwd(cwd);
  if (!w) return null;
  return fitTabName(w.topic === null ? (readWorkspaceMarker(w.ws)?.name ?? basename(w.ws)) : w.topic);
}

/**
 * True when the workspace keeps local git: the marker CHOSE it (`git: "local"`) and the folder has a
 * `.git`. The one reading behind the wire's `git` flag and the session-end commit, so a `git: "none"`
 * folder the person later `git init`s themselves is never committed to behind their back.
 */
export const workspaceGit = (dir: string): boolean => readWorkspaceMarker(dir)?.git === "local" && existsSync(join(dir, ".git"));

export function writeMarker(dir: string, m: WorkspaceMarker): void {
  mkdirSync(join(dir, WORKSPACE_STATE), { recursive: true });
  writeTextAtomic(join(dir, WORKSPACE_MARKER), JSON.stringify(m, null, 2) + "\n");
}

/** `path` as a marked workspace inside one of the roots (realpath-resolved), else null. */
export function workspaceIn(root: string, path: string): string | null {
  const dir = inRoots(root, path);
  return dir && isWorkspace(dir) ? dir : null;
}
