/**
 * What the requirements sheet reads: the area files as items, and how far behind the list is —
 * computed the way the setup row computes it (`requirements.mts`), so the sheet and the row cannot
 * say two different numbers. Reads only; it never runs the build and never spends a token.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir as readdirAsync, stat as statAsync } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { PluginRepoScope } from "@waterplane/shared";
import { REQ_DIR_REL, REQ_STALE_PROMPTS, REQ_STATE_REL, claudeConfigDirFromEnv, parseRequirementsArea, transcriptDirName } from "@waterplane/shared";
import type { ReqCommit, ReqItem, ReqList, ReqSummary } from "../shared/methods.mjs";
import { countDecisions } from "./decisions.mjs";
import { UPDATE_SCRIPT, commitsSinceAsync, isSetUp, promptsSinceAsync, readState, readStateAsync } from "./requirements.mjs";

const execFileP = promisify(execFile);

/** Every area file, in name order. A README is the index, never an area. */
export function readItems(scope: PluginRepoScope): { items: ReqItem[]; areas: string[] } {
  const names = (scope.listDir(REQ_DIR_REL) ?? [])
    .filter((e) => !e.dir && e.name.endsWith(".md") && e.name !== "README.md")
    .map((e) => e.name).sort();
  const items: ReqItem[] = [];
  const areas: string[] = [];
  for (const n of names) {
    const area = n.replace(/\.md$/, "");
    areas.push(area);
    items.push(...parseRequirementsArea(area, scope.readFile(`${REQ_DIR_REL}/${n}`, 2_000_000) ?? ""));
  }
  return { items, areas };
}

const SHA = /^[0-9a-f]{7,40}$/;
const clip = (s: string) => (s.length > SUBJECT_CHARS ? `${s.slice(0, SUBJECT_CHARS - 1)}…` : s);
/** A fuse on one `git log`'s argument list, far above any real list (this repo's names ~1,350). */
export const MAX_SHAS = 5000;
/** A subject is one line on a phone; some here are whole paragraphs. */
const SUBJECT_CHARS = 200;
/** The most one-sha `git log` runs the fallback keeps in flight. */
export const FALLBACK_PARALLEL = 8;

/**
 * The subject and date of each sha an item names, in ONE `git log --no-walk` (async, 5 s fuse). A sha
 * this repo does not know is ABSENT (the sheet says so); any failure is `{}`, never a partial guess.
 */
export async function commitFacts(worktree: string, shas: readonly string[]): Promise<Record<string, ReqCommit>> {
  const uniq = [...new Set(shas.filter((s) => SHA.test(s)))].slice(0, MAX_SHAS);
  if (!uniq.length) return {};
  const log = async (shas: string[]) => (await execFileP("git", ["-C", worktree, "log", "--no-walk", "--ignore-missing", "--format=%H%x09%cs%x09%s", ...shas],
    { encoding: "utf8", timeout: 5000, maxBuffer: 4_000_000 })).stdout.split("\n").filter(Boolean).map((l) => l.split("\t"));
  const res: Record<string, ReqCommit> = {};
  const put = (sha: string, lines: string[][]) => {
    const hit = lines.find((l) => l[0]!.startsWith(sha));
    if (hit) res[sha] = { sha: hit[0]!, date: hit[1] ?? "", subject: clip(hit.slice(2).join("\t")) };
  };
  try {
    const lines = await log(uniq);
    for (const sha of uniq) put(sha, lines);
  } catch {
    // One ambiguous or unreadable sha fails the whole `git log`: ask again one sha at a time, so the
    // others keep their facts and only the bad one is absent. A sha naming several commits is absent too.
    // At most FALLBACK_PARALLEL `git log` at once (one process per sha, all together, is what it used to do).
    let next = 0;
    const worker = async () => {
      for (let i = next++; i < uniq.length; i = next++) {
        const sha = uniq[i]!;
        try { const lines = await log([sha]); if (lines.length === 1) put(sha, lines); } catch { /* absent */ }
      }
    };
    await Promise.all(Array.from({ length: Math.min(FALLBACK_PARALLEL, uniq.length) }, worker));
  }
  return res;
}

/** The launcher chip's answer: area files only, no transcript scan (it is asked once per repo on mount). */
export function summaryOf(scope: PluginRepoScope): ReqSummary {
  const setUp = isSetUp(scope.worktree);
  const built = !!readState(scope.worktree)?.lastRun;
  const { items } = readItems(scope);
  return { setUp, built, requested: items.filter((i) => i.status === "requested").length, total: items.length, decisions: countDecisions(scope) };
}

/** Everything the list reads that can change, as one string: the area files, the state file, every
 *  transcript's size+mtime (an append moves the file, not the directory) and HEAD. Stats only — no reads. */
async function signature(scope: PluginRepoScope): Promise<string> {
  const wt = scope.worktree;
  const st = async (p: string) => { try { const s = await statAsync(p); return `${s.size}:${s.mtimeMs}`; } catch { return "-"; } };
  const names = (scope.listDir(REQ_DIR_REL) ?? []).filter((e) => !e.dir && e.name.endsWith(".md") && e.name !== "README.md").map((e) => e.name).sort();
  const tdir = join(claudeConfigDirFromEnv(process.env, homedir()), "projects", transcriptDirName(wt));
  let tfiles: string[] = [];
  try { tfiles = (await readdirAsync(tdir)).filter((f) => f.endsWith(".jsonl")).sort(); } catch { /* none */ }
  const head = await execFileP("git", ["-C", wt, "rev-parse", "HEAD"], { encoding: "utf8", timeout: 5000 }).then((r) => r.stdout.trim(), () => "?");
  const parts = await Promise.all([
    ...names.map(async (n) => `${n}=${await st(join(wt, REQ_DIR_REL, n))}`),
    st(join(wt, REQ_STATE_REL)),
    ...tfiles.map(async (f) => `${f}=${await st(join(tdir, f))}`),
  ]);
  return `${head}|${parts.join("|")}`;
}

const cache = new Map<string, { sig: string; list: Promise<ReqList> }>();
/** Worktrees kept in `cache`; the least recently asked go first (a removed repo's entry ages out). */
export const MAX_CACHED_LISTS = 32;

/** The sheet's list, off the event loop and memoised on what it reads (`signature`): a repeat with nothing
 *  changed costs a few stats and one `rev-parse`. `setUp`/`scriptFound`/`decisions` are cheap and always fresh. */
export async function listOf(scope: PluginRepoScope): Promise<ReqList> {
  const wt = scope.worktree;
  const sig = await signature(scope);
  let hit = cache.get(wt);
  if (!hit || hit.sig !== sig) {
    const list = compute(scope);
    const fresh = { sig, list };
    hit = fresh;
    list.catch(() => { if (cache.get(wt) === fresh) cache.delete(wt); });
  }
  cache.delete(wt); cache.set(wt, hit); // most recent last
  while (cache.size > MAX_CACHED_LISTS) cache.delete(cache.keys().next().value as string);
  const list = await hit.list;
  return { ...list, setUp: isSetUp(wt), scriptFound: existsSync(UPDATE_SCRIPT), decisions: countDecisions(scope) };
}

/** What one part may weigh: well under the 512 KB a plugin call may answer, with room for the head fields. */
export const PART_BYTES = 300 * 1024;
/** What one resolved commit can add at most: two shas, a date, a clipped subject (up to 3 bytes a char) and its keys. */
const COMMIT_BYTES = 800;

/** An item's weight, counted with the commits it names. */
const weighItem = (it: ReqItem) => Buffer.byteLength(JSON.stringify(it), "utf8") + it.shipped.filter((s) => SHA.test(s)).length * COMMIT_BYTES;

/** The items cut into parts by weight. Depends on the items alone, so
 *  two calls over the same files cut the same way. Always at least one part, even with no items. */
export function cutParts<T>(items: readonly T[], weigh: (it: T) => number, max = PART_BYTES): T[][] {
  const out: T[][] = [[]];
  let size = 0;
  for (const it of items) {
    const w = weigh(it);
    if (size && size + w > max) { out.push([]); size = 0; }
    out.at(-1)!.push(it);
    size += w;
  }
  return out;
}

/** One part of the list. Part 0 carries the true head (how far behind, …); a later part reads only the area
 *  files and its own commits — the transcript scan is not paid once per part, and the phone keeps part 0's head. */
export async function partOf(scope: PluginRepoScope, part: number): Promise<ReqList> {
  const head: ReqList = part === 0 ? await listOf(scope) : {
    repoName: scope.name, setUp: true, scriptFound: true, lastRun: null, lastCostUsd: null,
    promptsBehind: null, commitsBehind: null, stalePrompts: REQ_STALE_PROMPTS, ...readItems(scope), commits: {}, decisions: 0,
  };
  const parts = cutParts(head.items, weighItem);
  const items = parts[part] ?? [];
  const version = createHash("sha256").update(JSON.stringify(head.items)).digest("hex").slice(0, 16);
  return { ...head, items, commits: await commitFacts(scope.worktree, items.flatMap((i) => i.shipped)), parts: parts.length, version };
}

async function compute(scope: PluginRepoScope): Promise<ReqList> {
  const wt = scope.worktree;
  const state = await readStateAsync(wt);
  const built = !!state?.lastRun;
  const { items, areas } = readItems(scope);
  const [promptsBehind, commitsBehind, commits] = await Promise.all([
    promptsSinceAsync(wt, built ? state?.promptsThrough : null),
    commitsSinceAsync(wt, built ? state?.commitsThrough : null),
    commitFacts(wt, items.flatMap((i) => i.shipped)),
  ]);
  return {
    repoName: scope.name,
    setUp: isSetUp(wt),
    scriptFound: existsSync(UPDATE_SCRIPT),
    lastRun: state?.lastRun ?? null,
    lastCostUsd: typeof state?.lastCostUsd === "number" ? state.lastCostUsd : null,
    promptsBehind, commitsBehind,
    stalePrompts: REQ_STALE_PROMPTS,
    items, areas, commits,
    decisions: countDecisions(scope),
  };
}
