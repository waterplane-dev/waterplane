/**
 * A question for a model on this desktop (`sidecar/sidecarlocal.ts`, plugin API 2.24's `askModel({ local })`):
 * the words go to a loopback server or nowhere, every failure is a sentence, and a half answer is a failure.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";

const { askLocalModel, windowFor, LOCAL_MAX_WINDOW } = await import("../dist/sidecar/sidecarlocal.js");
const { askModelFor, modelInfo, resetAskLimits } = await import("../dist/plugins/pluginask.js");

/** A model server: Ollama's own routes when `ollama`, else only OpenAI's. `seen` is every request with its body. */
async function server({ ollama = true, loaded = [], answer = {}, status = 200, location = null } = {}) {
  const seen = [];
  const s = createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => { raw += d; });
    req.on("end", () => {
      seen.push({ url: req.url, body: raw ? JSON.parse(raw) : null });
      const send = (code, v, headers = {}) => { res.writeHead(code, { "content-type": "application/json", ...headers }); res.end(JSON.stringify(v)); };
      if (req.url === "/api/version") return ollama ? send(200, { version: "0.40.0" }) : send(404, {});
      if (req.url === "/api/ps") return send(200, { models: loaded });
      if (location) return send(307, {}, { location });
      if (req.url === "/api/chat") return send(status, { message: { role: "assistant", content: "Short.", thinking: "hm" }, done_reason: "stop", ...answer });
      if (req.url === "/v1/chat/completions") return send(status, { choices: [{ message: { content: "Short." }, finish_reason: "stop", ...answer }] });
      send(404, {});
    });
  });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  after(() => { s.closeAllConnections(); s.close(); });
  return { baseURL: `http://127.0.0.1:${s.address().port}/v1`, seen, stop: () => new Promise((r) => { s.closeAllConnections(); s.close(r); }) };
}
const ask = { system: "s", prompt: "p", maxChars: 1000 };

test("Ollama is asked its own way: a window that fits the question, no thinking, no silent cut", async () => {
  const s = await server();
  assert.deepEqual(await askLocalModel({ baseURL: `${s.baseURL}/`, model: " m:1 " }, ask), { ok: true, text: "Short.", engine: "openai-compat" });
  const { body } = s.seen.find((r) => r.url === "/api/chat");
  assert.equal(body.model, "m:1");
  assert.deepEqual([body.think, body.truncate, body.stream, body.options.num_ctx, body.options.num_predict], [false, false, false, 4096, 400]);
  assert.deepEqual(body.messages.map((m) => m.role), ["system", "user"]);
});

test("a loaded model keeps a window that is large enough, and only its own row counts", async () => {
  const s = await server({ loaded: [{ name: "other:latest", context_length: 99_000 }, { name: "m:latest", context_length: 16_384 }] });
  await askLocalModel({ baseURL: s.baseURL, model: "m" }, ask);
  assert.equal(s.seen.find((r) => r.url === "/api/chat").body.options.num_ctx, 16_384);
});

test("any other server is asked OpenAI's way", async () => {
  const s = await server({ ollama: false });
  assert.equal((await askLocalModel({ baseURL: s.baseURL, model: "m" }, ask)).text, "Short.");
  assert.equal(s.seen.at(-1).url, "/v1/chat/completions");
  assert.equal(s.seen.at(-1).body.max_tokens, 400);
});

test("an answer that was cut off, an empty one and an error are sentences, never half a text", async () => {
  for (const [o, why] of [
    [{ answer: { done_reason: "length" } }, /did not finish/],
    [{ ollama: false, answer: { finish_reason: "length" } }, /did not finish/],
    [{ answer: { message: { content: "", thinking: "only thoughts" } } }, /gave no answer/],
    [{ status: 404 }, /has no model called m/],
    [{ status: 500 }, /refused the question \(500\)/],
  ]) {
    const r = await askLocalModel({ baseURL: (await server(o)).baseURL, model: "m" }, ask);
    assert.equal(r.ok, false);
    assert.match(r.why, why);
  }
  const gone = await server();
  await gone.stop();
  assert.match((await askLocalModel({ baseURL: gone.baseURL, model: "m" }, ask)).why, /No model server answers at http:\/\/127\.0\.0\.1:\d+/);
});

test("the words never leave the desktop: another address is refused, a redirect is not followed", async () => {
  for (const baseURL of ["http://192.168.1.5:11434/v1", "https://api.example.com/v1", "http://127.0.0.1.example.com/v1", "ftp://127.0.0.1/v1", "127.0.0.1:11434", ""]) {
    const r = await askLocalModel({ baseURL, model: "m" }, ask);
    assert.equal(r.ok, false, baseURL);
    assert.match(r.why, /Nothing was sent/);
  }
  const target = await server({ ollama: false });
  const r = await askLocalModel({ baseURL: (await server({ location: `${target.baseURL}/chat/completions` })).baseURL, model: "m" }, ask);
  assert.equal(r.ok, false);
  assert.equal(target.seen.length, 0);
});

test("a server that does not say who it is gets no question", async () => {
  const seen = [], held = createServer((req) => { seen.push(req.url); req.socket.destroy(); });
  await new Promise((r) => held.listen(0, "127.0.0.1", r));
  after(() => held.close());
  const r = await askLocalModel({ baseURL: `http://127.0.0.1:${held.address().port}/v1`, model: "m" }, ask);
  assert.match(r.why, /could not be asked/);
  assert.deepEqual(seen, ["/api/version"]);
});

test("a proxy named in the environment is not used, and localhost is this desktop", () => {
  const code = `
    import { createServer } from "node:http";
    const { askLocalModel } = await import(${JSON.stringify(new URL("../dist/sidecar/sidecarlocal.js", import.meta.url).href)});
    const s = createServer((q, r) => { q.resume(); q.on("end", () => r.end(JSON.stringify(q.url === "/api/version" ? { version: "1" } : q.url === "/api/ps" ? { models: [] } : { message: { content: "Here." }, done_reason: "stop" }))); });
    await new Promise((r) => s.listen(0, "127.0.0.1", r));
    console.log(JSON.stringify(await askLocalModel({ baseURL: "http://localhost:" + s.address().port + "/v1", model: "m" }, { system: "s", prompt: "p", maxChars: 100 })));
    s.closeAllConnections(); s.close();`;
  const env = { ...process.env, NODE_USE_ENV_PROXY: "1", HTTP_PROXY: "http://127.0.0.1:9", http_proxy: "http://127.0.0.1:9", NO_PROXY: "", no_proxy: "" };
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { env, encoding: "utf8", timeout: 20_000 });
  assert.match(r.stdout, /"text":"Here\."/, r.stderr);
});

test("a question too long for the largest window is refused before anybody is asked", async () => {
  assert.equal(windowFor(1000, 1000), 4096);
  assert.equal(windowFor(20_000, 1000), 12_288);
  assert.equal(windowFor(LOCAL_MAX_WINDOW * 2.5, 1000), null);
  const s = await server();
  const r = await askLocalModel({ baseURL: s.baseURL, model: "m" }, { ...ask, prompt: "x".repeat(90_000) });
  assert.match(r.why, /too long/);
  assert.equal(s.seen.length, 0);
});

test("askModel hands `local` on, and a malformed one is refused instead of going to the summary model", async () => {
  resetAskLimits();
  const metered = [], deps = { meter: (m) => metered.push(m) };
  const s = await server();
  assert.equal((await askModelFor("p", deps, { system: "s", prompt: "p", local: { baseURL: s.baseURL, model: "m" } })).text, "Short.");
  for (const local of [null, {}, { model: "m" }, "http://127.0.0.1:1/v1"]) {
    const r = await askModelFor("p", deps, { system: "s", prompt: "p", local });
    assert.equal(r.ok, false);
    assert.match(r.why, /Nothing was sent/);
  }
  assert.deepEqual(metered, [], "nothing of it is a Claude call");
});

test("modelInfo says who answers otherwise: Claude, this desktop's own server, or nobody and why", () => {
  assert.deepEqual(modelInfo({ engine: "claude-p" }), { by: "claude", model: "haiku" });
  assert.deepEqual(modelInfo({ engine: "openai-compat", baseURL: "http://localhost:11434/v1", model: "g:1" }), { by: "server", model: "g:1", origin: "http://localhost:11434" });
  assert.deepEqual(modelInfo({ engine: "refused", reason: "No." }), { by: "none", why: "No." });
});
