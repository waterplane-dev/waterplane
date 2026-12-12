// Every xcodebuild that builds, tests or archives carries CURRENT_PROJECT_VERSION, so the build on a
// phone or watch says which build it is (owner rule 2026-12-08). The number comes from
// tools/apple-build-number.sh (UTC yymmddHHMM). Line-based: a statement is a line plus backslash
// continuations; it passes with the literal CURRENT_PROJECT_VERSION or by expanding "${ARR[@]}"
// whose definition has it. Exempt: -version, -list, -showsdks, -checkFirstLaunchStatus,
// -runFirstLaunch, -downloadPlatform, -showBuildSettings, -showdestinations, -exportArchive,
// test-without-building (they build nothing new); comments and echo/printf lines.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

const EXEMPT = /(?:^|\s)(?:-version|-list|-showsdks|-checkFirstLaunchStatus|-runFirstLaunch|-downloadPlatform|-showBuildSettings|-showdestinations|-exportArchive|-license|test-without-building)(?=[\s"']|$)/;
const CALL = /(?:^|[\s(;&|])xcodebuild(?:\s|$)|["']xcodebuild["']/;
const SPAWN = /["']xcodebuild["']/; // other languages: only a spawn of it, never prose that names it
const SKIP = /^\s*(?:#|echo\b|printf\b|\/\/|\*|\/\*)/;
const ARRAY_DEF = /^\s*(?:local\s+)?(\w+)\+?=\(/;

/** @returns {{n: number, st: string}[]} */
export function statements(text) {
  const lines = text.split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    const parts = [lines[i]];
    const open = (s) => (s.match(/\(/g) ?? []).length > (s.match(/\)/g) ?? []).length;
    while (i + 1 < lines.length && (/\\\s*$/.test(parts.at(-1)) || (ARRAY_DEF.test(parts[0]) && open(parts.join(" "))))) parts.push(lines[++i]);
    out.push({ n, st: parts.map((p) => p.replace(/\\\s*$/, "").trim()).join(" ") });
  }
  return out;
}

export function goodArrays(texts) {
  const defs = new Map();
  for (const t of texts) for (const { st } of statements(t)) {
    const m = ARRAY_DEF.exec(st);
    if (m) defs.set(m[1], [...(defs.get(m[1]) ?? []), st]);
  }
  const good = new Set();
  for (let changed = true; changed; ) {
    changed = false;
    for (const [name, sts] of defs) {
      if (!good.has(name) && sts.some((s) => s.includes("CURRENT_PROJECT_VERSION") || [...s.matchAll(/\$\{(\w+)\[@\]\}/g)].some((u) => good.has(u[1])))) { good.add(name); changed = true; }
    }
  }
  return good;
}

/** Line numbers of xcodebuild statements with no build number. */
export function scan(text, good = new Set(), shell = true) {
  return statements(text).filter(({ st }) =>
    !SKIP.test(st) && (shell ? CALL : SPAWN).test(st) && !EXEMPT.test(st) && !st.includes("CURRENT_PROJECT_VERSION")
    && ![...st.matchAll(/\$\{(\w+)\[@\]\}/g)].some((u) => good.has(u[1]))).map((s) => s.n);
}

test("the scanner flags a missing build number and passes the exempt shapes", () => {
  const good = new Set(["COMMON"]);
  assert.deepEqual(scan("xcodebuild build -project p", good), [1]);
  assert.deepEqual(scan("x\nrun xcodebuild archive -a \\\n  -b", good), [2]);
  assert.deepEqual(scan('xcodebuild test "${SIGN[@]}"', good), [1]);
  assert.deepEqual(scan('xcodebuild test -a \\\n  CURRENT_PROJECT_VERSION="$n"', good), []);
  assert.deepEqual(scan('xcodebuild build "${COMMON[@]}"', good), []);
  for (const ok of ["xcodebuild -version", "xcodebuild -exportArchive -a b", 'xcodebuild test-without-building "${X[@]}"', "# xcodebuild build", 'echo "xcodebuild archive"', "xcodebuild -checkFirstLaunchStatus >/dev/null", "sudo xcodebuild -runFirstLaunch"]) assert.deepEqual(scan(ok, good), [], ok);
  assert.deepEqual([...goodArrays(['C=(-p\n CURRENT_PROJECT_VERSION="$n")\nD=("${C[@]}")'])].sort(), ["C", "D"]);
});

test("the helper prints a UTC yymmddHHMM number", () => {
  const out = execFileSync("bash", [new URL("./apple-build-number.sh", import.meta.url).pathname], { encoding: "utf8" }).trim();
  assert.match(out, /^\d{10}$/);
});

test("every tracked script that builds, tests or archives with xcodebuild carries a build number", () => {
  const root = new URL("..", import.meta.url).pathname;
  const ext = /\.(sh|mjs|py|ts)$/;
  let files;
  try { files = execFileSync("git", ["-C", root, "ls-files"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n"); }
  catch { // the pre-commit runs over a staged copy that has no .git: walk it
    files = [];
    const walk = (d) => { for (const e of readdirSync(root + d, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === ".git" || e.name === "build" || e.name === "dist") continue;
      e.isDirectory() ? walk(`${d}${e.name}/`) : files.push(d + e.name); } };
    walk("");
  }
  files = files.filter((f) => ext.test(f) && !/node_modules\/|\/build\/|^tools\/xcodebuildnumber\.test\.mjs$/.test(f));
  const texts = new Map();
  for (const f of files) { try { const t = readFileSync(root + f, "utf8"); if (t.includes("xcodebuild")) texts.set(f, t); } catch { /* deleted but unstaged */ } }
  const good = goodArrays(texts.values());
  const bad = [];
  for (const [f, t] of texts) for (const n of scan(t, good, f.endsWith(".sh"))) bad.push(`${f}:${n}`);
  assert.deepEqual(bad, [], `xcodebuild without a build number (add CURRENT_PROJECT_VERSION="$(tools/apple-build-number.sh)"; a build with none ships 0.1.0 (1)):\n  ${bad.join("\n  ")}`);
});
