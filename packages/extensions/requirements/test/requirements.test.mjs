/**
 * The requirements extension's host half on a fixture repo: the setup tap never writes through a symlink
 * or outside the worktree, the printed command survives a path with spaces, a bad sha no longer blanks every
 * commit fact, and the per-repo caches are bounded. Also the `claude` the build script runs, and the
 * manifest's declared apiVersion.
 *
 *     REQ_DIST=<scratch build of tsconfig.extensions.json> node --test packages/extensions/requirements/test/requirements.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const D = process.env.REQ_DIST ?? "../../../host/dist/extensions/requirements";
const req = await import(`${D}/host/requirements.mjs`);
const list = await import(`${D}/host/list.mjs`);
const { claudeCommand } = await import("../../../../scripts/requirements/claudebin.mjs");

const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), "wp-req-")));

test("setup refuses a symlinked docs/requirements and writes nothing outside the worktree", () => {
  const wt = tmp(), outside = tmp();
  mkdirSync(join(wt, "docs"));
  symlinkSync(outside, join(wt, "docs/requirements"));
  assert.throws(() => req.scaffoldRequirements(wt), /link|outside/);
  assert.equal(existsSync(join(outside, "README.md")), false);
});

test("setup refuses a symlinked .claude/skills and a symlinked SKILL.md target", () => {
  const wt = tmp(), outside = tmp();
  mkdirSync(join(wt, ".claude"));
  symlinkSync(outside, join(wt, ".claude/skills"));
  assert.throws(() => req.scaffoldRequirements(wt), /link|outside/);
  assert.equal(existsSync(join(outside, "requirements")), false);
  const wt2 = tmp(), victim = join(tmp(), "victim.txt");
  writeFileSync(victim, "keep");
  mkdirSync(join(wt2, ".claude/skills/requirements"), { recursive: true });
  symlinkSync(victim, join(wt2, ".claude/skills/requirements/SKILL.md")); // dangling-or-not link at the file itself
  req.scaffoldRequirements(wt2);
  assert.equal(readFileSync(victim, "utf8"), "keep");
});

test("setup follows a link that stays inside the repo and refuses one that leaves it", { skip: process.platform === "win32" }, () => {
  const wt = tmp();
  mkdirSync(join(wt, "real-docs"));
  mkdirSync(join(wt, "docs"));
  symlinkSync(join(wt, "real-docs"), join(wt, "docs/requirements")); // absolute, in-repo
  symlinkSync("real-docs", join(wt, "docs/rel")); // relative, in-repo (unused name, must not matter)
  assert.equal(req.scaffoldRequirements(wt).length, 2);
  assert.equal(existsSync(join(wt, "real-docs/README.md")), true);
  assert.equal(existsSync(join(wt, ".claude/skills/requirements/SKILL.md")), true);
  // a dangling link is refused with a name, not followed
  const wt2 = tmp();
  mkdirSync(join(wt2, "docs"));
  symlinkSync(join(wt2, "nowhere"), join(wt2, "docs/requirements"));
  assert.throws(() => req.scaffoldRequirements(wt2), /broken link/);
});

test("setup is all or nothing: a refusal on the second file leaves the first unwritten and no folder behind", { skip: process.platform === "win32" }, () => {
  const wt = tmp(), outside = tmp();
  mkdirSync(join(wt, "docs"));
  symlinkSync(outside, join(wt, "docs/requirements")); // the README's parent leaves the repo; the SKILL is first in order
  assert.throws(() => req.scaffoldRequirements(wt), /outside the repo/);
  assert.equal(existsSync(join(wt, ".claude")), false, "the skill folder was made or the skill written");
  assert.deepEqual(readdirSync(outside), []);
  // and the other order: the skill's parent is the bad one, the README's folder must not appear
  const wt2 = tmp(), out2 = tmp();
  mkdirSync(join(wt2, ".claude"));
  symlinkSync(out2, join(wt2, ".claude/skills"));
  assert.throws(() => req.scaffoldRequirements(wt2), /outside the repo/);
  assert.equal(existsSync(join(wt2, "docs")), false);
  assert.deepEqual(readdirSync(out2), []);
});

test("a write that fails after the first file landed takes the first back and says nothing was written", { skip: process.platform === "win32" }, () => {
  const wt = tmp();
  mkdirSync(join(wt, "docs/requirements"), { recursive: true });
  chmodSync(join(wt, "docs/requirements"), 0o555); // the README cannot be created; the skill folder can
  try {
    if (process.getuid?.() === 0) return; // root ignores the mode
    assert.throws(() => req.scaffoldRequirements(wt), /nothing was written/);
    assert.equal(existsSync(join(wt, ".claude")), false);
    assert.deepEqual(readdirSync(join(wt, "docs/requirements")), []);
  } finally { chmodSync(join(wt, "docs/requirements"), 0o755); }
});

test("setup on a clean repo still writes the two files once", () => {
  const wt = tmp();
  assert.equal(req.scaffoldRequirements(wt).length, 2);
  assert.equal(req.scaffoldRequirements(wt).length, 0);
});

test("the printed command quotes a path with spaces", () => {
  assert.equal(req.shellQuote("/a/b/update.mjs", "darwin"), "/a/b/update.mjs");
  assert.equal(req.shellQuote("/Users/Jo Ann/x/update.mjs", "darwin"), '"/Users/Jo Ann/x/update.mjs"');
  assert.equal(req.shellQuote("C:\\Program Files\\w\\update.mjs", "win32"), '"C:\\Program Files\\w\\update.mjs"');
  assert.equal(req.shellQuote("C:\\w\\update.mjs", "win32"), "C:\\w\\update.mjs");
});

test("a path with a space AND a shell escape reaches sh as one argument, exactly as written", { skip: process.platform === "win32" }, () => {
  const dir = join(tmp(), 'Jo Ann\\$HOME "x" `id` \\');
  mkdirSync(dir);
  const script = join(dir, "u.mjs");
  writeFileSync(script, "");
  // a backslash is an escape in sh: bare it vanished (`/a\\b` -> `/ab`), unescaped inside quotes it ate the next character
  assert.notEqual(req.shellQuote(script), script);
  const out = execFileSync("sh", ["-c", `printf %s ${req.shellQuote(script)}`], { encoding: "utf8" });
  assert.equal(out, script);
});

test("one failing batch `git log` falls back to one sha at a time: the others keep their facts", { skip: process.platform === "win32" }, async () => {
  const wt = tmp();
  const git = (...a) => execFileSync("git", ["-C", wt, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" }).trim();
  git("init", "-q");
  writeFileSync(join(wt, "a"), "a"); git("add", "."); git("commit", "-q", "-m", "first");
  const real = git("rev-parse", "--short=7", "HEAD");
  const bad = "0123456789abcdef0123456789abcdef01234567";
  // `--ignore-missing` makes git itself answer an unknown sha with exit 0, so a failing batch is simulated:
  // a `git` first on PATH that exits 1 when it is handed more than one sha and otherwise is the real one.
  const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  const bin = tmp();
  const shim = join(bin, "git");
  writeFileSync(shim, `#!/bin/sh\nn=0; for a in "$@"; do case "$a" in [0-9a-f]*) [ \${#a} -ge 7 ] && n=$((n+1));; esac; done\n[ "$n" -gt 1 ] && { echo batch refused >&2; exit 1; }\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    const facts = await list.commitFacts(wt, [bad, real]);
    assert.equal(facts[real]?.subject, "first");
    assert.equal(facts[bad], undefined);
  } finally { process.env.PATH = path; }
});

test("the per-sha fallback keeps at most FALLBACK_PARALLEL git processes in flight", { skip: process.platform === "win32" }, async () => {
  const wt = tmp();
  const git = (...a) => execFileSync("git", ["-C", wt, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" }).trim();
  git("init", "-q");
  writeFileSync(join(wt, "a"), "a"); git("add", "."); git("commit", "-q", "-m", "first");
  const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  const bin = tmp(), track = tmp();
  // refuses a batch (more than one sha); a single-sha call registers itself, logs how many are registered, lingers, leaves.
  writeFileSync(join(bin, "git"), `#!/bin/sh\nn=0; for a in "$@"; do case "$a" in [0-9a-f]*) [ \${#a} -ge 7 ] && n=$((n+1));; esac; done\n[ "$n" -gt 1 ] && { echo batch refused >&2; exit 1; }\n` +
    `mkdir "${track}/run.$$"; ls "${track}" | grep -c '^run\\.' >> "${track}/log"; sleep 0.15; rmdir "${track}/run.$$"\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
  const shas = Array.from({ length: 40 }, (_, i) => (i + 1).toString(16).padStart(40, "a"));
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try { await list.commitFacts(wt, shas); } finally { process.env.PATH = path; }
  const seen = readFileSync(join(track, "log"), "utf8").trim().split("\n").map(Number);
  assert.equal(seen.length, 40, "every sha was asked once");
  assert.ok(Math.max(...seen) <= list.FALLBACK_PARALLEL, `peak ${Math.max(...seen)}`);
  assert.ok(Math.max(...seen) > 1, "it still runs in parallel");
});

test("the list cache is bounded", () => {
  assert.ok(list.MAX_CACHED_LISTS > 0 && list.MAX_CACHED_LISTS <= 100);
});

/** A fake config dir holding `files` transcripts for a fresh worktree; `rows(i)` are file i's prompts. */
async function transcripts(files, rows) {
  const home = tmp(); process.env.HOME = home; process.env.USERPROFILE = home; delete process.env.CLAUDE_CONFIG_DIR;
  const wt = tmp();
  const { transcriptDirName } = await import("@waterplane/shared");
  const dir = join(home, ".claude", "projects", transcriptDirName(wt));
  mkdirSync(dir, { recursive: true });
  for (let i = 0; i < files; i++) {
    const lines = Array.from({ length: rows }, (_, j) => JSON.stringify({ type: "user", uuid: `u${i}-${j}`, sessionId: `s${i}`,
      timestamp: new Date(1e12 + (i * rows + j) * 1000).toISOString(), message: { role: "user", content: `prompt ${i} ${j} ${"é".repeat(30)}` } }));
    writeFileSync(join(dir, `s${i}.jsonl`), lines.join("\n") + "\n");
  }
  return wt;
}

test("a transcript read in chunks that split a multibyte char still counts every prompt", async () => {
  const wt = await transcripts(1, 300);
  const was = req.scanLimits.readChunk;
  try {
    // 1001 is odd and every prompt is full of two-byte characters: chunk edges land inside one.
    req.scanLimits.readChunk = 1001;
    req.clearScanCache();
    assert.equal(req.promptsSince(wt, null), 300);
    req.clearScanCache();
    assert.equal(await req.promptsSinceAsync(wt, null), 300);
  } finally { req.scanLimits.readChunk = was; req.clearScanCache(); }
});

test("overlapping async scans of one growing file never count fewer prompts than are in it", async () => {
  const wt = await transcripts(3, 200);
  const was = req.scanLimits.readChunk;
  try {
    req.scanLimits.readChunk = 4096; // many chunks per file, so the scans interleave at every await
    req.clearScanCache();
    const all = await Promise.all(Array.from({ length: 6 }, () => req.promptsSinceAsync(wt, null)));
    assert.deepEqual(all, [600, 600, 600, 600, 600, 600]);
    // a sync scan landing between the awaits of an async one must not make it fold bytes twice or skip them
    req.clearScanCache();
    const mixed = await Promise.all([req.promptsSinceAsync(wt, null), Promise.resolve().then(() => req.promptsSince(wt, null)), req.promptsSinceAsync(wt, null)]);
    assert.deepEqual(mixed, [600, 600, 600]);
    // the file grows after it was cached: several callers share the cached state and each unread tail spans many chunks
    const dir = join(process.env.HOME, ".claude", "projects", (await import("@waterplane/shared")).transcriptDirName(wt));
    const f = join(dir, "s0.jsonl");
    const more = Array.from({ length: 150 }, (_, j) => JSON.stringify({ type: "user", uuid: `x${j}`, sessionId: "s0",
      timestamp: new Date(2e12 + j * 1000).toISOString(), message: { role: "user", content: `late ${j} ${"é".repeat(30)}` } })).join("\n") + "\n";
    appendFileSync(f, more);
    const grown = await Promise.all(Array.from({ length: 5 }, () => req.promptsSinceAsync(wt, null)));
    assert.deepEqual(grown, [750, 750, 750, 750, 750]);
  } finally { req.scanLimits.readChunk = was; req.clearScanCache(); }
});

test("a walk over far more transcripts than the old 400-file cap stays cached: the second pass reads nothing", async () => {
  const wt = await transcripts(410, 1);
  req.clearScanCache();
  assert.equal(req.promptsSince(wt, null), 410);
  const first = req.scanCacheStats();
  assert.equal(first.files, 410);
  // Every file is still held, so a repeat is answered from memory: prove it by making any read return nothing.
  const was = req.scanLimits.readChunk;
  req.scanLimits.readChunk = 0; // a cache miss would read 0 bytes and miscount
  try { assert.equal(req.promptsSince(wt, null), 410); assert.equal(await req.promptsSinceAsync(wt, null), 410); }
  finally { req.scanLimits.readChunk = was; }
  assert.deepEqual(req.scanCacheStats(), first);
  req.clearScanCache();
});

test("the scan cache is bounded by what it holds, least recently scanned first", async () => {
  const wt = await transcripts(60, 2);
  const was = req.scanLimits.maxWeight;
  try {
    req.clearScanCache();
    req.scanLimits.maxWeight = 20_000;
    assert.equal(req.promptsSince(wt, null), 120); // eviction never changes the answer
    const st = req.scanCacheStats();
    assert.ok(st.weight <= 20_000, `weight ${st.weight}`);
    assert.ok(st.files > 0 && st.files < 60, `files ${st.files}`);
  } finally { req.scanLimits.maxWeight = was; req.clearScanCache(); }
});

test("claudeCommand: override wins; Windows finds claude.exe, then follows an npm .cmd shim; elsewhere plain claude", () => {
  const W = (...p) => p.join("\\");
  assert.deepEqual(claudeCommand({ WATERPLANE_CLAUDE_BIN: "/x/claude" }, "linux"), { cmd: "/x/claude", pre: [] });
  assert.deepEqual(claudeCommand({}, "darwin"), { cmd: "claude", pre: [] });
  assert.deepEqual(claudeCommand({ PATH: "C:\\a;C:\\b" }, "win32", (p) => p === W("C:", "b", "claude.exe")), { cmd: W("C:", "b", "claude.exe"), pre: [] });
  assert.deepEqual(claudeCommand({ PATH: "C:\\a" }, "win32", () => false), { cmd: "claude", pre: [] });
  const pkg = W("C:", "npm", "node_modules", "@anthropic-ai", "claude-code");
  const shim = W("C:", "npm", "claude.cmd");
  // PATH holds only the shim: it is followed to the package's own exe, else its cli.js run by node.
  assert.deepEqual(claudeCommand({ PATH: "C:\\npm" }, "win32", (p) => p === shim || p === W(pkg, "bin", "claude.exe")), { cmd: W(pkg, "bin", "claude.exe"), pre: [] });
  assert.deepEqual(claudeCommand({ PATH: "C:\\npm" }, "win32", (p) => p === shim || p === W(pkg, "cli.js"), "N"), { cmd: "N", pre: [W(pkg, "cli.js")] });
  // The override may itself be the shim.
  assert.deepEqual(claudeCommand({ WATERPLANE_CLAUDE_BIN: shim }, "win32", (p) => p === W(pkg, "bin", "claude.exe")), { cmd: W(pkg, "bin", "claude.exe"), pre: [] });
  assert.throws(() => claudeCommand({ WATERPLANE_CLAUDE_BIN: shim }, "win32", () => false), /WATERPLANE_CLAUDE_BIN/);
});

test("the manifest declares what it uses: setupFix newProject is 2.10", () => {
  const m = JSON.parse(readFileSync(new URL("../waterplane-plugin.json", import.meta.url), "utf8"));
  assert.equal(m.apiVersion, "2.10");
});

test("the decisions fix writes the skill and a README once, never over a file, and the parser's fields are in it", () => {
  const wt = mkdtempSync(join(tmpdir(), "dec-"));
  mkdirSync(join(wt, "docs/decisions"), { recursive: true });
  assert.equal(req.decisionsSetUp(wt), false, "an empty folder tells the agent nothing");
  assert.deepEqual(req.scaffoldDecisions(wt), [".claude/skills/decisions/SKILL.md", "docs/decisions/README.md"]);
  const skill = readFileSync(join(wt, ".claude/skills/decisions/SKILL.md"), "utf8");
  for (const field of ["status", "decided-by", "kind", "affects", "superseded-by", "Why:", "Rejected:"]) assert.ok(skill.includes(field), field);
  assert.ok(!/tools\/decisions|allowlist/.test(skill), "no waterplane-only parts");
  assert.deepEqual(req.scaffoldDecisions(wt), []);
  assert.equal(req.decisionsSetUp(wt), true);
  const wt2 = mkdtempSync(join(tmpdir(), "dec-"));
  mkdirSync(join(wt2, "docs/decisions"), { recursive: true });
  writeFileSync(join(wt2, "docs/decisions/README.md"), "mine");
  assert.deepEqual(req.scaffoldDecisions(wt2), [".claude/skills/decisions/SKILL.md"]);
  assert.equal(readFileSync(join(wt2, "docs/decisions/README.md"), "utf8"), "mine");
});
