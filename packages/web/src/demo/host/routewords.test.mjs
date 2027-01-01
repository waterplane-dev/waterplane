// The demo desktop's words for the start page's list: the same every time, and none that stand there already (R-prompts-011).
import test from "node:test";
import assert from "node:assert/strict";
import { addRouteWords } from "@waterplane/shared";
import { demoRouteWords } from "./routewords.ts";

const REPOS = ["todo-garden", "trail-log", "other"].map((n) => ({ id: n, repoName: n, branch: "main", isPrimary: true, worktreePath: `/demo/${n}` }));

test("R-prompts-011: words for the demo's repos, and nothing new once they are in", () => {
  const a = demoRouteWords(REPOS, { text: "" });
  assert.deepEqual(a.add.map((x) => x.target), ["todo-garden", "trail-log"]);
  assert.deepEqual(demoRouteWords(REPOS, { text: addRouteWords("", a.add) }), { ok: true, add: [] });
  assert.equal(demoRouteWords(REPOS, {}).ok, false);
});
