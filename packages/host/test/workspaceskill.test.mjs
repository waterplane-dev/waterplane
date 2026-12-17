/**
 * The workspace skill (R-workspaces-006, R-workspaces-007): small enough for a local model's window,
 * names what the host reads for a topic, and carries no repo coding rules.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

test("R-workspaces-007: the workspace text is small enough for a local model's window", async () => {
  const { workspaceSkillBody } = await import("../dist/reposkilltext.js");
  const body = workspaceSkillBody();
  assert.ok(body.length <= 4500, `the workspace skill is ${body.length} chars, cap 4500: it is always-on text`);
});

test("R-workspaces-006: the workspace text names what the host reads for a topic and carries no repo rules", async () => {
  const { workspaceSkillBody } = await import("../dist/reposkilltext.js");
  const body = workspaceSkillBody();
  for (const needle of [".claude/outbox/", ".claude/inbox/", "FULL path", "/api/agent/backlog", "/api/agent/intents", "sibling topic", "WebFetch"]) {
    assert.ok(body.includes(needle), `the workspace text lost "${needle}"`);
  }
  // The repo-only vocabulary, each as a rule it could teach: builds, pushing, PRs, health charts, versions.
  for (const word of [/pull request/i, /\bgit push\b/i, /health/i, /builds\.json/, /versions\.jsonl/, /gh pr/, /artifacts\.json/]) {
    assert.doesNotMatch(body, word, `repo-only text leaked into the workspace skill: ${word}`);
  }
  assert.match(body, /no build, push or PR\s+rules apply/);
});


test("R-workspaces-006: the repo and workspace plugins share one shape and differ in body, description and dir", async () => {
  const { repoClaudePluginFiles, workspaceClaudePluginFiles, repoClaudePluginDir, workspaceClaudePluginDir } = await import("../dist/reposkill.js");
  const { BRAND } = await import("@waterplane/shared");
  const repo = repoClaudePluginFiles();
  const ws = workspaceClaudePluginFiles();
  assert.deepEqual(Object.keys(repo).sort(), Object.keys(ws).sort(), "the same files, so one plugin loader reads either");
  const skill = `skills/${BRAND.skillName}/SKILL.md`;
  assert.notEqual(repo[skill], ws[skill]);
  assert.equal(JSON.parse(repo[".claude-plugin/plugin.json"]).name, JSON.parse(ws[".claude-plugin/plugin.json"]).name, "one name: a session gets one of them, never both");
  assert.match(repo[skill], /^---\nname: /);
  assert.match(ws[skill], /^---\nname: /);
  assert.ok(/\n# Working in a .* workspace\n/.test(ws[skill]), "the workspace body, not the repo one");
  assert.ok(!/\n# Working in a .* workspace\n/.test(repo[skill]), "the repo body carries no workspace frame");
  assert.notEqual(repoClaudePluginDir(), workspaceClaudePluginDir());
  assert.match(JSON.parse(ws[".claude-plugin/plugin.json"]).description, /workspace session/);
});
