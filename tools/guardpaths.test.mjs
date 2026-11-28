// Every `paths` glob of a guard in scripts/guards/guards.mjs must still match at least one
// file in the repo. A glob matching nothing is a guard that silently stopped firing on edits
// (a directory moved, a file renamed). Walks the disk (no git, no build): edit-tier safe.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { GUARDS, globRe } from "../scripts/guards/guards.mjs";
import { classify, parseAllowlist } from "../scripts/release/public-lib.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKIP = new Set([".git", "node_modules", "dist", ".claude-flow"]);
const RULES = parseAllowlist(readFileSync(join(ROOT, "deploy/public-allowlist.txt"), "utf8"));
const isPrivate = (path) => classify(path, RULES).included === false;
// The public snapshot: the allow-list keeps the release train private and it is not here. Only there
// may a glob the allow-list keeps private match nothing (the file was left out, not moved).
const PUBLIC_TREE = isPrivate("scripts/release/train.sh") && !existsSync(join(ROOT, "scripts/release/train.sh"));
/** A path the glob would match, to ask the allow-list about it. */
const sample = (glob) => glob.replace(/\*\*/g, "x").replace(/\*/g, "x");

function walk(dir, rel, out) {
  for (const e of readdirSync(join(dir), { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(join(dir, e.name), r, out);
    else out.push(r);
  }
  return out;
}

test("every guard path glob matches at least one file", () => {
  const files = walk(ROOT, "", []);
  const dead = [];
  for (const g of GUARDS) {
    for (const p of g.paths) {
      const re = globRe(p);
      if (files.some((f) => re.test(f))) continue;
      if (PUBLIC_TREE && isPrivate(sample(p))) continue;
      dead.push(`${g.test}: ${p}`);
    }
  }
  assert.deepEqual(dead, [], "guard path globs matching no file (the guard can no longer fire on them):");
});
