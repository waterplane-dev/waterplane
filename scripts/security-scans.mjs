#!/usr/bin/env node
// Local-CI security scans (GitHub Actions are off by design). One entry, three kinds:
//   node scripts/security-scans.mjs secrets      gitleaks over the TRACKED tree (HEAD)
//   node scripts/security-scans.mjs semgrep      Semgrep node/typescript/child_process rules over the tracked tree
//   node scripts/security-scans.mjs signatures   npm audit signatures (registry signatures + provenance)
// A scanner that is not installed is SKIPPED with a line saying how to install it, exit 0,
// never silently. A finding exits 1. Runs on macOS, Linux and WSL (no shell, no GNU-only flags).
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const INSTALL = {
  gitleaks: "brew install gitleaks (macOS) | https://github.com/gitleaks/gitleaks/releases (Linux, WSL)",
  semgrep: "brew install semgrep (macOS) | pipx install semgrep (Linux, WSL)",
};
export const SIGNATURE_PREFIXES = [".", "packages/app", "packages/vscode"];
const hasBin = (bin) => spawnSync(bin, ["--version"], { stdio: "ignore" }).status === 0;
const runCmd = (cmd, args, opts = {}) => spawnSync(cmd, args, { stdio: "inherit", ...opts }).status ?? 1;

// The tracked tree at HEAD in a scratch dir: no node_modules, no untracked or ignored files.
// Returns the dir, or null (after saying why) when git or tar failed.
function exportTracked() {
  const dir = mkdtempSync(join(tmpdir(), "wp-scan-"));
  const ar = spawnSync("git", ["archive", "HEAD"], { maxBuffer: 1 << 30 });
  if (ar.status !== 0) { console.error("git archive HEAD failed"); rmSync(dir, { recursive: true, force: true }); return null; }
  const tar = spawnSync("tar", ["-x", "-C", dir], { input: ar.stdout });
  if (tar.status !== 0) { console.error("tar extract failed"); rmSync(dir, { recursive: true, force: true }); return null; }
  return dir;
}

// Runs one scan kind and RETURNS the exit code (the CLI below exits with it). Every effect is a seam so
// a test drives it with stubs: has(bin), run(cmd, args), exists(path), exportTracked() -> dir|null,
// readReport(path) -> text, env, log, err. Nothing here reaches the network on its own.
export function scan(kind, deps = {}) {
  const {
    has = hasBin, run = runCmd, exists = existsSync, export: exp = exportTracked,
    readReport = (p) => readFileSync(p, "utf8"), env = process.env, log = console.log, err = console.error,
    pid = process.pid,
  } = deps;
  // Until the first findings are triaged (.claude/outbox/quality-proposal-2026-12-03/w2b/C1-findings.md) a
  // finding is printed loudly but does not fail the push. WP_SCAN_ENFORCE=1 makes it fail.
  const ENFORCE = env.WP_SCAN_ENFORCE === "1";
  const verdict = (code) => {
    if (code !== 0 && !ENFORCE) log(`ADVISORY ${kind}: findings above do not fail this step yet (WP_SCAN_ENFORCE=1 to enforce).`);
    return code !== 0 && !ENFORCE ? 0 : code;
  };
  const skip = (tool) => {
    log(`SKIPPED ${kind}: ${tool} is not installed. Install: ${INSTALL[tool]}`);
    return 0;
  };

  if (kind === "secrets") {
    if (!has("gitleaks")) return skip("gitleaks");
    const dir = exp();
    if (dir === null) return 1;
    try {
      const report = join(dir, "..", `wp-gitleaks-${pid}.json`);
      const argv = ["dir", dir, "--redact", "--no-banner", "-c", join(dir, ".gitleaks.toml"), "--exit-code", "1", "--report-format", "json", "--report-path", report];
      const code = run("gitleaks", argv);
      if (code !== 0) {
        // One line per finding (rule, file:line), secrets redacted -- the JSON is not kept.
        try {
          for (const f of JSON.parse(readReport(report))) log(`  ${f.RuleID}  ${f.File.replace(dir + "/", "")}:${f.StartLine}`);
        } catch { /* no report: the exit code stands */ }
      }
      rmSync(report, { force: true });
      return verdict(code);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  if (kind === "semgrep") {
    if (!has("semgrep")) return skip("semgrep");
    const dir = exp();
    if (dir === null) return 1;
    try {
      const argv = ["scan", "--metrics=off", "--error", "--quiet", "--config", "p/typescript", "--config", "p/nodejs",
        "--config", "p/command-injection", "--exclude", "node_modules", "--exclude", "dist", "--exclude", "test", "--exclude", "*.test.mjs", dir];
      return verdict(run("semgrep", argv));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  if (kind === "signatures") {
    // Needs the installed tree (node_modules/.package-lock.json); each lockfile in the repo that ships code.
    // A prefix with no node_modules (a pre-push clean worktree, a fresh clone, the WSL peer) is SKIPPED
    // with its install line, like gitleaks and semgrep: npm exits 1 there ("found no dependencies to audit").
    let bad = 0;
    for (const prefix of SIGNATURE_PREFIXES) {
      if (!exists(join(prefix, "node_modules"))) {
        log(`SKIPPED ${kind} (${prefix}): node_modules is not installed. Install: npm ci${prefix === "." ? "" : ` --prefix ${prefix}`}`);
        continue;
      }
      log(`npm audit signatures (${prefix})`);
      bad |= run("npm", ["audit", "signatures", "--prefix", prefix]) === 0 ? 0 : 1;
    }
    return bad;
  }
  err("usage: security-scans.mjs secrets|semgrep|signatures");
  return 2;
}

// Compare real paths: Node resolves symlinks for import.meta.url but not argv[1], and a missed match
// would skip the scan and exit 0 (fail-open for a gate).
const isEntry = () => {
  try { return !!process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); }
  catch { return false; }
};
if (isEntry()) process.exit(scan(process.argv[2]));
