/**
 * `POST /api/routewords` (R-prompts-011): what the model is told about this desktop, which of its words come back, and that every
 * failure is a sentence. The model is a stub `claude` (or a fake paid call); no words of a real person stand here.
 *
 * Real banner phrasing appears in one fixture, under the carve-out `pluginaskmodel.test.mjs` takes: written to a temp stub
 * whose stdout is read by the host, never rendered into a terminal.
 */
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";

const DIR = mkdtempSync(join(tmpdir(), "wp-routewords-"));
after(() => rmSync(DIR, { recursive: true, force: true }));
// Before any import: the halt latch below must be written here, never into this desktop's own state.
process.env.WATERPLANE_CONFIG_DIR = join(DIR, "config");
process.env.WATERPLANE_STATE_DIR = join(DIR, "state");
process.env.WATERPLANE_ROOT = DIR;
mkdirSync(join(DIR, "state"));
const { goodWords, resetWordsLimits, suggestRouteWords, wordsPrompt, WORDS_GUIDANCE, WORDS_MAX_PER_HOUR } = await import("../dist/routewords/routewords.js");
const { readmeSentence, routeContext } = await import("../dist/routewords/routecontext.js");
const { ROUTE_WORDS_ROUTES } = await import("../dist/routes/apiroutewords.js");
const { setHalted } = await import("../dist/halt.js");
const { SUMMARY_MODEL } = await import("../dist/sessions/knobs.js");
const { passiveAllows } = await import("../dist/passive.js");
const { HALT_REFUSAL } = await import("@waterplane/shared");

const repo = (name, over = {}) => ({ id: `id-${name}`, repoName: name, branch: "main", isPrimary: true, worktreePath: join(DIR, name), outboxCount: 0, changedCount: 0, ...over });
const TARGETS = [
  repo("seaplane", { displayName: "waterplane" }), repo("seaplane", { id: "id-seaplane-wt", isPrimary: false, displayName: "waterplane", worktreePath: join(DIR, "seaplane-wt") }),
  repo("garden-app"), repo("Workspace", { kind: "workspace" }),
];
const NOW = Date.UTC(2026, 11, 28, 20, 40);
const src = (over = {}) => ({
  targets: async () => TARGETS,
  sessions: () => [
    { id: "s1", running: true, cwd: join(DIR, "garden-app"), tabTitle: "Watering plan", firstPrompt: "plan the watering of the beds", createdAt: 50 },
    { id: "s2", running: true, cwd: join(DIR, "seaplane-wt", "packages"), firstPrompt: "the bell counts twice after a restart", createdAt: 40 },
    { id: "sh", running: true, cwd: join(DIR, "garden-app"), tabTitle: "a shell", backend: "shell", createdAt: 60 },
    { id: "auto", running: true, cwd: join(DIR, "garden-app"), tabTitle: "Nightly sweep", firstPrompt: "nightly: sweep the logs", origin: { kind: "schedule" }, createdAt: 70 },
    { id: "ending", running: false, cwd: join(DIR, "garden-app"), tabTitle: "On its way out", createdAt: 5 },
  ],
  closed: () => [
    { cwd: join(DIR, "garden-app"), firstPrompt: "make the font of the seed list larger", closedAt: 30 }, { cwd: join(DIR, "garden-app"), firstPrompt: "posted by an agent, not a person", kind: "agent", closedAt: 31 },
    { cwd: join(DIR, "seaplane"), firstPrompt: "look at .claude/inbox/shot-1.png (marked: circle)\nthe tabs   are too small on the phone", closedAt: 20 },
    { cwd: join(DIR, "seaplane"), firstPrompt: "/compact now please", closedAt: 19 },
    { cwd: join(DIR, "seaplane"), firstPrompt: "yes, go on", closedAt: 18 },
  ],
  readme: async (dir) => (dir.endsWith("garden-app") ? "Plans what to sow and when." : ""),
  now: () => NOW,
  ...over,
});
const SAID = { "garden-app": ["sow*", "seed list"], waterplane: ["tabs", "bell"] };
const completes = (o, seen = []) => async (r) => { seen.push(r); return { ok: true, text: typeof o === "string" ? o : JSON.stringify(o), engine: "claude-p" }; };
beforeEach(() => resetWordsLimits());

let stubs = 0;
/** Runs `fn` with a stub `claude` whose body is `sh`; answers its argv file. */
async function withClaude(sh, fn) {
  const p = join(DIR, `claude-${++stubs}`);
  writeFileSync(p, `#!/bin/sh\nprintf '%s\\n' "$@" > "${p}.argv"\npwd > "${p}.cwd"\ncat > "${p}.in"\n${sh}\n`);
  chmodSync(p, 0o755);
  const prev = process.env.WATERPLANE_CLAUDE_BIN;
  process.env.WATERPLANE_CLAUDE_BIN = p;
  try { return await fn(p); } finally { if (prev === undefined) delete process.env.WATERPLANE_CLAUDE_BIN; else process.env.WATERPLANE_CLAUDE_BIN = prev; }
}
const prints = (o) => `cat <<'WP_EOF'\n${JSON.stringify(o)}\nWP_EOF`;

// ── what the model is told ─────────────────────────────────────────────────

test("R-prompts-011: the repos stand with what they are, their open sessions and how a person's earlier requests began", async () => {
  const ctx = await routeContext(src(), ["id-seaplane-wt"]);
  assert.deepEqual(ctx.repos.map((r) => r.id), ["id-seaplane", "id-garden-app", "id-Workspace"], "used last first; a worktree is its repo");
  const [wp, garden, ws] = ctx.repos;
  assert.deepEqual([wp.name, wp.folder], ["waterplane", "seaplane"]);
  assert.deepEqual(wp.open, [{ id: "s2", title: "the bell counts twice after a restart" }], "a session in a worktree, without a name yet");
  assert.deepEqual(wp.asked, ["the bell counts twice after a restart", "look at the tabs are too small on the phone"], "the first prompt of a session: no path, no yes, no command, nothing automatic");
  assert.deepEqual(garden.open.map((s) => s.title), ["Nightly sweep", "Watering plan"], "newest first, never a shell");
  assert.deepEqual(garden.asked, ["plan the watering of the beds", "make the font of the seed list larger"]);
  assert.equal(garden.desc, "Plans what to sow and when.");
  assert.match(ws.desc, /belong to no repo/);
  const told = wordsPrompt(ctx);
  assert.match(told, /\n- waterplane \(folder seaplane\) \| open: the bell/);
});

test("R-prompts-011: what was typed into a shell is never told, also once its tab is closed", async () => {
  const typed = "export GARDEN_TOKEN=made-up-0123456789";
  // The sent log keeps a shell's lines; a closed shell's row holds no prompt. Only the rows are read.
  const ctx = await routeContext(src({
    sessions: () => [], closed: () => [{ cwd: join(DIR, "garden-app"), title: "a shell", launch: { backend: "shell" }, closedAt: 90 }],
    sent: () => [{ sessionId: "gone-shell", repoDir: join(DIR, "garden-app"), actor: "user", kind: "prompt", text: typed, ts: 90 }],
  }));
  assert.doesNotMatch(wordsPrompt(ctx), /GARDEN_TOKEN/);
  // A row an older host wrote, when a shell's lines were still kept as prompts.
  const old = await routeContext(src({ sessions: () => [], closed: () => [{ cwd: join(DIR, "garden-app"), title: "a shell", firstPrompt: typed, launch: { backend: "shell" }, closedAt: 90 }] }));
  assert.deepEqual(old.repos.flatMap((r) => r.asked), []);
});

test("R-prompts-011: with more open sessions than are told, the ones used last are told", async () => {
  // As `sessions.list()` gives them: in the order they were opened.
  const many = Array.from({ length: 25 }, (_, i) => ({ id: `n${i}`, running: true, cwd: join(DIR, "garden-app"), tabTitle: `Bed ${i}`, createdAt: 100 + i }));
  many[0].lastTurnAt = 900; // opened first, and still worked in
  const garden = (await routeContext(src({ sessions: () => many }))).repos.find((r) => r.id === "id-garden-app");
  assert.equal(garden.open.length, 20);
  assert.deepEqual([garden.open[0].title, garden.open[1].title, garden.open.at(-1).title], ["Bed 0", "Bed 24", "Bed 6"]);
});

test("a list too long for the call leaves out the repos used least", async () => {
  const short = wordsPrompt(await routeContext(src(), ["id-garden-app"]), 300);
  assert.match(short, /- garden-app/); assert.doesNotMatch(short, /- Workspace/);
});

test("a README's first sentence, past its title, badges, links and tags", () => {
  assert.equal(readmeSentence("# Garden\n\n[![ci](a.svg)](b) ![x](y)\n\n[Docs](a) · [Install](b)\n\nPlans **what** to [sow](z) and when. And more.\n"), "Plans what to sow and when.");
  assert.equal(readmeSentence('<p align="center"><img src="a.png"></p>\n<h1>Garden</h1>\n\n> A planner for\n> small beds! Yes.'), "A planner for small beds!");
  assert.equal(readmeSentence("The garden planner\n======\n```\nnpm i\n```\n- a list\n"), "");
  assert.equal(readmeSentence(`# T\n\n${"word ".repeat(80)}`).length <= 160, true);
  assert.equal(readmeSentence(""), "");
});

test("a README is read from the checkout itself, never through a link out of it", async () => {
  for (const d of ["real", "linked"]) mkdirSync(join(DIR, d));
  writeFileSync(join(DIR, "real", "README.md"), "# Real\n\nKeeps the bees counted.\n");
  writeFileSync(join(DIR, "outside.md"), "The person's own private notes.\n");
  symlinkSync(join(DIR, "outside.md"), join(DIR, "linked", "README.md"));
  const { readme: _r, ...rest } = src({ targets: async () => [repo("real"), repo("linked")] });
  assert.deepEqual((await routeContext(rest)).repos.map((r) => r.desc), ["Keeps the bees counted.", ""]);
});

// ── the answer ─────────────────────────────────────────────────────────────

test("R-prompts-011: one call through the real seam: words for the list come back, the repos are told on stdin and in no repo's folder", async () => {
  const meters = [];
  await withClaude(prints({ type: "result", result: JSON.stringify(SAID), usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 2, cache_creation_input_tokens: 3 } }), async (bin) => {
    const out = await suggestRouteWords({ text: "garden-app: seed list\n" }, src({ meter: (m) => meters.push(m) }));
    assert.deepEqual(out, { ok: true, add: [{ target: "garden-app", words: ["sow*"] }, { target: "waterplane", words: ["tabs", "bell"] }] }, "what the list has already is left out");
    assert.match(readFileSync(`${bin}.in`, "utf8"), /watering of the beds/);
    const argv = readFileSync(`${bin}.argv`, "utf8");
    assert.ok(!argv.includes("watering of the beds"), "what the person asked is not in the process list");
    for (const f of ["--tools", "--setting-sources", "--thinking", "disabled", "--no-session-persistence"]) assert.ok(argv.split("\n").includes(f), f);
    assert.ok(!readFileSync(`${bin}.cwd`, "utf8").startsWith(join(DIR, "garden-app")));
  });
  assert.deepEqual(meters, [{ service: "claude", model: SUMMARY_MODEL, kind: "routewords", cacheRead: 2, cacheWrite: 3, inTok: 15, outTok: 5, ts: NOW }]);
});

test("R-prompts-011: a word that fits another repo, a repo's own name, a regex or an unknown repo is dropped", async () => {
  const ctx = await routeContext(src());
  assert.deepEqual(goodWords([
    ["garden-app", ["the bell", "garden", "seed", "/x+/", "a, b", "ok", "compost", "Compost", "shared word"]],
    ["waterplane (folder seaplane)", ["phone", "shared word"]], ["nowhere", ["thing"]],
  ], ctx, ""), [{ target: "garden-app", words: ["seed", "compost"] }, { target: "waterplane", words: ["phone"] }]);
  assert.deepEqual(goodWords([["garden-app", ["compost"]]], { ...ctx, repos: [...ctx.repos, { ...ctx.repos.find((r) => r.name === "garden-app"), id: "twin" }] }, ""), [], "two repos of one name");
});

test("the wording can be replaced, the answer's shape cannot", async () => {
  mkdirSync(join(DIR, "config", "prompts"), { recursive: true });
  const f = join(DIR, "config", "prompts", "routewords.md"), seen = [];
  writeFileSync(f, "Pick by the moon.\n");
  await suggestRouteWords({ text: "" }, src({ complete: completes(SAID, seen) }));
  rmSync(f);
  assert.ok(seen[0].system.includes("Pick by the moon.") && !seen[0].system.includes(WORDS_GUIDANCE) && seen[0].system.includes("Answer with JSON only"));
});

// ── every failure is a sentence ────────────────────────────────────────────

test("R-prompts-011: nonsense, a blocked account, a signed-out CLI, a broken route and a missing list are sentences", async () => {
  const ask = (sh) => withClaude(sh, () => suggestRouteWords({ text: "" }, src()));
  for (const [sh, why] of [
    [prints({ type: "result", result: "I would say vault." }), /not a list of words/],
    [`${prints({ type: "result", is_error: true, result: "You've hit your session limit · resets 5:10pm (Europe/Berlin)" })}\nexit 1`, /account turned the call down/],
    [`${prints({ type: "result", is_error: true, result: "Not logged in · Please run /login" })}\nexit 1`, /signed out on the desktop/],
    ["exit 3", /failed to start or ended early/],
  ]) { const out = await ask(sh); assert.equal(out.ok, false); assert.match(out.why, why); }
  for (const bad of [undefined, null, {}, { text: 7 }]) assert.match((await suggestRouteWords(bad, src())).why, /did not arrive/);
  process.env.WATERPLANE_SIDECAR_SUMMARY = "nonsense";
  try { assert.match((await suggestRouteWords({ text: "" }, src())).why, /not an engine this host knows/); } finally { delete process.env.WATERPLANE_SIDECAR_SUMMARY; }
});

test("R-prompts-011: a call that throws is a sentence, and the log line holds nothing that was told", async (t) => {
  const lines = [];
  t.mock.method(console, "error", (...a) => lines.push(a.join(" ")));
  const out = await suggestRouteWords({ text: "" }, src({ complete: async (r) => { throw new Error(`cannot read ${r.prompt}`); } }));
  assert.equal(out.ok, false);
  assert.equal(lines.length, 1); assert.ok(!lines[0].includes("garden"), lines[0]);
});

test("R-prompts-011: nothing is bought while halted, past the hour's limit, or beside one that still runs", async () => {
  const seen = [], deps = src({ complete: completes(SAID, seen) });
  setHalted(true);
  assert.ok(existsSync(join(DIR, "state", "halt.json")), "the latch of this test, not of this desktop");
  try { assert.deepEqual(await suggestRouteWords({ text: "" }, deps), { ok: false, why: HALT_REFUSAL }); } finally { setHalted(false); }
  assert.equal(seen.length, 0);
  let now = NOW;
  const clocked = { ...deps, now: () => now };
  for (let i = 0; i < WORDS_MAX_PER_HOUR; i++) assert.equal((await suggestRouteWords({ text: "" }, clocked)).ok, true);
  assert.match((await suggestRouteWords({ text: "" }, clocked)).why, /in an hour/);
  now += 3_600_000;
  let done;
  const first = suggestRouteWords({ text: "" }, { ...clocked, complete: () => new Promise((r) => { done = r; }) });
  while (!done) await new Promise((r) => setImmediate(r));
  assert.match((await suggestRouteWords({ text: "" }, clocked)).why, /still writing/);
  done({ ok: false, why: "no" });
  assert.deepEqual(await first, { ok: false, why: "no" });
  assert.equal((await suggestRouteWords({ text: "" }, clocked)).ok, true, "its place is free again");
});

// ── the route ──────────────────────────────────────────────────────────────

test("R-prompts-011: the route answers 200 in words for a cut-off and a too large body, and a kids' phone is refused", async () => {
  const [r] = ROUTE_WORDS_ROUTES;
  const ctx = { root: DIR, sessions: { list: () => [], listClosed: () => [] } };
  const server = createServer((req, res) => { void r.handler({ req, res, params: {}, rest: [] }, ctx); });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  try {
    const post = async (body) => { const a = await fetch(`http://127.0.0.1:${server.address().port}/`, { method: "POST", body }); return [a.status, await a.json()]; };
    assert.deepEqual(await post('{"text": "larg'), [200, { ok: false, why: "The list of words did not arrive; try again." }]);
    const [status, big] = await post(JSON.stringify({ text: "x".repeat(300_000) }));
    assert.equal(status, 200); assert.match(big.why, /too long/);
  } finally { server.closeAllConnections(); server.close(); }
  assert.equal(passiveAllows("POST", "/api/routewords", new URLSearchParams(), () => true), false);
});
