/**
 * The auto-compact sheet's desktop half (`compactsettings.ts`): the `/context` probe loads the folder's
 * own settings, so it runs only where Claude Code trusts the folder; old logs are not read.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { readCompactSettings } = await import("../dist/compactsettings.js");
const { claudeProjectDir } = await import("../dist/claudeconfig.js");

const root = realpathSync(mkdtempSync(join(tmpdir(), "wp-compact-")));
after(() => rmSync(root, { recursive: true, force: true }));
const cfg = join(root, "cfg"), log = join(root, "calls.log"), bin = join(root, "claude");
mkdirSync(cfg);
writeFileSync(bin, `#!/bin/sh
echo "$PWD|$*" >> "${log}"
if [ "$1" = "--version" ]; then echo "2.1.358 (Claude Code)"; else echo '{"result":"x","total_cost_usd":0}'; fi
`);
chmodSync(bin, 0o755);
process.env.CLAUDE_CONFIG_DIR = cfg;
process.env.WATERPLANE_CLAUDE_BIN = bin;
const calls = () => { try { return readFileSync(log, "utf8").trim().split("\n"); } catch { return []; } };
const trust = (dirs) => writeFileSync(join(cfg, ".claude.json"), JSON.stringify({ projects: Object.fromEntries(dirs.map((d) => [d, { hasTrustDialogAccepted: true }])) }));

test("the /context probe runs nothing in a folder Claude Code does not trust, and does not remember the refusal", { skip: process.platform === "win32" }, async () => {
  const repo = join(root, "repo");
  mkdirSync(repo);
  trust([]);
  const no = await readCompactSettings(repo, null);
  assert.match(no.probe.error, /does not trust/);
  assert.equal(no.cliVersion, "2.1.358");
  assert.ok(calls().every((c) => !c.startsWith(`${repo}|`)), `nothing may start in the folder: ${calls()}`);

  trust([repo]);
  const yes = await readCompactSettings(repo, null);
  assert.equal(yes.probe.error, undefined);
  assert.ok(calls().some((c) => c.startsWith(`${repo}|-p /context`)));
});

test("a log last written before the settings changed is not read", { skip: process.platform === "win32" }, async () => {
  const repo = join(root, "scan");
  mkdirSync(join(repo, ".claude"), { recursive: true });
  trust([repo]);
  writeFileSync(join(repo, ".claude/settings.json"), JSON.stringify({ autoCompactWindow: 100000 }));
  const since = Date.now() / 1000 - 1000;
  utimesSync(join(repo, ".claude/settings.json"), since, since);
  // Rows dated after the change, so only the file's age can keep one out.
  const at = new Date().toISOString();
  const rows = [{ type: "user", timestamp: at }, { type: "system", subtype: "compact_boundary", timestamp: at, compactMetadata: { trigger: "auto", preTokens: 900000 } }];
  const dir = claudeProjectDir(repo);
  mkdirSync(dir, { recursive: true });
  for (const n of ["old", "new"]) writeFileSync(join(dir, `${n}.jsonl`), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  utimesSync(join(dir, "old.jsonl"), since - 100, since - 100);
  const doc = await readCompactSettings(repo, null);
  assert.equal(doc.seen.full, 1);
  assert.equal(doc.alarms.find((a) => a.kind === "window-overrun").count, 1);
});
