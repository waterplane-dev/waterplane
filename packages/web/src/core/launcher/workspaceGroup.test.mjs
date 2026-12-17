// R-workspaces-002 — a workspace's Home card carries none of a repo's marks or actions. `RepoGroup.tsx`
// draws every repo-only control behind ONE answer, `repoOnlyControls` (model.ts, pure). A new control added
// without it is not caught here (the screen-review agent looks); the one line below is pinned because it was missed once.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { repoOnlyControls } from "./model.ts";

test("a workspace carries no repo-only control; a repo carries them; a card with no primary yet carries none", () => {
  assert.equal(repoOnlyControls({ kind: "workspace" }), false);
  assert.equal(repoOnlyControls({}), true);
  assert.equal(repoOnlyControls(null), false);
  assert.equal(repoOnlyControls(undefined), false);
});

test("the Pin… line is drawn behind it, and names repos only (a workspace always sorts above every repo)", () => {
  const src = readFileSync(new URL("./RepoGroup.tsx", import.meta.url), "utf8");
  const line = src.split("\n").find((l) => l.includes("<RepoPin"));
  assert.ok(line?.includes("repoOnly &&"), "RepoPin must sit behind repoOnly");
  assert.ok(line?.includes("repoGroupNames"), "RepoPin names the places among repos, never a workspace");
});

import { unpinnedHeadAt } from "./model.ts";

test("a pinned workspace above the first repo does not start the 'not pinned' head (it would stack under 'Repos')", () => {
  const g = [{ pinned: true, workspace: true }, { pinned: false }, { pinned: false }];
  assert.equal(unpinnedHeadAt(g, 1), false);
  assert.equal(unpinnedHeadAt(g, 2), false);
});

test("the head still sits where the pinned repos end", () => {
  const g = [{ pinned: true, workspace: true }, { pinned: true }, { pinned: false }, { pinned: false }];
  assert.equal(unpinnedHeadAt(g, 2), true);
  assert.equal(unpinnedHeadAt(g, 3), false);
  assert.equal(unpinnedHeadAt(g, 0), false);
  assert.equal(unpinnedHeadAt([{ pinned: true }, { pinned: false, workspace: true }], 1), false, "a workspace is never the unpinned block");
});
