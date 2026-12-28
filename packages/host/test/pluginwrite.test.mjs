/**
 * `api.write` (plugin API 2.26): the long variant of the completion seam against a stub `claude`, and the plugin's own bounds
 * against a fake completion. It asks Claude or nobody.
 */
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { runCompletionTask, writeRefusal } = await import("../dist/sidecar.js");
const { createTextStream } = await import("../dist/sidecar/sidecarstream.js");
const { LIVE_PER_HOUR, WRITES_PER_HOUR, resetWriteLimits, writeFor, writerInfoOf } = await import("../dist/plugins/pluginwrite.js");
const { PLUGIN_WRITE_MAX_INPUT, PLUGIN_WRITE_MAX_OUTPUT } = await import("@waterplane/shared");

const DIR = mkdtempSync(join(tmpdir(), "wp-write-")); after(() => rmSync(DIR, { recursive: true, force: true }));
const KNOBS = ["WATERPLANE_CLAUDE_BIN", "WATERPLANE_SIDECAR_SUMMARY", "WATERPLANE_WRITER_MODEL"];
const before = Object.fromEntries(KNOBS.map((k) => [k, process.env[k]]));
const reset = () => { for (const k of KNOBS) if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; };
after(reset);
beforeEach(() => { reset(); delete process.env.WATERPLANE_SIDECAR_SUMMARY; delete process.env.WATERPLANE_WRITER_MODEL; resetWriteLimits(); });

/** A stub `claude`: argv and stdin land in files beside it, then `body` runs. */
function stub(name, body) {
  const p = join(DIR, name);
  writeFileSync(p, `#!/bin/sh\nprintf '%s\\n' "$@" > "${p}.argv"\ncat > "${p}.stdin"\n${body}\n`);
  chmodSync(p, 0o755);
  process.env.WATERPLANE_CLAUDE_BIN = p;
  return p;
}
const envelope = (result) => `cat <<'EOF'\n${JSON.stringify({ type: "result", result, total_cost_usd: 0.49, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } })}\nEOF`;
const long = (o = {}) => runCompletionTask({ cwd: DIR, system: "be clear", prompt: "THE MATERIAL", model: "opus", long: {}, ...o });
const none = { complete: async () => { throw new Error("nothing may be asked"); }, meter: () => {}, cwd: () => DIR };
const ask = (o = {}) => ({ system: "s", prompt: "p", writer: "best", ...o });

test("a long text: the short call's flags, the material on stdin only, the price and the whole answer back", async () => {
  const words = "ä line\n".repeat(9000);
  const bin = stub("ok", envelope(words));
  const out = await long({ prompt: "THE MATERIAL".repeat(30_000) });
  assert.equal(out.ok, true);
  assert.equal(out.text, words.trim(), "past the short call's 16,000 characters");
  assert.deepEqual([out.usd, out.usage.outTok], [0.49, 5]);
  const argv = readFileSync(`${bin}.argv`, "utf8");
  for (const f of ["-p", "json", "opus", "--setting-sources", "user", "--tools", "--thinking", "disabled", "--no-session-persistence"]) assert.ok(argv.split("\n").includes(f), f);
  assert.ok(!argv.includes("THE MATERIAL"), "never an argument");
  assert.equal(readFileSync(`${bin}.stdin`, "utf8").length, 360_000);
  stub("huge", envelope("x".repeat(PLUGIN_WRITE_MAX_OUTPUT + 500)));
  assert.equal((await long()).text.length, PLUGIN_WRITE_MAX_OUTPUT);
});

test("the signal ends the process and what it started", async () => {
  const mark = join(DIR, "late");
  stub("slow", `(sleep 1; touch "${mark}") & sleep 30`);
  const stop = new AbortController(), t0 = Date.now();
  setTimeout(() => stop.abort(), 150);
  assert.deepEqual(await long({ long: { signal: stop.signal } }), { ok: false, why: "The writing was stopped." });
  assert.ok(Date.now() - t0 < 5000, "answered at once");
  await new Promise((r) => setTimeout(r, 1300));
  assert.equal(existsSync(mark), false, "nothing of it is left running");
  const bin = stub("never", envelope("x"));
  assert.equal((await long({ long: { signal: stop.signal } })).ok, false);
  assert.equal(existsSync(`${bin}.argv`), false, "stopped before it began: not started");
});

test("a failed or empty run is a sentence", async () => {
  stub("err", `echo '{"is_error":true,"result":"no"}'`);
  assert.match((await long()).why, /reported an error/);
  stub("dead", "exit 3");
  assert.match((await long()).why, /failed to start or ended early/);
});

test("a written text that speaks of limits is the text; a run the account turned down is still said so", async () => {
  const words = "What happens once you've hit your limit? A session that hit a usage limit waits until the limit resets at five.";
  stub("talks", envelope(words));
  const out = await long();
  assert.deepEqual([out.ok, out.text, out.usd], [true, words, 0.49]);
  const banner = JSON.stringify({ type: "result", is_error: true, result: "You've hit your session limit · resets 5:10pm (Europe/Berlin)" });
  for (const [name, end] of [["refused", "exit 1"], ["flagged", "exit 0"]]) {
    stub(name, `cat <<'EOF'\n${banner}\nEOF\n${end}`);
    assert.match((await long()).why, /turned the call down/, name);
  }
});

test("where short texts go to a local server, or the route is refused, nothing is written and nothing is sent", async () => {
  const bin = stub("unasked", envelope("x"));
  for (const [route, says] of [
    ["openai-compat:http://127.0.0.1:9/v1|qwen", /the server at http:\/\/127\.0\.0\.1:9 .*only ever written by Claude\. Nothing was sent/],
    ["some-engine", /not an engine this host knows/],
  ]) {
    process.env.WATERPLANE_SIDECAR_SUMMARY = route;
    const why = writeRefusal();
    assert.match(why, says);
    assert.deepEqual(await long(), { ok: false, why });
    assert.deepEqual(await writeFor("p", none, ask()), { ok: false, why });
    assert.deepEqual(writerInfoOf("best"), { why });
  }
  assert.equal(existsSync(`${bin}.argv`), false);
});

test("who writes: the knob, opus, sonnet, and a sentence saying where the words go", () => {
  assert.equal(writerInfoOf("best").model, "opus");
  assert.equal(writerInfoOf("cheaper").model, "sonnet");
  assert.match(writerInfoOf("best").goes, /^The words go to .*\.$/);
  process.env.WATERPLANE_WRITER_MODEL = "claude-x";
  assert.deepEqual([writerInfoOf("best").model, writerInfoOf("cheaper").model], ["claude-x", "sonnet"]);
});

test("one at a time per plugin, a handful an hour, and nothing spent on a bad or halted ask", async () => {
  let finish; const gate = new Promise((r) => { finish = r; });
  const slow = { ...none, complete: async () => { await gate; return { ok: true, text: "t", engine: "claude-p" }; } };
  const first = writeFor("p", slow, ask());
  assert.match((await writeFor("p", none, ask())).why, /being written already/);
  finish();
  assert.deepEqual({ ...(await first), ms: 0 }, { ok: true, text: "t", ms: 0, model: "opus", usd: null }, "no price reported is null, not 0");
  const quick = { ...none, complete: async () => ({ ok: false, why: "no luck" }) };
  for (let i = 1; i < WRITES_PER_HOUR; i++) assert.equal((await writeFor("p", quick, ask())).why, "no luck");
  assert.match((await writeFor("p", none, ask())).why, /started in the last hour.*Try again in 60 minutes/);
  assert.equal((await writeFor("other", quick, ask())).why, "no luck", "another plugin has its own");
  resetWriteLimits();
  assert.match((await writeFor("p", none, ask({ prompt: " " }))).why, /empty/);
  assert.match((await writeFor("p", none, ask({ writer: "someone" }))).why, /best or cheaper/);
  assert.match((await writeFor("p", none, ask({ prompt: "x".repeat(PLUGIN_WRITE_MAX_INPUT + 1) }))).why, /longer than 600000/);
  assert.equal((await writeFor("p", { ...none, halted: () => "All stopped." }, ask())).why, "All stopped.");
  assert.match((await writeFor("p", none, ask())).why, /failed on the desktop/, "a throw is a sentence too");
});

const word = (text) => JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } });
const begun = JSON.stringify({ type: "stream_event", event: { type: "message_start" } });
const done = (result, o = {}) => JSON.stringify({ type: "result", result, total_cost_usd: 0.2, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, ...o });

test("a text somebody waits for is handed over as it is written, and ends as the same answer", async () => {
  const bin = stub("live", ['{"type":"system","subtype":"init"}', begun, word("B: Why "), word("so?\\nA: Beca"), word("use."), done("B: Why so?\nA: Because.")].map((l) => `printf '%s\\n' '${l.replace(/\\n/g, "\\n")}'\nsleep 0.05`).join("\n"));
  const heard = [];
  const out = await long({ long: { onText: (t) => heard.push(t) } });
  assert.deepEqual([out.ok, out.text, out.usd, out.usage.outTok], [true, "B: Why so?\nA: Because.", 0.2, 5]);
  assert.equal(heard.at(-1).replaceAll("\\n", "\n"), out.text); assert.ok(heard.length > 1, "more than once"); assert.ok(heard.every((t, i) => !i || t.startsWith(heard[i - 1])));
  const argv = readFileSync(`${bin}.argv`, "utf8").split("\n");
  for (const f of ["stream-json", "--include-partial-messages", "--verbose", "--no-session-persistence", "disabled"]) assert.ok(argv.includes(f), f);
  stub("liveno", `echo '${done("x", { is_error: true })}'`);
  assert.match((await long({ long: { onText: () => {} } })).why, /reported an error/);
});

test("the stream is read whatever the pipe cuts it into; a call begun again starts from nothing; what is no JSON is kept apart", () => {
  const all = [begun, word("lost"), begun, word("one "), "not json", word("two"), done("one two")].join("\n") + "\n";
  for (const size of [1, 7, 10_000]) {
    let last = ""; const s = createTextStream((t) => { last = t; });
    for (let i = 0; i < all.length; i += size) s.push(all.slice(i, i + size));
    assert.equal(last, "one two"); assert.equal(JSON.parse(s.end()).result, "one two");
  }
  const s = createTextStream(() => assert.fail("no words")); s.push('{"type":"rate_limit_event"}\nerror: unknown option\n');
  assert.equal(s.end(), "error: unknown option");
});

test("answers have a count of their own, and none waits for a long text", async () => {
  let finish; const gate = new Promise((r) => { finish = r; });
  const slow = { ...none, complete: async () => { await gate; return { ok: true, text: "t", engine: "claude-p" }; } }, quick = { ...none, complete: async () => ({ ok: false, why: "no luck" }) };
  const onText = () => {}, first = writeFor("p", slow, ask());
  assert.equal((await writeFor("p", quick, ask({ onText }))).why, "no luck");
  finish(); await first;
  for (let i = 1; i < LIVE_PER_HOUR; i++) await writeFor("p", quick, ask({ onText }));
  assert.match((await writeFor("p", none, ask({ onText }))).why, /^40 answers were started in the last hour/);
  assert.equal((await writeFor("p", quick, ask())).why, "no luck", "the long ones are not used up by them");
});
