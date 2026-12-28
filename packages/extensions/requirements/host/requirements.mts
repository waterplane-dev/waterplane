/**
 * The requirements list as a setup row: is it set up in this repo, and how far
 * behind the person's prompts is it?
 *
 * The list itself is built by `scripts/requirements/update.mjs` (a cheap-model
 * extract, a stronger merge, applied as ops, left as an uncommitted diff). This
 * module never runs it and never spends a token: the row SAYS the command, and
 * the phone hands it to that repo's agent as a prompt a person reads first —
 * nothing applies itself. The format, the prompt filter and the preset text are
 * `@waterplane/shared`'s `requirements.mts`, so what this counts is what the build
 * reads.
 *
 * An in-repo extension (`packages/extensions/requirements/`): `index.mts`
 * contributes this row and its fix through `api.setupCheck`/`api.setupFix`;
 * it imports `@waterplane/shared` and node only, never a host module.
 *
 * Opt-in by construction. Not set up is NO ROW at all: the offer lives on the
 * Opt-ins region (`shared/optins.ts`, which runs this extension's `requirements`
 * fix), and a second copy of it here was the same offer twice. Once set up,
 * falling `REQ_STALE_PROMPTS` behind is a warn: the person asked for this list.
 */
import { execFile, execFileSync } from "node:child_process";
import { closeSync, constants, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, rmdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { open as openAsync, readFile as readFileAsync, readdir as readdirAsync, stat as statAsync } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { StringDecoder } from "node:string_decoder";
import { promisify } from "node:util";
import type { ComplianceCheck, RequirementsState, TranscriptPrompt } from "@waterplane/shared";
import { DECISIONS_DIR_REL, DECISIONS_README, DECISIONS_SKILL, DECISIONS_SKILL_REL } from "./decisionsskill.mjs";
import {
  BRAND, REQ_DIR_REL, claudeConfigDirFromEnv, REQ_SKILL_REL, REQ_STALE_PROMPTS, REQ_STATE_REL,
  countRequirements, promptSeen, requirementsSkillText, transcriptDirName, transcriptPrompt,
} from "@waterplane/shared";

/**
 * The build script, resolved from this module. Two layouts reach it, at two
 * depths: the source (`packages/extensions/requirements/host/`, tsx dev) and
 * the build (`packages/host/dist/extensions/requirements/host/`, see
 * `packages/host/tsconfig.extensions.json`). The first that exists wins; with
 * neither, the source layout's path, so the row can name where it looked.
 * Pinned from both by `packages/host/test/requirementsscript.test.mjs`.
 */
export const UPDATE_SCRIPT_CANDIDATES = [
  "../../../../scripts/requirements/update.mjs",
  "../../../../../../scripts/requirements/update.mjs",
].map((rel) => fileURLToPath(new URL(rel, import.meta.url)));
export const UPDATE_SCRIPT = UPDATE_SCRIPT_CANDIDATES.find((p) => existsSync(p)) ?? UPDATE_SCRIPT_CANDIDATES[0]!;
/** How the row and the preset spell the run. `.` because the agent runs it from the repo root. */
export const UPDATE_CMD = `node ${shellQuote(UPDATE_SCRIPT)} .`;
/**
 * Double quotes keep a path with spaces one argument in sh, cmd and PowerShell alike; a plain path is left bare.
 * Where `\` is an escape (sh), a path holding one is quoted and the backslash doubled, so `/a b/c\$d` reaches
 * the script as written; on Windows `\` is the separator and stays as it is.
 */
export function shellQuote(p: string, platform: string = process.platform): string {
  const win = platform === "win32";
  if ((win ? /^[A-Za-z0-9_.\/:@%+=,\\-]+$/ : /^[A-Za-z0-9_.\/:@%+=,-]+$/).test(p)) return p;
  return `"${p.replace(win ? /(["$`])/g : /(["$`\\])/g, "\\$1")}"`;
}

// ── counting prompts without re-reading gigabytes ──────────────────────────
//
// The sweep visits every repo every few hours and the app's own transcript folder
// is over a gigabyte. Transcripts are append-only JSONL, so each file is read
// once and afterwards only from the byte it had reached. A file that SHRANK was
// rewritten and is read again from the start.

interface FileScan { size: number; tail: string; dec: StringDecoder; prompts: TranscriptPrompt[]; pw: number; weight: number }
const scans = new Map<string, FileScan>();
/**
 * The scan cache is bounded by what it HOLDS (parsed prompt text, the unfinished line, a fixed cost per
 * file), not by how many files it has seen: a cap on files evicts a long walk's early files before the
 * next sweep reaches them (a repo with more transcripts than the cap re-read every byte on every check),
 * and a file with no prompts costs next to nothing. Least recently scanned go first.
 * `scanLimits` is mutable only so a test can shrink it.
 */
export const scanLimits = {
  /** Estimated bytes kept across every repo's scans. */
  maxWeight: 64 * 1024 * 1024,
  /** The most bytes one read allocates; a large unread tail is folded in pieces. */
  readChunk: 4 * 1024 * 1024,
};
const FILE_COST = 400, PROMPT_COST = 200;
let scanWeight = 0;
const freshScan = (): FileScan => ({ size: 0, tail: "", dec: new StringDecoder("utf8"), prompts: [], pw: 0, weight: 0 });
function remember(path: string, s: FileScan): void {
  const old = scans.get(path);
  if (old) { scanWeight -= old.weight; scans.delete(path); }
  s.weight = FILE_COST + s.pw + s.tail.length * 2;
  scanWeight += s.weight;
  scans.set(path, s);
  while (scanWeight > scanLimits.maxWeight && scans.size > 1) {
    const k = scans.keys().next().value as string;
    scanWeight -= scans.get(k)!.weight; scans.delete(k);
  }
}
/** What the cache holds, for the test that pins its bound. */
export function scanCacheStats(): { files: number; weight: number } { return { files: scans.size, weight: scanWeight }; }
export function clearScanCache(): void { scans.clear(); scanWeight = 0; }

function scanFile(path: string, session: string): TranscriptPrompt[] {
  let size: number;
  try { size = statSync(path).size; } catch { return []; }
  let s = scans.get(path);
  if (!s || size < s.size) s = freshScan();
  if (size > s.size) {
    const fd = openSync(path, "r");
    try {
      while (s.size < size) {
        const buf = Buffer.alloc(Math.min(scanLimits.readChunk, size - s.size));
        const n = readSync(fd, buf, 0, buf.length, s.size);
        if (n <= 0) break;
        ingest(s, buf.subarray(0, n), s.size + n, session);
      }
    } finally { closeSync(fd); }
  }
  remember(path, s);
  return s.prompts;
}

/** The appended bytes, folded into the file's scan (shared by the sync and async readers). */
function ingest(s: FileScan, buf: Buffer, size: number, session: string): void {
  const lines = (s.tail + s.dec.write(buf)).split("\n");
  s.tail = lines.pop() ?? ""; // a line still being written
  for (const line of lines) {
    if (!line) continue;
    try { const p = transcriptPrompt(JSON.parse(line), session); if (p) { s.prompts.push(p); s.pw += PROMPT_COST + p.text.length * 2; } } catch { /* torn line */ }
  }
  s.size = size;
}

/** One async scan per file at a time: a second caller waits for the first and then reads only what is new. */
const scanLocks = new Map<string, Promise<unknown>>();

/** `scanFile` off the event loop: same state, same result, `fs.promises`. Scans of one file are SERIALISED
 *  (a caller that arrived mid-read used to return the other scan's half-folded prompts, a count below the
 *  truth); a sync scan may still move the shared state between two awaits, so each read starts from wherever
 *  `s.size` is now and a read that lost that race is dropped, never folded twice. */
function scanFileAsync(path: string, session: string): Promise<TranscriptPrompt[]> {
  const run = (scanLocks.get(path) ?? Promise.resolve()).then(() => scanFileAsyncNow(path, session));
  const tail = run.then(() => undefined, () => undefined);
  scanLocks.set(path, tail);
  void tail.then(() => { if (scanLocks.get(path) === tail) scanLocks.delete(path); });
  return run;
}

async function scanFileAsyncNow(path: string, session: string): Promise<TranscriptPrompt[]> {
  let size: number;
  try { size = (await statAsync(path)).size; } catch { return []; }
  let s = scans.get(path);
  if (!s || size < s.size) s = freshScan();
  if (size > s.size) {
    const fh = await openAsync(path, "r");
    try {
      while (s.size < size) {
        const from = s.size;
        const buf = Buffer.alloc(Math.min(scanLimits.readChunk, size - from));
        const { bytesRead } = await fh.read(buf, 0, buf.length, from);
        if (bytesRead <= 0) break;
        if (s.size !== from) continue; // a sync scan folded these bytes while this read waited
        ingest(s, buf.subarray(0, bytesRead), from + bytesRead, session);
      }
    } finally { await fh.close(); }
  }
  remember(path, s);
  return s.prompts;
}

/** The person's prompts in this directory's transcripts after `since` (ISO), deduped as the build dedupes. */
export function promptsSince(worktree: string, since: string | null | undefined): number | null {
  const dir = join(claudeConfigDirFromEnv(process.env, homedir()), "projects", transcriptDirName(worktree));
  let files: string[];
  try { files = readdirSync(dir).filter((f) => f.endsWith(".jsonl")); } catch { return null; }
  const seen = new Set<string>();
  let n = 0;
  for (const f of files) {
    const path = join(dir, f);
    // A file untouched since the mark cannot hold a newer prompt.
    if (since) { try { if (statSync(path).mtime.toISOString() <= since) continue; } catch { continue; } }
    for (const p of scanFile(path, f.replace(/\.jsonl$/, ""))) {
      if (since && p.ts <= since) continue;
      if (!promptSeen(seen, p)) n++;
    }
  }
  return n;
}

/** `promptsSince` off the event loop — the sheet's path. The setup row keeps the sync one (its output is pinned). */
export async function promptsSinceAsync(worktree: string, since: string | null | undefined): Promise<number | null> {
  const dir = join(claudeConfigDirFromEnv(process.env, homedir()), "projects", transcriptDirName(worktree));
  let files: string[];
  try { files = (await readdirAsync(dir)).filter((f) => f.endsWith(".jsonl")); } catch { return null; }
  const seen = new Set<string>();
  let n = 0;
  for (const f of files) {
    const path = join(dir, f);
    if (since) { try { if ((await statAsync(path)).mtime.toISOString() <= since) continue; } catch { continue; } }
    for (const p of await scanFileAsync(path, f.replace(/\.jsonl$/, ""))) {
      if (since && p.ts <= since) continue;
      if (!promptSeen(seen, p)) n++;
    }
  }
  return n;
}

const GIT_MS = 5000;
const execFileP = promisify(execFile);
/** `commitsThrough` comes from the repo's committed `.state.json`: only a hex sha
 *  reaches git's argv (a `--flag` there would be read as an option), and a value
 *  that is not one answers null — never a count from the wrong anchor. */
const SHA_RE = /^[0-9a-f]{7,40}$/;
const revListArgs = (worktree: string, sha: string | null | undefined): string[] | null => {
  if (sha && !SHA_RE.test(sha)) return null;
  return ["-C", worktree, "rev-list", "--count", sha ? `${sha}..HEAD` : "HEAD"];
};

export function commitsSince(worktree: string, sha: string | null | undefined): number | null {
  const args = revListArgs(worktree, sha);
  if (!args) return null;
  try {
    const n = Number(execFileSync("git", args, { encoding: "utf8", timeout: GIT_MS, stdio: ["ignore", "pipe", "ignore"] }).trim());
    return Number.isFinite(n) ? n : null;
  } catch { return null; }
}

export async function commitsSinceAsync(worktree: string, sha: string | null | undefined): Promise<number | null> {
  const args = revListArgs(worktree, sha);
  if (!args) return null;
  try {
    const n = Number((await execFileP("git", args, { encoding: "utf8", timeout: GIT_MS })).stdout.trim());
    return Number.isFinite(n) ? n : null;
  } catch { return null; }
}

export function readState(worktree: string): RequirementsState | null {
  try { return JSON.parse(readFileSync(join(worktree, REQ_STATE_REL), "utf8")) as RequirementsState; } catch { return null; }
}

export async function readStateAsync(worktree: string): Promise<RequirementsState | null> {
  try { return JSON.parse(await readFileAsync(join(worktree, REQ_STATE_REL), "utf8")) as RequirementsState; } catch { return null; }
}

/**
 * How long the CLI keeps transcripts (`cleanupPeriodDays`, default 30). The list
 * is built FROM them, so a prompt older than this that no run read is gone.
 */
function retentionDays(): number {
  try {
    const v = JSON.parse(readFileSync(join(claudeConfigDirFromEnv(process.env, homedir()), "settings.json"), "utf8")).cleanupPeriodDays;
    return typeof v === "number" && v > 0 ? v : 30;
  } catch { return 30; }
}

/** The row's own "is it set up" rule — the skill file or a state file. */
export const isSetUp = (worktree: string): boolean =>
  existsSync(join(worktree, REQ_SKILL_REL)) || readState(worktree) != null;

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// ── the row ────────────────────────────────────────────────────────────────

/** The row, or `null` where the list is not set up (the offer is an opt-in, not a row). */
export function requirementsCheck(worktree: string): ComplianceCheck | null {
  const id = "requirements";
  const label = "Requirements list";
  const skill = existsSync(join(worktree, REQ_SKILL_REL));
  const state = readState(worktree);
  if (!skill && !state) return null;
  if (!existsSync(UPDATE_SCRIPT)) {
    return { id, label, status: "warn", fix: null,
      detail: `Set up, but this host cannot find its build script at ${UPDATE_SCRIPT}.` };
  }
  const keep = retentionDays();
  const retention = keep <= 30
    ? ` The CLI deletes transcripts after ${keep} days (cleanupPeriodDays in ~/.claude/settings.json), and this list is built from them — raise it, or build at least that often.`
    : "";
  const built = !!state?.lastRun;
  const prompts = promptsSince(worktree, built ? state?.promptsThrough : null);
  const commits = commitsSince(worktree, built ? state?.commitsThrough : null);
  const since = [prompts == null ? null : plural(prompts, "prompt"), commits == null ? null : plural(commits, "commit")]
    .filter(Boolean).join(" and ");
  if (!built) {
    return { id, label, status: "warn", fix: null,
      detail: `Set up, never built${since ? ` — ${since} to read` : ""}. Build it from the repo root: ${UPDATE_CMD}${retention}` };
  }
  let items = { requested: 0, shipped: 0, superseded: 0, dropped: 0 };
  try {
    const dir = join(worktree, REQ_DIR_REL);
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "README.md")) {
      const c = countRequirements(readFileSync(join(dir, f), "utf8"));
      items = { requested: items.requested + c.requested, shipped: items.shipped + c.shipped,
        superseded: items.superseded + c.superseded, dropped: items.dropped + c.dropped };
    }
  } catch { /* no area files yet */ }
  const total = items.requested + items.shipped + items.superseded + items.dropped;
  const cost = typeof state!.lastCostUsd === "number" ? ` for $${state!.lastCostUsd.toFixed(2)}` : "";
  const head = `${plural(total, "item")} — ${items.requested} requested, ${items.shipped} shipped, ` +
    `${items.superseded + items.dropped} superseded or dropped. Built ${state!.lastRun!.slice(0, 10)}${cost}` +
    `${since ? `; ${since} since` : ""}.`;
  const behind = (prompts ?? 0) >= REQ_STALE_PROMPTS;
  return behind
    ? { id, label, status: "warn", fix: null, detail: `${head} Update it from the repo root: ${UPDATE_CMD}${retention}` }
    : { id, label, status: "pass", fix: null, detail: head + retention };
}

/**
 * The `requirements` fix: the preset and an index stub, each only when absent.
 * No model call, no `.state.json` — the first build writes that, and its
 * absence is how the row tells "set up" from "built".
 *
 * All or nothing: every target is checked first, both files are written to a temp name beside their
 * target, and only then linked into place. A refusal or a failed write removes what this call made (temps,
 * folders it created, a file it had already linked) and says so; it never leaves one of the two behind.
 */
export function scaffoldRequirements(worktree: string): string[] {
  const jobs: { rel: string; file: string; text: string }[] = [];
  const skill = join(worktree, REQ_SKILL_REL);
  if (!existsSync(skill) && !lstatOrNull(skill)) jobs.push({ rel: REQ_SKILL_REL, file: skill, text: requirementsSkillText(UPDATE_CMD) });
  const readme = join(worktree, REQ_DIR_REL, "README.md");
  if (!existsSync(readme) && !lstatOrNull(readme)) {
    jobs.push({ rel: `${REQ_DIR_REL}/README.md`, file: readme, text: `# Requirements\n\nNot built yet. ${BRAND.name}'s setup checklist says how to build it; the format is in ` +
      `\`${REQ_SKILL_REL}\`.\n` });
  }
  writeAllInside(worktree, jobs);
  return jobs.map((j) => j.rel);
}

/**
 * The `decisions` fix: the skill and a README for `docs/decisions/`, each only when absent, all or
 * nothing like the requirements preset. No model call: records are written later by whoever decides.
 */
export function scaffoldDecisions(worktree: string): string[] {
  const jobs: { rel: string; file: string; text: string }[] = [];
  for (const [rel, text] of [[DECISIONS_SKILL_REL, DECISIONS_SKILL], [`${DECISIONS_DIR_REL}/README.md`, DECISIONS_README]] as const) {
    const file = join(worktree, rel);
    if (!existsSync(file) && !lstatOrNull(file)) jobs.push({ rel, file, text });
  }
  writeAllInside(worktree, jobs);
  return jobs.map((j) => j.rel);
}

/** Is the agent told to write records here? The skill file is what tells it; an empty folder does not. */
export const decisionsSetUp = (worktree: string): boolean => existsSync(join(worktree, DECISIONS_SKILL_REL));

const lstatOrNull = (p: string) => { try { return lstatSync(p); } catch { return null; } };

/** `real` is the repo root or a path under it (both realpath-resolved). */
const within = (root: string, real: string) => real === root || real.startsWith(root + sep);

/**
 * Check the folders above `file`: a component that exists must be a folder that resolves INSIDE the repo
 * (a link to another folder of the repo is fine; one that leaves it, dangles or is a file is refused).
 * Returns the components that do not exist yet. Reads only.
 */
function checkParents(worktree: string, root: string, file: string): string[] {
  const rel = file.slice(worktree.length).split(/[\\/]/).filter(Boolean);
  const missing: string[] = [];
  let cur = worktree;
  for (const part of rel.slice(0, -1)) {
    cur = join(cur, part);
    if (missing.length) { missing.push(cur); continue; }
    const st = lstatOrNull(cur);
    if (!st) { missing.push(cur); continue; }
    let real: string;
    try { real = realpathSync(cur); } catch { throw new Error(`${cur} is a broken link — refusing to write through it`); }
    if (!within(root, real)) throw new Error(`${cur} resolves outside the repo — refusing`);
    if (!statSync(real).isDirectory()) throw new Error(`${cur} is not a folder — refusing to write through it`);
  }
  return missing;
}

/**
 * Write NEW files, all or none. Every parent is realpath-compared to the root (in-repo links are followed,
 * outside ones refused), then each file goes to a temp name beside its target (flag `wx`) and is hard-linked
 * into place — `link` fails on an existing name, so nothing is ever overwritten or written through a link.
 */
function writeAllInside(worktree: string, jobs: { file: string; text: string }[]): void {
  if (!jobs.length) return;
  const root = realpathSync(worktree);
  const missing = jobs.flatMap((j) => checkParents(worktree, root, j.file));
  const made: string[] = [], temps: string[] = [], linked: string[] = [];
  const undo = (): string[] => {
    const left: string[] = [];
    for (const f of linked.reverse()) { try { unlinkSync(f); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") left.push(f); } }
    for (const t of temps) { try { unlinkSync(t); } catch { /* never made */ } }
    for (const d of made.reverse()) { try { rmdirSync(d); } catch { /* not empty: someone else's file landed in it */ } }
    return left;
  };
  try {
    for (const dir of [...new Set(missing)].sort((a, b) => a.length - b.length)) {
      mkdirSync(dir); made.push(dir);
      if (!within(root, realpathSync(dir))) throw new Error(`${dir} resolves outside the repo — refusing`);
    }
    for (const j of jobs) {
      const tmp = `${j.file}.${process.pid}.${Date.now().toString(36)}.tmp`;
      writeFileSync(tmp, j.text, { flag: "wx" }); temps.push(tmp);
    }
    jobs.forEach((j, i) => {
      try { linkSync(temps[i]!, resolve(j.file)); }
      catch (e) { // a filesystem without hard links: an exclusive copy is the same no-overwrite guarantee
        if ((e as NodeJS.ErrnoException).code === "EEXIST") throw e;
        copyFileSync(temps[i]!, resolve(j.file), constants.COPYFILE_EXCL);
      }
      linked.push(j.file);
    });
  } catch (e) {
    const left = undo();
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(left.length ? `${msg} (rolling back failed: ${left.join(", ")} was written and is still there)` : `${msg} (nothing was written)`);
  }
  for (const t of temps) { try { unlinkSync(t); } catch { /* a stray temp name is harmless */ } }
}
