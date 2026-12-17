/**
 * What `claude` is spawned WITH — the golden argv, per launch mode.
 *
 * This is the regression pin for moving the argv out of `SessionManager.create()`
 * and into `backends/claude.ts`. It exists because the failure it guards against
 * is silent in every way a failure can be: a `--continue` that quietly becomes a
 * fresh conversation loses nothing visible — no error, no empty screen, just a
 * session that has forgotten an afternoon of context, discovered by a person
 * wondering why the agent is asking again. Nothing in the e2e suite can see the
 * difference either; the stub binary ignores its flags.
 *
 * Four modes, because each one is a different promise to the person who asked
 * for it:
 *
 *   fresh      — a NEW conversation, whose id we mint ourselves so it stays
 *                individually resumable without any detection later.
 *   continue   — the directory's most recent conversation, or an EXACT one when
 *                its id is known (several conversations per repo restore
 *                independently only because of that branch).
 *   pick       — claude's own interactive picker, so an older same-dir
 *                conversation can be chosen by hand.
 *   fork       — a branch under a NEW id, with the original left running and
 *                separately resumable.
 *
 * The `--settings` hook blob is pinned too. It is what makes a session `hooked`,
 * i.e. what replaces silence-guessing with a positive turn boundary — and a
 * change that dropped it would degrade every session to the fallback heuristics
 * while every test still passed.
 */
import "../../../scripts/lib-tmuxiso.mjs"; // any tmux this test starts runs in a socket dir of its own
import { test } from "node:test";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { claudeBackend, hookSettingsArg } from "../dist/backends/claude.js";
import { resolveBackend, DEFAULT_BACKEND } from "../dist/backends/index.js";
import { composerSpans } from "../dist/composer.js";
import { withHostApi } from "../dist/reposkill.js";
import { BRAND, envName } from "@waterplane/shared";

const PORT = 8770;
const HOOKS = hookSettingsArg(PORT);
// The repo-facing skill plugin (`reposkill.ts`) is written into the config dir on
// every launch — a temp one here, never the real per-user config dir.
process.env[envName("CONFIG_DIR")] = mkdtempSync(join(tmpdir(), `${BRAND.slug}-args-`));
const PLUGIN = ["--plugin-dir", join(process.env[envName("CONFIG_DIR")], "claude-plugin")];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** One launch, with everything the caller did not care about left out. */
const plan = (req) => claudeBackend.prepare({ launch: {}, hookPort: PORT, ...req });

test("the --settings blob never carries skillOverrides or enabledPlugins (flagSettings would lock them)", () => {
  for (const blob of [HOOKS, hookSettingsArg(PORT, ["Bash(rm:*)"])]) {
    const o = JSON.parse(blob);
    assert.equal("skillOverrides" in o, false);
    assert.equal("enabledPlugins" in o, false);
  }
});

test("a fresh conversation mints its own session id", () => {
  const { args, sessionId } = plan({});
  assert.match(sessionId, UUID_RE, "a fresh launch must mint an id, not leave it to detection");
  assert.deepEqual(args, ["--session-id", sessionId, "--model", "default", "--settings", HOOKS, ...PLUGIN]);
  // Two fresh launches are two conversations.
  assert.notEqual(plan({}).sessionId, sessionId);
});

test("backend v2: prepare() is the same argv, answered SYNCHRONOUSLY, and says how claude is told and how its rules hold", () => {
  // Every case in this file reads `prepare()` without an await: a core backend's plan is not a
  // promise, so `SessionManager.create()` spawns and registers before its first `await` (the
  // automatic-session cap counts sessions that exist — `intents/ladder.ts`).
  const p = claudeBackend.prepare({ launch: {}, hookPort: PORT });
  assert.equal(typeof p.then, "undefined", "a core plan is never a promise");
  assert.equal(p.instructionsVia, "plugin-dir", "claude is told through the repo-skill plugin dir");
  assert.equal(p.askRulesVia, "native", "and holds its ask rules itself (`permissions.ask`)");
  assert.equal(p.files, undefined, "claude asks the host to write nothing");
  // The core's text riding the request changes nothing about claude's argv: its copy is the
  // plugin dir, written from the same text.
  const told = claudeBackend.prepare({ launch: {}, hookPort: PORT, instructions: "the outbox text", cwd: "/tmp", hostSessionId: "ab12cd34" });
  assert.deepEqual(told.args, ["--session-id", told.sessionId, "--model", "default", "--settings", HOOKS, ...PLUGIN]);
  assert.deepEqual(Object.keys(told).sort(), ["args", "askRulesVia", "instructionsVia", "sessionId"], "nothing else rides claude's plan");
});

test("continue resumes the directory's most recent conversation", () => {
  const { args, sessionId } = plan({ resumeMode: "continue" });
  assert.deepEqual(args, ["--continue", "--model", "default", "--settings", HOOKS, ...PLUGIN]);
  assert.equal(sessionId, undefined, "which conversation --continue lands on is not knowable here");
});

test("continue with a known id resumes THAT conversation, and keeps the id", () => {
  const rid = "11111111-2222-3333-4444-555555555555";
  const { args, sessionId } = plan({ resumeMode: "continue", resumeSessionId: rid });
  assert.deepEqual(args, ["--resume", rid, "--model", "default", "--settings", HOOKS, ...PLUGIN]);
  assert.equal(sessionId, rid, "resuming keeps the id — only --fork-session mints a new one");
});

test("pick hands the choice to claude's own session picker", () => {
  const { args, sessionId } = plan({ resumeMode: "pick" });
  assert.deepEqual(args, ["--resume", "--model", "default", "--settings", HOOKS, ...PLUGIN]);
  assert.equal(sessionId, undefined);
});

test("fork branches the named conversation, and claims no id for the branch", () => {
  const rid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const { args, sessionId } = plan({ resumeMode: "fork", resumeSessionId: rid });
  assert.deepEqual(args, ["--resume", rid, "--fork-session", "--model", "default", "--settings", HOOKS, ...PLUGIN]);
  assert.equal(sessionId, undefined, "the fork's id is minted by the CLI and adopted from the log");
});

test("fork without a known id falls back to the most recent conversation", () => {
  // Legacy sessions from before ids were minted at spawn. The fallback is what
  // keeps them forkable at all.
  const { args } = plan({ resumeMode: "fork" });
  assert.deepEqual(args, ["--continue", "--fork-session", "--model", "default", "--settings", HOOKS, ...PLUGIN]);
});

test("launch flags are appended in a fixed order, and only when asked for", () => {
  const { args, sessionId } = plan({
    launch: { model: "opus", effort: "high", permissionMode: "acceptEdits", remoteControlled: true },
  });
  assert.deepEqual(args, [
    "--session-id", sessionId,
    "--model", "opus",
    "--effort", "high",
    "--permission-mode", "acceptEdits",
    "--remote-control",
    "--settings", HOOKS,
    ...PLUGIN,
  ]);
  // An unset flag is ABSENT, never passed empty — `--model ""` is not the same
  // request as "whatever the CLI defaults to". The model is the exception: an
  // unset one is pinned to the CLI's `default`, never left to settings.json,
  // which the CLI's own `/model` rewrites.
  const bare = plan({ launch: {} }).args;
  assert.equal(bare[bare.indexOf("--model") + 1], "default");
  assert.equal(bare.includes("--effort"), false);
  assert.equal(bare.includes("--permission-mode"), false);
  assert.equal(bare.includes("--remote-control"), false);
});

test("the hook blob carries every lifecycle event the host listens for", () => {
  const settings = JSON.parse(HOOKS);
  assert.deepEqual(
    Object.keys(settings.hooks).sort(),
    ["Notification", "PreToolUse", "SessionEnd", "SessionStart", "Stop", "StopFailure", "UserPromptSubmit"],
    "dropping one of these degrades that signal to silence-guessing, invisibly",
  );
  const cmd = settings.hooks.Stop[0].hooks[0].command;
  assert.ok(cmd.includes(`http://127.0.0.1:${PORT}/api/hook`), "the sink is loopback-only");
  assert.ok(cmd.endsWith("|| true"), "hook delivery is best-effort and must never block a turn");
  assert.deepEqual(settings.hooks.PreToolUse.map((e) => e.matcher), ["AskUserQuestion"], "PreToolUse fires for the one tool whose box needs its words, no other");
  assert.equal(settings.hooks.PreToolUse[0].hooks[0].command, cmd, "…through the same silent sink, which decides nothing");
});

test("an absent backend id is claude; an unknown one is REFUSED in words", () => {
  assert.equal(resolveBackend(), DEFAULT_BACKEND);
  assert.equal(resolveBackend(undefined), claudeBackend);
  assert.equal(resolveBackend("claude"), claudeBackend);
  // Never `?? claudeBackend`: silently spawning a different binary than the one
  // that was asked for is the failure this whole indirection exists to prevent.
  // `cline` rather than `opencode` because this host now HAS an opencode
  // descriptor — the rule is about an id nobody registered, which is what a
  // newer phone asking an older host for a backend looks like.
  assert.throws(() => resolveBackend("cline"), (err) => {
    assert.ok(err.message.includes("cline"), "the message must name the id that failed");
    assert.ok(err.message.includes("claude"), "…and the ids that would have worked");
    return true;
  });
});

test("the descriptor's composer cursor rule agrees with composer.ts's", () => {
  // `backends/claude.ts` holds a SECOND copy of a regex `composer.ts` keeps private,
  // because its home (then `echo.ts`) was the last file this refactor may touch. Two copies of a
  // rule are two opinions waiting to happen, so they are held to the same
  // answers until the copy is deleted.
  const RULE = "─".repeat(24);
  const cases = [
    ["\u276f hello", true],
    ["\u276f", true],
    ["\u276f\u00a0", true],          // the TUI pads the cursor row with an NBSP
    ["> hello", false],              // a user turn scrolled into the backlog is NOT a composer
    ["\u276fx", false],
    ["hello", false],
  ];
  for (const [row, expected] of cases) {
    assert.equal(claudeBackend.delivery.composerCursorRe.test(row), expected, `descriptor: ${JSON.stringify(row)}`);
    assert.equal(composerSpans([RULE, row, RULE]).length === 1, expected, `composer.ts: ${JSON.stringify(row)}`);
  }
});

test("every launch carries the repo-facing skill as a plugin dir, written where it is read", () => {
  const { args } = plan({});
  const dir = args[args.indexOf("--plugin-dir") + 1];
  const skill = join(dir, "skills", BRAND.skillName, "SKILL.md");
  assert.ok(existsSync(join(dir, ".claude-plugin", "plugin.json")) && existsSync(skill));
  assert.match(readFileSync(skill, "utf8"), new RegExp(`^---\\nname: ${BRAND.skillName}\\n`));
  // One file per desktop, rewritten by EVERY host that launches (an e2e host on a random port
  // too), so it names the variable the session is spawned with, never a port: a live session
  // once read an e2e host's 60736 here and its curl went nowhere.
  const text = readFileSync(skill, "utf8");
  assert.ok(text.includes(`$${envName("API")}/api/agent/intents`), "the routes are reached through the variable");
  assert.doesNotMatch(text, /127\.0\.0\.1:\d/, "no port is written into the shared file");
  assert.deepEqual(withHostApi(PORT, { X: "1" }), { [envName("API")]: `http://127.0.0.1:${PORT}`, X: "1" }, "each pane gets its own host");
});

test("a --model with cmd.exe metacharacters is refused before any spawn; real ids pass", () => {
  for (const bad of ['x" & calc', "a%PATH%", "a^b", "a b", "a|b", "a;b", "$(x)", "`x`", "-x", "a\nb"]) {
    assert.throws(() => plan({ launch: { model: bad } }), /model name/, bad);
  }
  for (const ok of ["opus", "sonnet", "claude-sonnet-4-5", "claude-opus-4-5[1m]", "ollama/qwen3:8b", "default"]) {
    assert.equal(plan({ launch: { model: ok } }).args[plan({ launch: { model: ok } }).args.indexOf("--model") + 1], ok);
  }
});

// ── Workspaces (R-workspaces-006, R-workspaces-007) ──────────────────────────────────────────
const WS_PLUGIN = ["--plugin-dir", join(process.env[envName("CONFIG_DIR")], "claude-plugin-workspace")];
const lean = async () => {
  process.env[envName("CLAUDE_LOCAL_KEEP_ALIVE")] = "off";
  const m = await import("../dist/backends/claude-local.js");
  m.measureDeps.measure = async () => null;
  return m;
};

/** An argv with the minted session id blanked and the value after `flag` replaced. */
const norm = (a, ...flags) => a.map((x, i) => (a[i - 1] === "--session-id" || flags.includes(a[i - 1]) ? "_" : x));

test("R-workspaces-006: a workspace claude launch passes the workspace plugin dir, never the repo one", () => {
  const ws = plan({ workspace: true }).args;
  assert.deepEqual(ws.slice(ws.indexOf("--plugin-dir")), WS_PLUGIN);
  assert.equal(ws.filter((a) => a === "--plugin-dir").length, 1, "one plugin dir");
  assert.ok(!ws.includes(PLUGIN[1]), "the repo plugin dir is not passed");
  assert.deepEqual(plan({}).args.slice(-2), PLUGIN, "a repo launch is as before");
  assert.deepEqual(norm(plan({ workspace: false }).args), norm(plan({}).args), "workspace: false is a repo launch");
  assert.deepEqual(norm(ws, "--plugin-dir"), norm(plan({}).args, "--plugin-dir"), "nothing else differs");
});

test("R-workspaces-007, R-workspaces-013: claude-local on a workspace adds WebFetch to the lean tools and nothing else; a repo launch is unchanged", async () => {
  const { claudeLocalBackend, claudeLocalLeanArgs } = await lean();
  const req = { launch: { model: "qwen3:8b" }, hookPort: PORT };
  const repo = claudeLocalBackend.prepare(req).args;
  const ws = claudeLocalBackend.prepare({ ...req, workspace: true }).args;
  const tools = (a) => a[a.indexOf("--tools") + 1];
  assert.equal(tools(repo), "Read,Edit,Write,Bash,Grep,Glob,Skill", "repo lean list unchanged");
  assert.equal(tools(ws), "Read,Edit,Write,Bash,Grep,Glob,Skill,WebFetch");
  assert.ok(!tools(ws).includes("WebSearch"));
  const at = ws.indexOf("--append-system-prompt");
  assert.ok(at > 0 && ws[at + 1].includes("outbox"), "the workspace text rides always-on, so a local model need not choose to read it");
  assert.equal(repo.includes("--append-system-prompt"), false, "a repo launch carries none");
  const wsRest = [...ws.slice(0, at), ...ws.slice(at + 2)];
  assert.deepEqual(norm(wsRest, "--tools", "--plugin-dir"), norm(repo, "--tools", "--plugin-dir"), "every other flag is the same");
  assert.deepEqual(ws.slice(ws.indexOf("--plugin-dir"), ws.indexOf("--plugin-dir") + 2), WS_PLUGIN);
  assert.deepEqual(repo.slice(repo.indexOf("--plugin-dir"), repo.indexOf("--plugin-dir") + 2), PLUGIN);
  assert.deepEqual(claudeLocalLeanArgs(), claudeLocalLeanArgs(false), "no argument = repo launch");
});
