/**
 * Auto-pull in a workspace (R-workspaces-004): a topic session's file is queued under the WORKSPACE's id
 * with the topic leading `relPath` (what the artifact route resolves), and the pull rule is the
 * workspace's own. `transportFileRef` is the one place that rule lives (notifications use it too).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AutoPullManager } from "../dist/autopull.js";
import { targetId } from "../dist/repos.js";
import { createScan } from "../dist/server/scan.js";
import { createWorkspace } from "../dist/workspacemake.js";
import { D, root } from "./wskit.mjs";
import { createTopic, transportFileRef } from "../dist/workspacetopic.js";


async function setup() {
  const r = root();
  const ws = await createWorkspace(r, join(r, "WS"), { git: "none", name: "Research" });
  const topic = createTopic(ws.path, "trip", D);
  mkdirSync(join(topic.path, ".claude", "outbox"), { recursive: true });
  const autopull = new AutoPullManager(root());
  const ctx = { autopull, broadcast() {}, notify() {} };
  return { ws: ws.path, topic: topic.path, autopull, scan: createScan(ctx) };
}

test("R-workspaces-004: transportFileRef names the workspace as the target and puts the topic in the path", async () => {
  const { ws, topic } = await setup();
  assert.deepEqual(transportFileRef(topic, ".claude/outbox/plan.pdf"),
    { repoId: targetId(ws), repoDir: ws, repoName: "Research", relPath: "trip/.claude/outbox/plan.pdf" });
  assert.deepEqual(transportFileRef(ws, ".claude/outbox/a.pdf"),
    { repoId: targetId(ws), repoDir: ws, repoName: "Research", relPath: ".claude/outbox/a.pdf" });
  const plain = root();
  assert.deepEqual(transportFileRef(plain, "x.pdf").relPath, "x.pdf");
  assert.equal(transportFileRef(plain, "x.pdf").repoId, targetId(plain));
});

test("R-workspaces-004: a topic session's pull is read from the workspace's rule and queued under the workspace's id", async () => {
  const { ws, topic, autopull, scan } = await setup();
  autopull.saveConfig(ws, { ...autopull.config(ws), enabled: true, scope: "outbox", match: "*.pdf" });
  assert.equal(autopull.config(topic).enabled, false, "the topic itself has no rule");
  await scan.pullNewFiles("s1", topic); // the baseline
  writeFileSync(join(topic, ".claude", "outbox", "plan.pdf"), "x");
  await scan.pullNewFiles("s1", topic);
  const items = autopull.list();
  assert.equal(items.length, 1, "the workspace's rule saw the topic's file");
  assert.equal(items[0].repoId, targetId(ws));
  assert.equal(items[0].repoDir, ws);
  assert.equal(items[0].relPath, "trip/.claude/outbox/plan.pdf");
});

test("R-workspaces-004: saving the rule catches up on a topic's files too", async () => {
  const { ws, topic, autopull, scan } = await setup();
  writeFileSync(join(topic, ".claude", "outbox", "old.pdf"), "x");
  autopull.saveConfig(ws, { ...autopull.config(ws), enabled: true, scope: "outbox", match: "*.pdf" });
  const queued = await scan.pullCatchUp(ws);
  assert.equal(queued.length, 1);
  assert.equal(queued[0].relPath, "trip/.claude/outbox/old.pdf");
  assert.equal(queued[0].repoId, targetId(ws));
});
