import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { defaultRepoDir } from "./defaultRepoDir.ts";

const ws = { worktreePath: "/w", kind: "workspace", isPrimary: true };
const app = { worktreePath: "/r/app", isPrimary: true };
const wtree = { worktreePath: "/r/app-wt", isPrimary: false };

test("defaultRepoDir: a code repo beats a workspace listed first; a workspace-only list still answers", () => {
  assert.equal(defaultRepoDir([ws, wtree, app]), "/r/app");
  assert.equal(defaultRepoDir([ws]), "/w");
  assert.equal(defaultRepoDir([]), "");
});

test("the download rules sheet asks this function, not a copy of the rule", () => {
  const src = readFileSync(new URL("../PullSheet.tsx", import.meta.url), "utf8");
  assert.match(src, /rulesFor \|\| defaultRepoDir\(repos\)/);
  assert.doesNotMatch(src, /isCodeRepo/);
});
