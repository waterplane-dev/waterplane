// scripts/security-scans.mjs: the pure parts. Every spawn, filesystem probe and scratch export is a
// stub, so nothing here runs gitleaks/semgrep/npm or reaches the network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, writeFileSync, symlinkSync, mkdirSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { scan, INSTALL, SIGNATURE_PREFIXES } from "../scripts/security-scans.mjs";

const SCRIPT = fileURLToPath(new URL("../scripts/security-scans.mjs", import.meta.url));

// A harness: records every command and log line, answers from the table it is given.
function rig({ installed = [], present = [], codes = {}, env = {}, report } = {}) {
  const calls = [];
  const out = [];
  const errs = [];
  const dirs = [];
  return {
    calls, out, errs, dirs,
    deps: {
      has: (bin) => installed.includes(bin),
      run: (cmd, args) => { calls.push([cmd, args]); return codes[cmd] ?? 0; },
      exists: (p) => present.includes(p),
      export: () => { const d = mkdtempSync(join(tmpdir(), "wp-scantest-")); dirs.push(d); return d; },
      readReport: () => { if (report === undefined) throw new Error("no report"); return report; },
      env, log: (l) => out.push(l), err: (l) => errs.push(l), pid: 4242,
    },
  };
}

test("signatures: a prefix without node_modules is SKIPPED with its own install line, exit 0", () => {
  const r = rig();
  assert.equal(scan("signatures", r.deps), 0);
  assert.deepEqual(r.calls, []);
  assert.deepEqual(r.out, [
    "SKIPPED signatures (.): node_modules is not installed. Install: npm ci",
    "SKIPPED signatures (packages/app): node_modules is not installed. Install: npm ci --prefix packages/app",
    "SKIPPED signatures (packages/vscode): node_modules is not installed. Install: npm ci --prefix packages/vscode",
  ]);
});

test("signatures: only the prefixes with node_modules are audited, one skipped does not hide the others", () => {
  const r = rig({ present: [join("packages/app", "node_modules")] });
  assert.equal(scan("signatures", r.deps), 0);
  assert.deepEqual(r.calls, [["npm", ["audit", "signatures", "--prefix", "packages/app"]]]);
  assert.ok(r.out.includes("npm audit signatures (packages/app)"));
  assert.equal(r.out.filter((l) => l.startsWith("SKIPPED")).length, 2);
});

test("signatures: all three prefixes audited in order when installed", () => {
  const r = rig({ present: SIGNATURE_PREFIXES.map((p) => join(p, "node_modules")) });
  assert.equal(scan("signatures", r.deps), 0);
  assert.deepEqual(r.calls.map(([, a]) => a.at(-1)), [".", "packages/app", "packages/vscode"]);
});

test("signatures: a failing audit exits 1 but every prefix still runs; signatures are never advisory", () => {
  const r = rig({ present: SIGNATURE_PREFIXES.map((p) => join(p, "node_modules")), codes: { npm: 1 } });
  assert.equal(scan("signatures", r.deps), 1);
  assert.equal(r.calls.length, 3);
  assert.ok(!r.out.some((l) => l.startsWith("ADVISORY")));
});

test("secrets/semgrep: scanner not installed is SKIPPED with its install line, exit 0, nothing exported", () => {
  for (const [kind, tool] of [["secrets", "gitleaks"], ["semgrep", "semgrep"]]) {
    const r = rig();
    assert.equal(scan(kind, r.deps), 0);
    assert.deepEqual(r.out, [`SKIPPED ${kind}: ${tool} is not installed. Install: ${INSTALL[tool]}`]);
    assert.deepEqual(r.calls, []);
    assert.deepEqual(r.dirs, []);
  }
});

test("secrets: gitleaks gets the exported dir, its config and a redacted json report", () => {
  const r = rig({ installed: ["gitleaks"] });
  assert.equal(scan("secrets", r.deps), 0);
  const [[cmd, argv]] = r.calls;
  assert.equal(cmd, "gitleaks");
  assert.equal(argv[0], "dir");
  assert.equal(argv[1], r.dirs[0]);
  assert.ok(argv.includes("--redact") && argv.includes("--no-banner"));
  assert.equal(argv[argv.indexOf("-c") + 1], join(r.dirs[0], ".gitleaks.toml"));
  assert.equal(argv[argv.indexOf("--exit-code") + 1], "1");
  assert.ok(argv[argv.indexOf("--report-path") + 1].endsWith("wp-gitleaks-4242.json"));
  assert.equal(existsSync(r.dirs[0]), false, "scratch tree removed");
});

test("secrets: a finding is ADVISORY (exit 0) by default and fails with WP_SCAN_ENFORCE=1; findings are listed", () => {
  const mk = (env) => rig({ installed: ["gitleaks"], codes: { gitleaks: 1 }, env, report: null });
  let r = mk({});
  r.deps.readReport = () => JSON.stringify([{ RuleID: "aws-key", File: `${r.dirs[0]}/src/a.ts`, StartLine: 7 }]);
  assert.equal(scan("secrets", r.deps), 0);
  assert.ok(r.out.includes("  aws-key  src/a.ts:7"));
  assert.ok(r.out.some((l) => l.startsWith("ADVISORY secrets:")));

  r = mk({ WP_SCAN_ENFORCE: "1" });
  r.deps.readReport = () => "[]";
  assert.equal(scan("secrets", r.deps), 1);
  assert.ok(!r.out.some((l) => l.startsWith("ADVISORY")));

  // Only the exact value "1" enforces.
  r = mk({ WP_SCAN_ENFORCE: "true" });
  assert.equal(scan("secrets", r.deps), 0);
});

test("secrets: an unreadable report leaves the exit code standing", () => {
  const r = rig({ installed: ["gitleaks"], codes: { gitleaks: 1 }, env: { WP_SCAN_ENFORCE: "1" } });
  assert.equal(scan("secrets", r.deps), 1);
});

test("secrets/semgrep: a failed export is exit 1 and runs nothing", () => {
  for (const [kind, bin] of [["secrets", "gitleaks"], ["semgrep", "semgrep"]]) {
    const r = rig({ installed: [bin] });
    r.deps.export = () => null;
    assert.equal(scan(kind, r.deps), 1);
    assert.deepEqual(r.calls, []);
  }
});

test("semgrep: rules, excludes and the exported dir; advisory vs enforced exit", () => {
  let r = rig({ installed: ["semgrep"], codes: { semgrep: 1 } });
  assert.equal(scan("semgrep", r.deps), 0);
  const [[cmd, argv]] = r.calls;
  assert.equal(cmd, "semgrep");
  assert.equal(argv.at(-1), r.dirs[0]);
  for (const flag of ["--metrics=off", "--error", "p/typescript", "p/nodejs", "p/command-injection", "node_modules", "*.test.mjs"]) {
    assert.ok(argv.includes(flag), flag);
  }
  assert.ok(r.out.some((l) => l.startsWith("ADVISORY semgrep:")));
  assert.equal(existsSync(r.dirs[0]), false);

  r = rig({ installed: ["semgrep"], codes: { semgrep: 2 }, env: { WP_SCAN_ENFORCE: "1" } });
  assert.equal(scan("semgrep", r.deps), 2, "the scanner's own code passes through when enforced");

  r = rig({ installed: ["semgrep"] });
  assert.equal(scan("semgrep", r.deps), 0);
  assert.ok(!r.out.some((l) => l.startsWith("ADVISORY")));
});

test("step selection: one kind runs only its own command", () => {
  const r = rig({ installed: ["gitleaks", "semgrep"], present: ["node_modules"] });
  scan("semgrep", r.deps);
  assert.deepEqual(r.calls.map(([c]) => c), ["semgrep"]);
});

test("unknown or missing kind: usage on stderr, exit 2, nothing run", () => {
  for (const kind of ["nope", undefined]) {
    const r = rig({ installed: ["gitleaks", "semgrep"] });
    assert.equal(scan(kind, r.deps), 2);
    assert.deepEqual(r.errs, ["usage: security-scans.mjs secrets|semgrep|signatures"]);
    assert.deepEqual(r.calls, []);
  }
});

test("CLI: exits with the scan's code (usage = 2), and importing the module runs nothing", () => {
  const p = spawnSync(process.execPath, [SCRIPT, "bogus"], { encoding: "utf8" });
  assert.equal(p.status, 2);
  assert.match(p.stderr, /usage: security-scans\.mjs/);
  const tmp = mkdtempSync(join(tmpdir(), "wp-scancli-"));
  writeFileSync(join(tmp, "x.mjs"), `import ${JSON.stringify(SCRIPT)}; console.log("imported");`);
  const q = spawnSync(process.execPath, [join(tmp, "x.mjs")], { encoding: "utf8" });
  assert.equal(q.status, 0);
  assert.equal(q.stdout.trim(), "imported");
});

test("CLI: reached through a symlink (file or directory) it still runs the scan, never exits 0 silently", () => {
  const tmp = mkdtempSync(join(tmpdir(), "wp-scanlink-"));
  const real = join(tmp, "real");
  mkdirSync(real);
  copyFileSync(SCRIPT, join(real, "security-scans.mjs"));
  symlinkSync(real, join(tmp, "dirlink"));
  symlinkSync(join(real, "security-scans.mjs"), join(tmp, "filelink.mjs"));
  for (const path of [join(tmp, "dirlink", "security-scans.mjs"), join(tmp, "filelink.mjs")]) {
    const p = spawnSync(process.execPath, [path, "bogus"], { encoding: "utf8" });
    assert.equal(p.status, 2, path);
    assert.match(p.stderr, /usage: security-scans\.mjs/, path);
  }
});
