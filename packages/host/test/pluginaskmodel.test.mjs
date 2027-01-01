/**
 * `api.askModel` (plugin API 2.22): a plugin's cheap one-shot completion.
 *
 * Two halves: the seam (`sidecar.ts`'s `runCompletionTask`, against a stub `claude` that prints an
 * envelope) keeps an answer WHOLE (newlines, past 240 chars) and turns every failure into a sentence;
 * the API member (`plugins/pluginask.ts`, through a real registry with a fake paid call) refuses
 * before spending, meters as the plugin, and never rejects.
 *
 * Real banner phrasing appears in one fixture here, under the carve-out `headlesslimit.test.mjs` and
 * `sidecar.test.mjs` take: it is written to a temp stub whose stdout is read by `execFile`, never
 * rendered into a terminal.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { runCompletionTask } = await import("../dist/sidecar.js");
const { askModelFor, ASK_MODEL_MAX_INPUT, ASK_MAX_IN_FLIGHT, ASK_MAX_PER_MINUTE, modelInfo, resetAskLimits, sessionModelInfo } = await import("../dist/plugins/pluginask.js");
const { PluginRegistry } = await import("../dist/plugins/pluginregistry.js");
const { PLUGIN_API_VERSION, PLUGIN_MANIFEST, HALT_REFUSAL } = await import("@waterplane/shared");

const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); after(() => rmSync(d, { recursive: true, force: true })); return d; };
const BIN_DIR = tmp("wp-askmodel-bin-");

/** A stub `claude` that prints its argv to `argv.txt`, then `out` on stdout, and exits `code`. */
function stubClaude(name, out, code = 0) {
  const p = join(BIN_DIR, name);
  writeFileSync(p, `#!/bin/sh\nprintf '%s\\n' "$@" > "${join(BIN_DIR, name)}.argv"\ncat >/dev/null\ncat <<'WATERPLANE_EOF'\n${out}\nWATERPLANE_EOF\nexit ${code}\n`);
  chmodSync(p, 0o755);
  return p;
}
const withBin = async (bin, fn) => {
  const prev = process.env.WATERPLANE_CLAUDE_BIN;
  process.env.WATERPLANE_CLAUDE_BIN = bin;
  try { return await fn(); } finally {
    if (prev === undefined) delete process.env.WATERPLANE_CLAUDE_BIN; else process.env.WATERPLANE_CLAUDE_BIN = prev;
  }
};
const req = (extra = {}) => ({ cwd: BIN_DIR, prompt: "p", system: "s", model: "haiku", ...extra });

// ── the seam ───────────────────────────────────────────────────────────────

test("an answer comes back whole: newlines kept, past 240 chars, usage read, summary flags + --thinking disabled", async () => {
  const answer = `{"action":"add_backlog",\n  "text":"${"x".repeat(400)}"}`;
  const bin = stubClaude("claude-ok", JSON.stringify({ type: "result", result: answer, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 2, cache_creation_input_tokens: 3 } }));
  const out = await withBin(bin, () => runCompletionTask(req()));
  assert.equal(out.ok, true);
  assert.equal(out.text, answer);
  assert.deepEqual(JSON.parse(out.text).text.length, 400);
  assert.deepEqual(out.usage, { inTok: 10, outTok: 5, cacheRead: 2, cacheWrite: 3 });
  const argv = readFileSync(`${bin}.argv`, "utf8").split("\n");
  for (const f of ["-p", "--setting-sources", "user", "--tools", "--thinking", "disabled", "--system-prompt", "--no-session-persistence"]) assert.ok(argv.includes(f), f);
});

test("maxChars caps the answer, trimmed, never reflowed", async () => {
  const bin = stubClaude("claude-long", JSON.stringify({ type: "result", result: "  ab\ncdef  " }));
  const out = await withBin(bin, () => runCompletionTask(req({ maxChars: 4 })));
  assert.deepEqual(out.ok && out.text, "ab\nc");
});

test("an account block, an errored envelope, an empty answer and a missing binary are sentences, never text", async () => {
  const blocked = stubClaude("claude-limited", JSON.stringify({ type: "result", is_error: true, result: "You've hit your session limit · resets 5:10pm (Europe/Berlin)" }), 1);
  const a = await withBin(blocked, () => runCompletionTask(req()));
  assert.equal(a.ok, false); assert.match(a.why, /account turned the call down/);
  const err = stubClaude("claude-err", JSON.stringify({ type: "result", is_error: true, result: "Overloaded" }), 1);
  const b = await withBin(err, () => runCompletionTask(req()));
  assert.equal(b.ok, false); assert.match(b.why, /reported an error/);
  assert.doesNotMatch(b.why, /Overloaded/, "the CLI's error text is not handed on");
  const out = stubClaude("claude-signedout", JSON.stringify({ type: "result", is_error: true, result: "Failed to authenticate" }), 1);
  const e = await withBin(out, () => runCompletionTask(req()));
  assert.equal(e.ok, false); assert.match(e.why, /signed out on the desktop/);
  const empty = stubClaude("claude-empty", JSON.stringify({ type: "result", result: "   " }));
  const c = await withBin(empty, () => runCompletionTask(req()));
  assert.equal(c.ok, false); assert.match(c.why, /empty answer/);
  const d = await withBin(join(BIN_DIR, "does-not-exist"), () => runCompletionTask(req()));
  assert.equal(d.ok, false); assert.match(d.why, /failed to start or ended early/);
});

/** A stub that keeps what it was given on stdin, runs `body`, and is found by name. */
function stubReading(name, body) {
  const p = join(BIN_DIR, name);
  writeFileSync(p, `#!/bin/sh\nprintf '%s\\n' "$@" > "${p}.argv"\n${body}\n`);
  chmodSync(p, 0o755);
  return p;
}
const lines = (...o) => o.map((x) => `printf '%s\\n' '${JSON.stringify(x)}'`).join("\n");

test("quick: a picture goes in as stream-json beside the words, and the last line is the envelope", async () => {
  const p = join(BIN_DIR, "claude-pic");
  const bin = stubReading("claude-pic", `cat > "${p}.in"\n${lines({ type: "system", subtype: "init" }, { type: "rate_limit_event", rate_limit_info: { status: "allowed" } }, { type: "result", result: '{"do":"run"}', total_cost_usd: 0.001, usage: { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } })}`);
  const out = await withBin(bin, () => runCompletionTask(req({ prompt: "make it bigger", quick: { timeoutMs: 10_000, image: { mime: "image/png", b64: "QUJD" } } })));
  assert.deepEqual([out.ok, out.text, out.usd, out.usage.outTok], [true, '{"do":"run"}', 0.001, 2]);
  const argv = readFileSync(`${bin}.argv`, "utf8").split("\n");
  assert.equal(argv[argv.indexOf("--input-format") + 1], "stream-json"); assert.equal(argv[argv.indexOf("--output-format") + 1], "stream-json");
  assert.ok(!argv.includes("--include-partial-messages")); assert.ok(argv.includes("--no-session-persistence"));
  const said = JSON.parse(readFileSync(`${p}.in`, "utf8")).message.content;
  assert.deepEqual(said, [{ type: "image", source: { type: "base64", media_type: "image/png", data: "QUJD" } }, { type: "text", text: "make it bigger" }]);
});

test("quick: answered at the deadline, and nothing of it is left running", async () => {
  const mark = join(BIN_DIR, "still-here");
  const bin = stubReading("claude-slow", `(sleep 1.2; touch "${mark}") &\nsleep 5`);
  const t0 = Date.now();
  const out = await withBin(bin, () => runCompletionTask(req({ quick: { timeoutMs: 400 } })));
  assert.deepEqual(out, { ok: false, why: "The model did not answer within 0.4 seconds." });
  assert.ok(Date.now() - t0 < 1100, "the caller did not wait for the process to end");
  await new Promise((r) => setTimeout(r, 1300));
  assert.equal(existsSync(mark), false, "the group was ended");
});

test("quick: a CLI that ends without reading a large picture is a sentence, never a crash; an answer that names a limit is an answer", async () => {
  const b64 = "A".repeat(1_400_000);
  const gone = stubReading("claude-gone", `${lines({ type: "result", is_error: true, result: "Not logged in · Please run /login" })}\nexit 1`);
  const a = await withBin(gone, () => runCompletionTask(req({ quick: { timeoutMs: 10_000, image: { mime: "image/jpeg", b64 } } })));
  assert.equal(a.ok, false); assert.match(a.why, /signed out on the desktop/);
  const titled = stubClaude("claude-titled", JSON.stringify({ type: "result", result: '{"session":"You\'ve hit your session limit · resets 5:10pm (Europe/Berlin)"}' }));
  assert.equal((await withBin(titled, () => runCompletionTask(req({ quick: { timeoutMs: 10_000 } })))).ok, true);
});

// ── the API member ─────────────────────────────────────────────────────────

test("askModelFor: refuses bad input and a halt before spending, meters as the plugin, never rejects", async () => {
  let spent = 0;
  const meters = [];
  const complete = async (r) => { spent++; assert.equal(r.model.length > 0, true); return { ok: true, text: "answer", engine: "claude-p", usage: { inTok: 1, outTok: 2, cacheRead: 3, cacheWrite: 4 } }; };
  const deps = { complete, meter: (m) => meters.push(m), halted: () => null, cwd: () => BIN_DIR };
  assert.match((await askModelFor("p", deps, { system: "s", prompt: "  " })).why, /nothing to ask/);
  assert.match((await askModelFor("p", deps, { system: 1, prompt: "x" })).why, /both text/);
  assert.match((await askModelFor("p", deps, { system: "s", prompt: "x".repeat(ASK_MODEL_MAX_INPUT + 1) })).why, /longer than/);
  assert.deepEqual(await askModelFor("p", { ...deps, halted: () => HALT_REFUSAL }, { system: "s", prompt: "x" }), { ok: false, why: HALT_REFUSAL });
  assert.equal(spent, 0, "nothing was bought for a refusal");
  const ok = await askModelFor("p", deps, { system: "s", prompt: "x" });
  assert.equal(ok.ok, true); assert.equal(ok.text, "answer"); assert.equal(typeof ok.ms, "number");
  assert.equal(meters.length, 1);
  assert.equal(meters[0].kind, "plugin:p"); assert.equal(meters[0].inTok, 8); assert.equal(meters[0].outTok, 2);
  const why = await askModelFor("p", { ...deps, complete: async () => ({ ok: false, why: "The model did not answer within 60 seconds." }) }, { system: "s", prompt: "x" });
  assert.deepEqual(why, { ok: false, why: "The model did not answer within 60 seconds." });
  const thrown = await askModelFor("p", { ...deps, complete: async () => { throw new Error("boom"); } }, { system: "s", prompt: "x" });
  assert.equal(thrown.ok, false, "a throw is an answer, not a rejection");
  assert.equal(meters.length, 1, "a failed call meters nothing");
});

test("askModelFor: a plugin has a few calls in flight and a few a minute; past that is a sentence, nothing spawned", async () => {
  resetAskLimits();
  let spent = 0;
  const gates = [];
  const complete = () => { spent++; return new Promise((res) => gates.push(() => res({ ok: true, text: "a", engine: "claude-p" }))); };
  const deps = { complete, meter: () => {}, halted: () => null, cwd: () => BIN_DIR };
  const q = { system: "s", prompt: "x" };
  const first = Array.from({ length: ASK_MAX_IN_FLIGHT }, () => askModelFor("loop", deps, q));
  const over = await askModelFor("loop", deps, q);
  assert.equal(over.ok, false); assert.match(over.why, /still busy/);
  assert.equal(spent, ASK_MAX_IN_FLIGHT, "the refused call spawned nothing");
  gates.forEach((g) => g());
  assert.ok((await Promise.all(first)).every((r) => r.ok));
  assert.equal((await askModelFor("loop", { ...deps, complete: async () => ({ ok: false, why: "no" }) }, q)).ok, false, "a slot frees after a failure too");
  const quick = { ...deps, complete: async () => ({ ok: true, text: "a", engine: "claude-p" }) };
  resetAskLimits();
  for (let i = 0; i < ASK_MAX_PER_MINUTE; i++) assert.equal((await askModelFor("fast", quick, q)).ok, true);
  const cap = await askModelFor("fast", quick, q);
  assert.equal(cap.ok, false); assert.match(cap.why, /in a minute/);
  assert.equal((await askModelFor("other", quick, q)).ok, true, "another plugin has its own budget");
  resetAskLimits();
});

test("api.askModel through a real registry: the seam answers and the meter row names the plugin", async () => {
  const root = tmp("wp-ask-root-"), cfg = tmp("wp-ask-cfg-");
  const dir = join(cfg, "plugins", "asker");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, PLUGIN_MANIFEST), JSON.stringify({ id: "asker", name: "asker", version: "1", apiVersion: PLUGIN_API_VERSION }));
  writeFileSync(join(dir, "host.mjs"), `export function activate(api) { globalThis.__askApi = api; }`);
  const meters = [], asked = [];
  const reg = new PluginRegistry({
    root, configDir: cfg, sessions: { list: () => [], get: () => null, setPluginBadge: () => {} },
    decision: () => {}, meter: (m) => meters.push(m), notify: () => {}, usage: () => ({ ok: false }), changed: () => {},
    complete: async (r) => { asked.push(r); return { ok: true, text: "{\"a\":1}", engine: "claude-p", usage: { inTok: 4, outTok: 1, cacheRead: 0, cacheWrite: 0 } }; },
  });
  after(() => reg.shutdownAll());
  await reg.loadAll();
  const out = await globalThis.__askApi.askModel({ system: "sys", prompt: "hello", maxChars: 50 });
  assert.equal(out.ok, true); assert.equal(out.text, "{\"a\":1}");
  assert.equal(asked.length, 1); assert.equal(asked[0].maxChars, 50); assert.equal(asked[0].system, "sys");
  assert.ok(!asked[0].cwd.startsWith(root), "the cwd is a neutral folder, not the code root");
  assert.equal(meters[0]?.kind, "plugin:asker");
});

test("stdout that is no envelope, or an envelope without a string result, is a sentence, never raw text", async () => {
  const raw = stubClaude("claude-raw", "Oops: something printed", 1);
  const a = await withBin(raw, () => runCompletionTask(req()));
  assert.equal(a.ok, false);
  const raw0 = stubClaude("claude-raw0", "plain words, exit 0");
  const b = await withBin(raw0, () => runCompletionTask(req()));
  assert.equal(b.ok, false); assert.match(b.why, /no usable answer/);
  const noResult = stubClaude("claude-noresult", JSON.stringify({ type: "result", usage: {} }));
  const c = await withBin(noResult, () => runCompletionTask(req()));
  assert.equal(c.ok, false); assert.match(c.why, /no usable answer/);
});

// ── the assistant a session runs on (2.25) ─────────────────────────────────

test("a question that names a session goes to that session's own model, and to nobody where it cannot be asked", async () => {
  resetAskLimits();
  const keep = { ...process.env };
  try {
    Object.assign(process.env, { WATERPLANE_OLLAMA_URL: "http://127.0.0.1:11434", WATERPLANE_CLAUDE_ENDPOINT_URL: "https://llm.example.com/x", WATERPLANE_CLAUDE_ENDPOINT_KEY_FILE: "/k/key" });
    delete process.env.WATERPLANE_SIDECAR_SUMMARY;
    const rows = { c: { model: "opus" }, l: { backend: "claude-local", model: "gemma4:e4b" }, e: { backend: "claude-endpoint", model: "qwen3" }, bare: { backend: "claude-local" }, sh: { backend: "shell" }, gone: { backend: "was-a-plugin", model: "m" } };
    const asked = [], metered = [];
    const deps = { meter: (m) => metered.push(m), halted: () => null, cwd: () => BIN_DIR, session: (id) => rows[id] ?? null, complete: async (r) => { asked.push(r); return { ok: true, text: "Short.", engine: "claude-p", usage: { inTok: 1, outTok: 1, cacheRead: 0, cacheWrite: 0 } }; } };
    const ask = (sessionId, extra = {}) => askModelFor("p", deps, { system: "s", prompt: "p", sessionId, ...extra });
    assert.equal((await ask("c")).ok, true);
    assert.deepEqual([asked[0].model, asked[0].local, asked[0].via], ["haiku", undefined, undefined], "a Claude session: the summary model, never the session's own large one");
    await ask("l");
    assert.deepEqual([asked[1].model, asked[1].local, asked[1].via], ["gemma4:e4b", { baseURL: "http://127.0.0.1:11434/v1", model: "gemma4:e4b" }, undefined]);
    await ask("e");
    assert.deepEqual([asked[2].model, asked[2].local, asked[2].via.env.ANTHROPIC_BASE_URL, asked[2].via.origin], ["qwen3", undefined, "https://llm.example.com/x", "https://llm.example.com"]);
    assert.match(asked[2].via.settings, /apiKeyHelper.*cat '\/k\/key'/);
    assert.deepEqual(metered.map((m) => [m.service, m.model]), [["claude", "haiku"], ["http://127.0.0.1:11434", "gemma4:e4b"], ["https://llm.example.com", "qwen3"]]);
    for (const [id, words] of [["sh", /cannot be asked a question outside its session/], ["gone", /not on this desktop any more/], ["nope", /session is not on this desktop/], ["bare", /which local model/]]) {
      const r = await ask(id); assert.equal(r.ok, false, id); assert.match(r.why, words);
      assert.deepEqual(sessionModelInfo(rows[id] ?? null), { by: "none", why: r.why }, "said beforehand in the same words");
    }
    assert.match((await ask("c", { local: { baseURL: "http://127.0.0.1:1/v1", model: "m" } })).why, /not both/);
    assert.equal(asked.length, 3, "a refusal asks nobody, Claude least of all");
    assert.deepEqual([sessionModelInfo(rows.c), sessionModelInfo(rows.l), sessionModelInfo(rows.e)], [{ by: "claude", model: "haiku" }, { by: "server", model: "gemma4:e4b", origin: "http://127.0.0.1:11434" }, { by: "server", model: "qwen3", origin: "https://llm.example.com", passesOn: true }]);
    process.env.WATERPLANE_OLLAMA_URL = "http://10.0.0.5:11434";
    resetAskLimits(); await ask("l");
    assert.deepEqual([asked[3].local, asked[3].via.env.ANTHROPIC_BASE_URL], [undefined, "http://10.0.0.5:11434"], "an Ollama on another machine is reached as its sessions reach it");
  } finally { for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep); }
});

test("a call through another server carries that server's environment and none of the person's own settings", async () => {
  const bin = join(BIN_DIR, "claude-env");
  writeFileSync(bin, `#!/bin/sh\ncat >/dev/null\nprintf '{"type":"result","result":"%s %s %s"}' "$ANTHROPIC_BASE_URL" "\${ANTHROPIC_API_KEY:-empty}$ANTHROPIC_CUSTOM_HEADERS$CLAUDE_CODE_USE_BEDROCK" "$(echo "$@" | grep -o 'setting-sources [a-z]*')"\n`);
  chmodSync(bin, 0o755);
  const via = { env: { ANTHROPIC_BASE_URL: "https://llm.example.com", ANTHROPIC_API_KEY: "" }, settings: '{"apiKeyHelper":"x"}', origin: "https://llm.example.com" };
  const names = ["ANTHROPIC_API_KEY", "WATERPLANE_SIDECAR_SUMMARY", "ANTHROPIC_CUSTOM_HEADERS", "CLAUDE_CODE_USE_BEDROCK"], prev = names.map((k) => process.env[k]);
  process.env.ANTHROPIC_API_KEY = "the-daemons-own"; process.env.ANTHROPIC_CUSTOM_HEADERS = "x-corp: secret"; process.env.CLAUDE_CODE_USE_BEDROCK = "1"; process.env.WATERPLANE_SIDECAR_SUMMARY = "nonsense";
  try {
    assert.equal((await withBin(bin, () => runCompletionTask(req({ via })))).text, "https://llm.example.com empty setting-sources project");
    assert.equal((await withBin(bin, () => runCompletionTask(req()))).ok, false, "without it the summary route is asked, which refuses here");
  } finally { names.forEach((k, i) => { if (prev[i] === undefined) delete process.env[k]; else process.env[k] = prev[i]; }); }
});

test("who writes is told as Claude's login only when it is that, and as this desktop only when the server is Ollama", async () => {
  const { claudeCallGoes } = await import("../dist/billing.js");
  const dir = tmp("wp-goes-"), of = (env, settings) => { writeFileSync(join(dir, "settings.json"), JSON.stringify(settings ?? {})); return claudeCallGoes(env, dir); };
  assert.equal(of({}), undefined); assert.equal(of({ ANTHROPIC_BASE_URL: "https://api.anthropic.com" }), undefined);
  assert.equal(of({ ANTHROPIC_API_KEY: "k" }), "key"); assert.equal(of({}, { apiKeyHelper: "x" }), "key"); assert.equal(of({}, { env: { ANTHROPIC_AUTH_TOKEN: "t" } }), "key");
  for (const env of [{ CLAUDE_CODE_USE_BEDROCK: "1" }, { ANTHROPIC_BASE_URL: "https://gw.example.com", ANTHROPIC_API_KEY: "k" }, { ANTHROPIC_BASE_URL: "nonsense" }]) {
    assert.equal(of(env), "elsewhere"); assert.equal(of({}, { env }), "elsewhere", "set in the user's settings, as the CLI reads it");
  }
  const at = (baseURL) => modelInfo({ engine: "openai-compat", baseURL, model: "m" });
  assert.equal(at("http://127.0.0.1:4000/v1").passesOn, true, "may be a gateway");
  for (const url of ["http://127.0.0.1:11434/v1", "http://localhost:11434/v1"]) assert.equal(at(url).passesOn, undefined);
  assert.equal(at("http://10.0.0.5:4000/v1").passesOn, undefined, "its address says already that it is elsewhere");
});
