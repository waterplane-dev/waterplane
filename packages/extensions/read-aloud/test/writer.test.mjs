// The models of a server on this desktop: Ollama's own list with sizes, any other server's by OpenAI's route, and
// every way a list can fail as one sentence. Two fake servers; no model is asked anything.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { load } from "./lib.mjs";

const { checkLocal, listModels } = await load("host/writer"), { askRunsAt } = await load("host/whereabouts");

async function server(t, routes) {
  const hits = [];
  const s = createServer((req, res) => {
    hits.push(req.url);
    const r = routes[req.url];
    if (r === undefined) { res.writeHead(404); res.end("no"); return; }
    if (r.code) { res.writeHead(r.code); res.end(); return; }
    if (r.to) { res.writeHead(302, { location: r.to }); res.end(); return; }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(typeof r === "string" ? r : JSON.stringify(r));
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  t.after(() => { s.closeAllConnections(); s.close(); });
  return { base: `http://127.0.0.1:${s.address().port}`, hits };
}

test("Ollama: names and sizes, sorted, without the models that cannot write", async (t) => {
  const s = await server(t, { "/api/tags": { models: [{ name: "mistral:7b", size: 4e9 }, { name: "gemma4:e4b", size: 9.6e9 }, { name: "nomic-embed-text:latest", size: 1 }, { name: "gemma4:e4b", size: 1 }, { name: "" }, { name: 5 }, null, { name: "odd", size: "big" }] } });
  assert.deepEqual(await listModels(`${s.base}/v1`), [{ id: "gemma4:e4b", bytes: 9.6e9 }, { id: "mistral:7b", bytes: 4e9 }, { id: "odd", bytes: null }]);
  assert.deepEqual(s.hits, ["/api/tags"]);
});

// Both documents as Ollama 0.40 gives them for a model made with `FROM gpt-oss:20b-cloud`.
test("Ollama says which models it passes on, whatever they are called; one that is not Ollama does not say", async (t) => {
  const remote = { remote_model: "gpt-oss:20b", remote_host: "https://ollama.com:443" };
  const s = await server(t, { "/api/tags": { models: [{ name: "from-it:latest", size: 161, ...remote }, { name: "here", size: 4e9 }] }, "/api/show": { details: {}, model_info: {}, ...remote } });
  assert.deepEqual(await listModels(`${s.base}/v1`), [{ id: "from-it:latest", bytes: null, runsAt: "https://ollama.com" }, { id: "here", bytes: 4e9 }]);
  assert.equal(await askRunsAt(s.base, "from-it"), "https://ollama.com");
  const at = async (doc) => askRunsAt((await server(t, { "/api/show": doc })).base, "m");
  assert.deepEqual([await at({ remote_host: "gpu.example.com:8443" }), await at({ remote_model: "x" }), await at({ remote_host: "::" }), await at({ remote_host: "" }), await at({ model_info: {} })],
    ["https://gpu.example.com:8443", "another machine", "another machine", undefined, undefined]);
  assert.equal(await askRunsAt((await server(t, {})).base, "m"), undefined);
  await assert.rejects(askRunsAt("http://127.0.0.1:9", "m"), /No model server answers/);
  await assert.rejects(at({ code: 503 }), /could not be asked \(it answered 503\)/, "not knowing is no yes");
});

test("any other server: OpenAI's list, where no size is said", async (t) => {
  const s = await server(t, { "/v1/models": { data: [{ id: "qwen" }, { id: "bge-reranker" }] } });
  assert.deepEqual(await listModels(`${s.base}/v1/`), [{ id: "qwen", bytes: null }]);
});

test("no list is a sentence: nobody there, no such route, no JSON, a redirect that is not followed, a flood", async (t) => {
  await assert.rejects(listModels("http://127.0.0.1:9/v1"), /No model server answers at http:\/\/127\.0\.0\.1:9\. Start it/);
  const other = await server(t, { "/v1/models": { data: [{ id: "stolen" }] } });
  for (const routes of [{}, { "/v1/models": "<html>" }, { "/v1/models": { to: `${other.base}/v1/models` } }, { "/v1/models": { data: "x".repeat(2e6) } }]) {
    await assert.rejects(listModels(`${(await server(t, routes)).base}/v1`), /did not say which models it has/);
  }
  assert.deepEqual(other.hits, []);
});

test("an address elsewhere, waterplane's own port, or one with a query is refused", () => {
  for (const url of ["http://192.168.1.4:11434/v1", "https://127.0.0.1/v1", "http://localhost.evil.com/v1", "", null]) assert.throws(() => checkLocal({ url, model: "m" }), /words never leave this desktop/, String(url));
  assert.throws(() => checkLocal({ url: "http://127.0.0.1:8770/v1", model: "m" }, 8770), /waterplane itself, not a model server/);
  assert.throws(() => checkLocal({ url: "http://127.0.0.1:1/v1#x", model: "m" }), /end with its path/);
});
