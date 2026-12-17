import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultRepoDir } from "./defaultRepoDir.ts";

const ws = { worktreePath: "/w", kind: "workspace", isPrimary: true };
const app = { worktreePath: "/r/app", isPrimary: true };
const wtree = { worktreePath: "/r/app-wt", isPrimary: false };

test("defaultRepoDir: a code repo beats a workspace listed first; a workspace-only list still answers", () => {
  assert.equal(defaultRepoDir([ws, wtree, app]), "/r/app");
  assert.equal(defaultRepoDir([ws]), "/w");
  assert.equal(defaultRepoDir([]), "");
});
