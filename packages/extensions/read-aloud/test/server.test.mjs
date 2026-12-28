// Read aloud's second engine: a speech server on this desktop. Only this desktop: the address is refused unless it
// names it literally, a redirect is not followed, and no sentence repeats the text or what the server said.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fileServer, load, pcm16, tone, wait, wav } from "./lib.mjs";

const { checkServer, speakServer } = await load("host/server");
const { DEFAULT_SERVER } = await load("shared/wire");
const ok = (url) => ({ url, model: "kokoro", voice: "af_heart" });
const SECRET = "the passphrase is swordfish";

test("only this desktop, by name: every other address is refused", () => {
  for (const url of [DEFAULT_SERVER.url, "http://localhost:8101/v1/audio/speech", "http://[::1]:8101/x", "http://127.0.0.1"]) assert.deepEqual(checkServer(ok(url)), ok(url));
  for (const url of ["https://127.0.0.1:8101/", "http://192.168.1.5:8101/", "http://0.0.0.0:8101/", "http://127.0.0.2/", "http://localhost.evil.com/", "http://127.0.0.1.evil.com/", "http://127.0.0.1@evil.com/",
    "http://user:pw@127.0.0.1/", "http://2130706433/", "http://0x7f.1/", "http://127.0.0.1\\@evil.com/", "http://[::ffff:7f00:1]/", "http://127.0.0.1:99999/", "file:///etc/passwd", " http://127.0.0.1/", "http://127.0.0.1/a b", "", 7, undefined, `http://127.0.0.1/${"x".repeat(300)}`]) {
    assert.throws(() => checkServer(ok(url)), /words never leave this desktop/, String(url));
  }
});

test("waterplane's own port and unnamed models or voices are refused", () => {
  assert.throws(() => checkServer(ok("http://127.0.0.1:8770/api/x"), 8770), /waterplane itself/);
  assert.throws(() => checkServer(ok("http://localhost/x"), 80), /waterplane itself/);
  for (const bad of ["", "  ", 5, undefined, "x".repeat(101), "a\nb"]) {
    assert.throws(() => checkServer({ ...ok(DEFAULT_SERVER.url), model: bad }), /name of a model/);
    assert.throws(() => checkServer({ ...ok(DEFAULT_SERVER.url), voice: bad }), /name of a voice/);
  }
  for (const url of ["http://127.0.0.1:0/x", "http://localhost:00000/x", "http://[::1]:0"]) assert.throws(() => checkServer(ok(url)), /port 0/, url);
  for (const v of [null, "x", 5, []]) assert.throws(() => checkServer(v), /words never leave/);
});

test("the request is OpenAI's shape and the answer a sound, by address and by the name localhost", async (t) => {
  const got = [];
  const srv = await fileServer(t, { "v1/audio/speech": (req, res) => { let b = ""; req.on("data", (d) => { b += d; }); req.on("end", () => { got.push({ method: req.method, type: req.headers["content-type"], body: JSON.parse(b) }); res.end(wav({ data: pcm16(tone(100)) })); }); } });
  for (const host of ["127.0.0.1", "localhost"]) {
    const s = await speakServer(ok(`http://${host}:${srv.port}/v1/audio/speech`), "Hello there.");
    assert.equal(s.samples.length, 2400);
  }
  assert.deepEqual(got[0], { method: "POST", type: "application/json", body: { model: "kokoro", input: "Hello there.", voice: "af_heart", response_format: "wav" } });
  assert.equal(got.length, 2);
});

test("every way it can go wrong is one sentence that names the address and never the text", async (t) => {
  const srv = await fileServer(t, {
    "moved": (_q, res) => { res.writeHead(307, { location: "/good" }); res.end(); },
    "good": wav({ data: pcm16(tone(50)) }),
    "bad": (_q, res) => { res.writeHead(500); res.end(`could not say ${SECRET}`); },
    "page": (_q, res) => res.end(`<html>${SECRET}</html>`),
    "empty": wav({ data: Buffer.alloc(0) }),
    "flood": (_q, res) => { const i = setInterval(() => res.write(Buffer.alloc(50_000)), 1); res.on("close", () => clearInterval(i)); },
    "slow": () => {},
    "cut": (_q, res) => { res.writeHead(200, { "content-length": 9999 }); res.write("RIFF"); setTimeout(() => res.destroy(), 20); },
  });
  const at = `The speech server at ${srv.base}`;
  for (const [path, words, o] of [["moved", "redirect, which is not followed"], ["none", "no speech route at that address (404)"], ["bad", "refused (500)"], ["page", "did not answer with a WAV sound"], ["empty", "answered with an empty sound"],
    ["flood", "far more sound", { maxBytes: 100_000 }], ["slow", "did not finish within", { timeoutMs: 150 }], ["cut", "broke off in the middle"]]) {
    await assert.rejects(speakServer(ok(`${srv.base}/${path}`), SECRET, o), (e) => {
      assert.ok(e.message.startsWith(at), e.message); assert.ok(e.message.includes(words), `${path}: ${e.message}`); assert.doesNotMatch(e.message, /swordfish/); return true;
    });
  }
  assert.ok(!srv.hits.includes("/good"), "the redirect was not followed");
});

test("nobody listening: the sentence names the address; a stop ends the wait", async () => {
  const srv = createServer(); await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const { port } = srv.address(); await new Promise((r) => srv.close(r));
  for (const host of ["127.0.0.1", "localhost"]) await assert.rejects(speakServer(ok(`http://${host}:${port}/x`), "Hi."), { message: `No speech server answers at http://${host}:${port}. Start it on this desktop, or choose Pocket.` });
});

test("a stopped ask ends its request", async (t) => {
  let closed = false;
  const srv = await fileServer(t, { "slow": (_q, res) => { res.on("close", () => { closed = true; }); } });
  const ac = new AbortController(); setTimeout(() => ac.abort(), 50);
  await assert.rejects(speakServer(ok(`${srv.base}/slow`), "Hi.", { signal: ac.signal }), /was stopped/);
  for (let i = 0; i < 200 && !closed; i++) await wait(10);
  assert.equal(closed, true);
  await assert.rejects(speakServer(ok(`${srv.base}/slow`), "Hi.", { signal: AbortSignal.abort() }), /was stopped/);
});
