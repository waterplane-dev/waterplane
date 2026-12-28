/**
 * `PluginWorkApi` (plugin API 2.26): the in-repo gate and the switched-off activation on a real registry, what a live session
 * is said to be doing, its newest finished answer, and one extension calling another.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { PluginRegistry } = await import("../dist/plugins/pluginregistry.js");
const { lastAnswerOf, sessionNow, sessionsNowOf } = await import("../dist/plugins/pluginwork.js");
const { resetWriteLimits } = await import("../dist/plugins/pluginwrite.js");
const { PLUGIN_API_VERSION, PLUGIN_MANIFEST, promptFingerprint } = await import("@waterplane/shared");

const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); after(() => rmSync(d, { recursive: true, force: true })); return d; };
function pluginDir(dir, id) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, PLUGIN_MANIFEST), JSON.stringify({ id, name: id, version: "1", apiVersion: PLUGIN_API_VERSION }));
  writeFileSync(join(dir, "host.mjs"), `export function activate(api) { (globalThis.__workApis ??= {})[${JSON.stringify(id)}] = api; }`);
  return dir;
}
const box = (o = {}) => ({ kind: "select", question: "Which database?", options: [{ index: 1, label: "SQLite" }, { index: 2, label: "Postgres" }], ...o });
const session = (o = {}) => ({ id: "s1", cwd: "/r/shop", title: "shop · side", running: true, createdAt: 1, ...o });

async function registry(list = []) {
  const root = tmp("wp-work-root-"), cfg = tmp("wp-work-cfg-"), dirs = { one: pluginDir(tmp("wp-work-ext-"), "one"), two: pluginDir(tmp("wp-work-ext-"), "two") };
  pluginDir(join(cfg, "plugins", "outside"), "outside");
  const asked = [], meters = [];
  const reg = new PluginRegistry({
    root, configDir: cfg,
    sessions: { list: () => list, get: (id) => list.find((s) => s.id === id) ?? null, setPluginBadge: () => {}, getTranscript: (id) => ({ sessionId: id, source: "jsonl", updatedAt: 9, turns: [{ id: "t", n: 1, prompt: "do", blocks: [{ kind: "text", text: "Done." }] }] }) },
    decision: () => {}, meter: (m) => meters.push(m), notify: () => {}, usage: () => ({ ok: false }), changed: () => {}, targets: async () => [],
    complete: async (r) => { asked.push(r); return { ok: true, text: "a script", engine: "claude-p", usd: 0.5, usage: { inTok: 4, outTok: 1, cacheRead: 2, cacheWrite: 0 } }; },
    locateBuiltin: (id) => ({ dir: dirs[id], hostFile: join(dirs[id], "host.mjs") }),
  });
  after(() => reg.shutdownAll());
  await reg.loadBuiltins(["one", "two"], null);
  await reg.loadAll();
  return { reg, asked, meters, api: globalThis.__workApis };
}

test("an external plugin's call of every one of them throws; a switched-off extension gets nothing", async () => {
  const { api, reg } = await registry([session()]);
  const no = /outside is not part of .*: only an in-repo extension may/;
  assert.throws(() => api.outside.sessionsNow(), no);
  assert.throws(() => api.outside.writerInfo("best"), no);
  for (const call of [() => api.outside.recentWork({ from: 0 }), () => api.outside.lastAnswer("s1"), () => api.outside.write({ system: "s", prompt: "p", writer: "best" }), () => api.outside.callPlugin("one", "m", {})]) await assert.rejects(call, no);
  assert.equal(api.one.sessionsNow().length, 1);
  reg.entries.find((e) => e.manifest.id === "one").gen++;
  assert.deepEqual([api.one.sessionsNow(), await api.one.recentWork({ from: 0 }), await api.one.lastAnswer("s1")], [[], [], null]);
  assert.match((await api.one.write({ system: "s", prompt: "p", writer: "best" })).why, /switched off/);
  assert.match(api.one.writerInfo("best").why, /switched off/);
  assert.match((await api.one.callPlugin("two", "m", {})).error, /switched off/);
});

test("write goes through the one seam as a long call, metered as the plugin, with its price", async () => {
  resetWriteLimits();
  const { api, asked, meters } = await registry();
  const out = await api.one.write({ system: "s", prompt: "p", writer: "cheaper" });
  assert.deepEqual({ ...out, ms: 0 }, { ok: true, text: "a script", ms: 0, model: "sonnet", usd: 0.5 });
  assert.deepEqual([asked[0].model, asked[0].long, asked[0].prompt], ["sonnet", {}, "p"]);
  assert.deepEqual([meters[0].kind, meters[0].inTok, meters[0].outTok], ["plugin:one", 6, 1]);
});

test("one extension calls another in process; itself, an unknown one and an outside plugin are refused in words", async () => {
  const { api } = await registry();
  api.two.handle("add", (args, caller) => ({ sum: args.a + args.b, device: caller.deviceId, kind: caller.kind }));
  api.outside.handle("add", () => 1);
  assert.deepEqual(await api.one.callPlugin("two", "add", { a: 1, b: 2 }), { ok: true, result: { sum: 3, device: null, kind: "unknown" } });
  assert.match((await api.one.callPlugin("one", "add", {})).error, /cannot call itself/);
  assert.match((await api.one.callPlugin("outside", "add", {})).error, /not part of/);
  assert.match((await api.one.callPlugin("gone", "add", {})).error, /no plugin "gone"/);
});

test("what a session is doing: a box, a question in prose, a turn, a hold the desktop ends itself, nothing", () => {
  const p = box();
  const asks = sessionNow(session({ prompt: p, turnActive: true, tabTitle: "pick a database", turnStartedAt: 5, idleSince: 3 }));
  assert.deepEqual(asks, {
    id: "s1", title: "pick a database", repoDir: "/r/shop", repoName: "shop", state: "asks", since: null,
    box: { question: "Which database?", options: [{ index: 1, label: "SQLite" }, { index: 2, label: "Postgres" }], fingerprint: promptFingerprint(p), multi: false, personOnly: false },
  });
  assert.deepEqual([sessionNow(session({ asking: { text: "Go on?", at: 7 } })).state, sessionNow(session({ asking: { text: "Go on?", at: 7 } })).since], ["asks", 7]);
  assert.deepEqual([sessionNow(session({ awaitingInput: true })).state, sessionNow(session({ awaitingInput: true })).box], ["asks", null]);
  assert.equal(sessionNow(session({ turnActive: true, asking: { text: "x", at: 1 } })).state, "working");
  assert.equal(sessionNow(session({ limit: { blocked: true, blockedSince: 4 } })).state, "working");
  assert.deepEqual([sessionNow(session({ idleSince: 8 })).state, sessionNow(session({ idleSince: 8 })).since], ["done", 8]);
});

test("a permission, a plan, a trust box and anything the answer gate refuses is a person's", () => {
  const only = (o) => sessionNow(session({ prompt: box(o) })).box.personOnly;
  for (const kind of ["trust", "tool", "plan"]) assert.equal(only({ kind }), true, kind);
  assert.equal(only({ question: "Push to main?" }), true);
  assert.equal(only({ kind: "question" }), false);
  assert.equal(sessionNow(session({ prompt: box({ ask: "The full question", multi: true }) })).box.question, "The full question");
});

test("the list: those that ask, then done, then working, newest first; shells, companions and ended ones left out", () => {
  const list = [
    session({ id: "w", turnActive: true, turnStartedAt: 9 }), session({ id: "d1", idleSince: 1 }), session({ id: "d2", idleSince: 2 }),
    session({ id: "a", prompt: box() }), session({ id: "sh", backend: "shell" }), session({ id: "c", companionOf: "w" }), session({ id: "x", running: false }),
  ];
  assert.deepEqual(sessionsNowOf(list).map((s) => s.id), ["a", "d2", "d1", "w"]);
});

test("the last answer is the newest FINISHED turn, block by block", async () => {
  const turn = (id, sentAt, blocks, o = {}) => ({ id, n: 1, prompt: `ask ${id}<system-reminder>x</system-reminder>`, sentAt, endedAt: sentAt + 1, blocks, ...o });
  const words = { kind: "text", text: "Done." }, call = { kind: "tool", id: "t", name: "Bash", label: "" };
  const doc = { updatedAt: 99, turns: [turn("a", 10_000, [words, call, words]), turn("b", 90_000, [words]), turn("c", 91_000, [{ kind: "screen", text: "/cost" }], { local: "log" })] };
  assert.deepEqual(lastAnswerOf(doc, false), { turnId: "b", at: 90_001, ask: "ask b", blocks: [{ type: "text", text: "Done." }] });
  assert.deepEqual(lastAnswerOf(doc, true, 90_000).blocks.map((b) => b.type), ["text", "other", "text"], "b still runs");
  assert.equal(lastAnswerOf(doc, true, 200_000).turnId, "b", "the prompt that runs is not in the log yet: b was finished before it");
  assert.equal(lastAnswerOf({ updatedAt: 1, turns: [] }, false), null);
  assert.equal(lastAnswerOf(null, false), null);
  const { api } = await registry([session()]);
  assert.equal((await api.one.lastAnswer("s1")).blocks[0].text, "Done.");
  assert.equal(await api.one.lastAnswer("nobody"), null);
});
