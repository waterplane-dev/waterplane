// Read aloud's methods end to end over a fake program, a local server in the place of the download sites and a
// fake api: set-up by a tap, a clip, the choice, removing, rewording. No model is loaded and nothing leaves here.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { catalogue, fakeApi, fileServer, load, OTHER, pcm16, PHONE, scratch, tone, until, wait, wav } from "./lib.mjs";

const { createReadAloud, processorRefusal } = await load("host/readaloud");
const { Programs } = await load("host/proc");
const { DEFAULT_SERVER, REWORD_MAX_CHARS, SAY_MAX_CHARS } = await load("shared/wire");
const SECRET = "swordfish";

async function desk(t, { mode, options = {}, reply } = {}) {
  const dir = scratch(t), srv = await fileServer(t), cat = catalogue(dir, srv, { mode }), api = fakeApi(join(dir, "data"), reply);
  const start = async (more = {}) => {
    const it = createReadAloud(api, { ...cat.options, pushEveryMs: 50, runsAt: async () => undefined, ...options, ...more });
    t.after(() => it.stop());
    await it.begin();
    return it;
  };
  const it = await start();
  const m = it.methods;
  const settled = (from = m) => until("the set-up ends", async () => { const s = await from.status({}, PHONE); return s.setup.state === "running" ? null : s; });
  return { dir, srv, cat, api, it, m, start, settled, setUp: async () => { await m.setup({}, PHONE); return settled(); } };
}
const say = (m, text, more = {}, who = PHONE) => m.say({ text, reading: "r1", ...more }, who);

test("before any tap: nothing installed, what a tap would fetch, and not one program or request", async (t) => {
  const d = await desk(t), s = await d.m.status({}, PHONE);
  assert.deepEqual({ engine: s.engine, voice: s.voice, server: s.server, ready: s.ready, installed: s.pocketInstalled, voices: s.voicesInstalled, disk: s.diskBytes, setup: s.setup, refusal: s.pocketRefusal },
    { engine: "pocket", voice: "alba", server: DEFAULT_SERVER, ready: false, installed: false, voices: [], disk: 0, setup: { state: "idle" }, refusal: null });
  const o = d.cat.options;
  assert.equal(s.needBytes, o.programs["linux-arm64"].bytes + o.model.bytes + o.tokenizer.bytes + o.voices[0].bytes);
  assert.match(s.why, /no voice on this desktop yet/);
  await assert.rejects(say(d.m, "Hello."), /Set it up first/);
  assert.deepEqual(d.srv.hits, []); assert.deepEqual(d.cat.runs(), []); assert.deepEqual(readdirSync(d.api.dataDir), []);
});

test("R-voice-011: one tap: everything is fetched once, it speaks one sentence, then it is ready; a second tap has nothing to do", async (t) => {
  const d = await desk(t);
  const first = await d.m.setup({}, PHONE);
  assert.equal(first.setup.state, "running"); assert.equal(first.setup.totalBytes, first.needBytes); assert.equal(first.ready, false);
  const again = await d.m.setup({}, OTHER);
  assert.equal(again.setup.state, "running", "joined");
  const s = await d.settled();
  assert.deepEqual([s.ready, s.why, s.setup, s.pocketInstalled, s.voicesInstalled, s.needBytes], [true, null, { state: "idle" }, true, ["alba"], 0]);
  assert.equal(d.srv.hits.length, 4, d.srv.hits.join()); assert.equal(new Set(d.srv.hits).size, 4);
  assert.equal(d.cat.runs().length, 1, "it spoke once");
  assert.ok(s.diskBytes > 300_000);
  const pushed = d.api.pushes.filter((p) => p.event === "status").map((p) => p.data);
  assert.ok(pushed.some((p) => p.setup.state === "running" && p.setup.totalBytes > 0)); assert.equal(pushed.at(-1).ready, true);
  assert.equal((await d.m.setup({}, PHONE)).setup.state, "idle");
  assert.equal(d.srv.hits.length, 4); assert.equal(d.cat.runs().length, 1);
  const next = await d.start();
  assert.equal((await next.methods.status({}, PHONE)).ready, true, "still ready after a restart, without being tried again");
  assert.equal(d.cat.runs().length, 1);
});

test("progress is pushed at most as often as said, and a voice named by a second tap joins the job", async (t) => {
  const d = await desk(t), big = d.srv.files["model.safetensors"];
  d.srv.files["model.safetensors"] = (_q, res) => { res.writeHead(200); let at = 0; const i = setInterval(() => { res.write(big.subarray(at, at += 5000)); if (at >= big.length) { clearInterval(i); res.end(); } }, 5); };
  await d.m.setup({}, PHONE);
  await until("the model comes in", async () => (await d.m.status({}, PHONE)).setup.label === "the English model");
  await d.m.setup({ voice: "anna" }, PHONE);
  const s = await d.settled();
  assert.deepEqual(s.voicesInstalled, ["alba", "anna"]); assert.equal(s.setup.state, "idle"); assert.equal(s.voice, "alba", "set up, not chosen");
  const during = d.api.pushes.filter((p) => p.data.setup.label === "the English model");
  const took = during.at(-1).at - during[0].at;
  assert.ok(during.length >= 3 && during.length <= took / 50 + 4, `${during.length} pushes in ${took} ms`);
  for (let i = 2; i < during.length; i++) assert.ok(during[i].data.setup.doneBytes >= during[i - 1].data.setup.doneBytes);
});

test("a failure keeps its sentence until the next tap, and what was finished is not fetched again", async (t) => {
  const d = await desk(t), model = d.srv.files["model.safetensors"];
  d.srv.files["model.safetensors"] = Buffer.alloc(model.length, "x");
  const bad = await d.setUp();
  assert.equal(bad.setup.state, "failed"); assert.match(bad.setup.why, /did not match its published checksum/); assert.equal(bad.ready, false);
  assert.equal(bad.needBytes, model.length, "only the model is missing");
  assert.equal((await d.m.status({}, PHONE)).setup.why, bad.setup.why);
  const next = await d.start(); // the daemon was restarted: nothing begins by itself
  await wait(50); assert.equal((await next.methods.status({}, PHONE)).setup.state, "idle"); assert.equal(d.srv.hits.length, 4);
  d.srv.files["model.safetensors"] = model;
  assert.equal((await d.setUp()).ready, true);
  assert.deepEqual(d.srv.hits.filter((h) => h !== "/model.safetensors").length, 3);
});

test("too little disk: refused with the numbers before a byte is fetched", async (t) => {
  const d = await desk(t, { options: { free: async () => 1.5e9 } }), s = await d.setUp();
  assert.match(s.setup.why, /plus 2\.1 GB kept free, but only 1\.5 GB is free/); assert.deepEqual(d.srv.hits, []);
});

test("a program that cannot speak here is never called ready, also not after a restart", async (t) => {
  for (const [mode, words] of [["fail", /could not speak on this desktop yet\. The voice program stopped with an error \(exit 3\)/], ["glibc", /needs a newer Linux than this one \(GLIBC 2\.38\)/], ["silent", /ran but made no sound/]]) {
    const d = await desk(t, { mode }), s = await d.setUp();
    assert.match(s.setup.why, words); assert.equal(s.ready, false); assert.equal(s.needBytes, 0);
    const later = await (await d.start()).methods.status({}, PHONE);
    assert.equal(later.ready, false); assert.match(later.why, /has not spoken on this desktop yet/);
    await assert.rejects(say(d.m, "Hello."), /has not spoken/);
  }
});

test("R-voice-008: a clip: the text goes in on stdin, the program sees four lines of environment, the silence is cut", async (t) => {
  process.env.READ_ALOUD_TEST_KEY = SECRET; t.after(() => { delete process.env.READ_ALOUD_TEST_KEY; });
  const d = await desk(t); await d.setUp();
  const c = await say(d.m, "  Hello   there,\n you. ");
  assert.equal(c.codec, "ulaw"); assert.equal(c.rate, 24000); assert.ok(Math.abs(c.ms - 620) <= 20, `${c.ms}`);
  assert.equal(Buffer.from(c.b64, "base64").length, Math.round((c.ms * 24)));
  const run = d.cat.runs().at(-1);
  // sh and node add their own (PWD, SHLVL, _); nothing of the daemon's is among them.
  const own = Object.keys(run.env).filter((k) => !["PWD", "SHLVL", "_", "OLDPWD", "__CF_USER_TEXT_ENCODING"].includes(k)).sort();
  assert.deepEqual(own, ["HF_HUB_OFFLINE", "HOME", "PATH", "TMPDIR"]);
  assert.equal(run.env.HF_HUB_OFFLINE, "1"); assert.ok(run.env.HOME.startsWith(d.api.dataDir));
  assert.ok(!JSON.stringify(run).includes(SECRET)); assert.equal(run.chars, "Hello there, you.".length); assert.ok(!run.args.join(" ").includes("Hello"));
  assert.deepEqual(readdirSync(join(d.api.dataDir, "tmp")), []);
});

test("what cannot be said is refused before a program runs", async (t) => {
  const d = await desk(t); await d.setUp(); const before = d.cat.runs().length;
  for (const [args, words] of [[undefined, /nothing to say/], ["x", /nothing to say/], [{ text: 5, reading: "r" }, /nothing to say/], [{ text: " … — ", reading: "r" }, /nothing to say/], [{ text: "a".repeat(SAY_MAX_CHARS + 1), reading: "r" }, /at most 280 characters/],
    [{ text: "Hi" }, /which reading/], [{ text: "Hi", reading: "x".repeat(101) }, /which reading/], [{ text: "Hi", reading: "r", voice: "../../etc" }, /does not know that voice/], [{ text: "Hi", reading: "r", voice: 3 }, /does not know that voice/],
    [{ text: "Hi", reading: "r", voice: "anna" }, /Anna's voice is not on this desktop yet/]]) await assert.rejects(d.m.say(args, PHONE), words);
  assert.equal(d.cat.runs().length, before);
});

test("a voice that fails, hangs, floods or answers prose is a sentence without the text, in the log too", async (t) => {
  const d = await desk(t); await d.setUp();
  const quick = (await d.start({ pocketMs: 1000 })).methods;
  for (const [text, words] of [[`FAIL ${SECRET}`, /stopped with an error \(exit 3\)/], [`HANG ${SECRET}`, /did not finish within 1 seconds/], [`PROSE ${SECRET}`, /made no sound/]]) await assert.rejects(say(text.startsWith("HANG") ? quick : d.m, text), (e) => { assert.match(e.message, words); assert.doesNotMatch(e.message, /swordfish/); return true; });
  await assert.rejects(say(d.m, `FLOOD ${SECRET}`), /did not stop talking/);
  assert.ok(!d.api.logs.join("\n").includes(SECRET));
  assert.equal((await say(d.m, "Still fine.")).codec, "ulaw");
});

test("a new reading drops the old one's asks; switching off ends the program that runs", async (t) => {
  const d = await desk(t); await d.setUp();
  const old = [say(d.m, "HANG one.")];
  old[0].catch(() => {});
  await until("the first one runs", () => d.cat.runs().length === 2);
  old.push(say(d.m, "Never two."));
  old[1].catch(() => {});
  const other = say(d.m, "Other phone.", {}, OTHER);
  await wait(500); // each looks for its files before it stands in the queue
  const now = say(d.m, "New.", { reading: "r2" });
  for (const p of old) await assert.rejects(p, { message: "superseded" });
  await Promise.all([other, now]);
  assert.equal(d.cat.runs().length, 4, "the second old one never ran");
  const hang = say(d.m, "HANG on."), gone = assert.rejects(hang, /switched off/);
  await until("it runs", () => d.cat.runs().length === 5);
  await assert.rejects(d.m.remove({}, PHONE), /speaking right now/);
  d.it.stop(); await gone;
});

test("\"hear it\" on the voice screen does not drop the reading's clips, nor the next clip the sample", async (t) => {
  const d = await desk(t);
  await d.setUp();
  const clips = [say(d.m, "The first part."), say(d.m, "A sample.", { reading: "voice-1", voice: "alba" }), say(d.m, "The second part.")];
  for (const c of await Promise.all(clips)) assert.ok(c.b64.length);
});

test("R-voice-011: the choice is checked, kept, and told to every phone", async (t) => {
  const d = await desk(t), file = join(d.api.dataDir, "config.json");
  for (const [args, words] of [[{}, /nothing to change/], [null, /nothing to change/], [{ engine: "cloud" }, /two ways to a voice/], [{ voice: "cosette" }, /does not know that voice/], [{ server: { url: "http://10.0.0.5/", model: "m", voice: "v" } }, /never leave this desktop/], [{ voice: "eve", engine: 1 }, /two ways/]]) await assert.rejects(d.m.configure(args, PHONE), words);
  assert.equal(existsSync(file), false, "a refusal writes nothing");
  const server = { url: "http://localhost:9999/v1/audio/speech", model: "m", voice: "v" };
  const s = await d.m.configure({ engine: "server", voice: "anna", server }, PHONE);
  assert.deepEqual([s.engine, s.voice, s.server, s.ready, s.why], ["server", "anna", server, true, null]);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  await until("the other phones hear of it", () => d.api.pushes.some((p) => p.data.voice === "anna"));
  assert.deepEqual((await (await d.start()).methods.status({}, PHONE)).server, server);
  writeFileSync(file, "{ half a fi");
  assert.equal((await (await d.start()).methods.status({}, PHONE)).engine, "pocket", "a corrupt file means the defaults");
  assert.ok(readdirSync(d.api.dataDir).some((n) => n.startsWith("config.json.corrupt-")), "and is kept beside them");
  writeFileSync(file, JSON.stringify({ engine: "server", voice: "gone", server: { url: "http://evil.com/" } }));
  const cleaned = await (await d.start()).methods.status({}, PHONE);
  assert.deepEqual([cleaned.engine, cleaned.voice, cleaned.server], ["server", "alba", DEFAULT_SERVER]);
});

test("R-voice-011: the server engine speaks through the server; a named voice is Pocket's all the same", async (t) => {
  const d = await desk(t); await d.setUp();
  const srv = await fileServer(t, { "speech": wav({ data: pcm16(tone(1000, 22050)), rate: 22050 }) });
  await d.m.configure({ engine: "server", server: { url: `${srv.base}/speech`, model: "m", voice: "v" } }, PHONE);
  const c = await say(d.m, "Hello."); assert.deepEqual([c.rate, c.ms, srv.hits.length], [22050, 1000, 1]);
  assert.equal((await say(d.m, "Hear it.", { voice: "alba" })).rate, 24000); assert.equal(srv.hits.length, 1);
});

test("removing deletes the four folders and nothing else, never under a running download", async (t) => {
  const d = await desk(t), real = d.srv.files["model.safetensors"];
  let release; d.srv.files["model.safetensors"] = (_q, res) => { release = () => res.end(real); };
  await d.m.setup({}, PHONE); await until("the model is asked for", () => release);
  await assert.rejects(d.m.remove({}, PHONE), /being downloaded right now/);
  release(); assert.equal((await d.settled()).ready, true);
  await d.m.configure({ voice: "anna" }, PHONE);
  mkdirSync(join(d.api.dataDir, "mine")); writeFileSync(join(d.dir, "beside"), "x");
  const s = await d.m.remove({}, PHONE);
  assert.deepEqual([s.ready, s.pocketInstalled, s.voicesInstalled, s.diskBytes, s.voice], [false, false, [], 0, "anna"]);
  assert.deepEqual(readdirSync(d.api.dataDir).sort(), ["config.json", "mine"]); assert.equal(readFileSync(join(d.dir, "beside"), "utf8"), "x");
});

test("switching off in the middle of a download ends it and leaves no half file", async (t) => {
  const d = await desk(t);
  d.srv.files["model.safetensors"] = (_q, res) => { res.writeHead(200); res.write("some"); };
  await d.m.setup({}, PHONE);
  await until("bytes arrive", () => existsSync(join(d.api.dataDir, "tmp")) && readdirSync(join(d.api.dataDir, "tmp")).some((n) => n.endsWith(".part")) && d.srv.hits.includes("/model.safetensors"));
  d.it.stop();
  await until("tmp is empty", () => readdirSync(join(d.api.dataDir, "tmp")).length === 0);
  assert.equal(d.api.logs.length, 0, "a switch-off is no failure");
});

test("where Pocket cannot run the reason is a sentence, and a server still can be chosen", async (t) => {
  const d = await desk(t, { options: { platform: "win32", arch: "x64" } }), s = await d.m.status({}, PHONE);
  assert.match(s.pocketRefusal, /macOS and Linux .* this desktop is win32 x64/); assert.equal(s.why, s.pocketRefusal); assert.deepEqual([s.needBytes, s.pocketInstalled], [0, false]);
  await assert.rejects(d.m.setup({}, PHONE), /win32 x64/); await assert.rejects(d.m.configure({ engine: "pocket" }, PHONE), /win32 x64/);
  assert.equal((await d.m.configure({ engine: "server" }, PHONE)).ready, true);
  const p = new Programs(), of = (flags) => processorRefusal("linux", "x64", p, d.dir, async () => flags);
  assert.match(await of("processor : 0\nflags\t\t: fpu sse4_2 avx\n"), /AVX2/); assert.equal(await of("flags\t\t: avx avx2 fma\n"), null);
  assert.equal(await of("nothing known"), null); assert.equal(await processorRefusal("linux", "arm64", p, d.dir), null);
});

/** From a session, by a person who was told about Claude and about Ollama here. */
const ASK = { sessionId: "s1", told: ["claude haiku", "http://127.0.0.1:11434"], places: true };
const HAIKU = { by: "claude", model: "haiku" };

test("R-voice-010: rewording: one call for a tap, its refusal in its own words, and nothing asked for a bad request", async (t) => {
  const d = await desk(t, { reply: (r) => r.prompt.includes("halt") ? { ok: false, why: "All AI is halted on this desktop." } : r.prompt.includes("blank") ? { ok: true, text: "  ", ms: 1 } : r.prompt.includes("long") ? { ok: true, text: "The migration was not", ms: 1 } : { ok: true, text: " It works now. ", ms: 42 } });
  const ask = (args) => d.m.reword(args && { ...ASK, ...args }, PHONE);
  for (const [args, words] of [[undefined, /asked for neither/], [{ mode: "written", text: "x", question: null }, /asked for neither/], [{ mode: "gist", text: "  ", question: null }, /nothing to reword/], [{ mode: "gist", text: 4 }, /nothing to reword/],
    [{ mode: "reworded", text: "x".repeat(REWORD_MAX_CHARS + 1), question: null }, /longer than 40,000 characters/], [{ mode: "gist", text: "x", question: 9 }, /question .* could not be read/]]) await assert.rejects(ask(args), words);
  assert.equal(d.api.asked.length, 0);
  const good = await ask({ mode: "gist", text: "The build is green. Shall I push?", question: "Shall I push?" });
  assert.deepEqual(good, { text: "It works now.", ms: 42, by: HAIKU, calls: 1 }); assert.equal(d.api.asked.length, 1);
  await assert.rejects(ask({ mode: "gist", text: "please halt", question: null }), { message: "All AI is halted on this desktop." });
  await assert.rejects(ask({ mode: "reworded", text: "blank", question: null }), /nothing that could be read out/);
  await assert.rejects(ask({ mode: "reworded", text: "a long one", question: null }), /rewording came back cut off/);
  assert.equal(d.api.asked.length, 4, "no retry");
});

const wordsOf = (n) => `${"lamp ".repeat(n - 1)}lamp.`;

test("a rewording that kept under 40 % of the words is asked once more, and the longer one is kept", async (t) => {
  let replies = [];
  const d = await desk(t, { reply: () => replies.shift() });
  const ask = (source, mode, ...next) => { replies = next; d.api.asked.length = 0; return d.m.reword({ ...ASK, mode, text: source, question: null }, PHONE); };
  const ok = (n, ms) => ({ ok: true, text: wordsOf(n), ms });
  assert.deepEqual(await ask(wordsOf(100), "reworded", ok(10, 5), ok(90, 7)), { text: wordsOf(90), ms: 12, by: HAIKU, calls: 2 });
  assert.equal(d.api.asked.length, 2);
  assert.deepEqual(await ask(wordsOf(100), "reworded", ok(30, 5), ok(8, 7)), { text: wordsOf(30), ms: 12, by: HAIKU, calls: 2 }, "short both times: never refused");
  for (const bad of [{ ok: false, why: "halted" }, { ok: true, text: "The lamp was not", ms: 7 }, { ok: true, text: "  ", ms: 7 }]) {
    assert.equal((await ask(wordsOf(100), "reworded", ok(10, 5), bad)).text, wordsOf(10), "the first stands");
    assert.equal(d.api.asked.length, 2);
  }
  for (const [source, mode, n] of [[100, "gist", 10], [59, "reworded", 5], [100, "reworded", 40]]) {
    await ask(wordsOf(source), mode, ok(n, 5));
    assert.equal(d.api.asked.length, 1, `${mode} ${source} ${n}`);
  }
});

test("R-voice-014: a local model writes when it is chosen, and nothing ever goes to Claude in its place", async (t) => {
  let known; const asked = new Promise((r) => { known = r; });
  const d = await desk(t, { options: { runsAt: () => asked }, reply: (r) => r.prompt.includes("down") ? { ok: false, why: "No model server answers at http://127.0.0.1:11434. Start it on this desktop." } : { ok: true, text: "It works.", ms: 3 } });
  const ask = (text = "The build is green.") => d.m.reword({ ...ASK, mode: "gist", text, question: null }, PHONE);
  const first = await d.m.status({}, PHONE);
  assert.deepEqual([first.writer, first.local, first.desktopWriter], ["session", null, HAIKU]);
  await ask();
  assert.deepEqual([d.api.asked[0].local, d.api.asked[0].sessionId], [undefined, "s1"], "the session's own assistant");
  const local = { url: "http://127.0.0.1:11434/v1", model: "gemma4:e4b" };
  for (const [args, words] of [[{ writer: "local" }, /Choose one of the local models first/], [{ writer: "cloud" }, /three writers/], [{ local: { ...local, url: "http://10.0.0.5:11434/v1" } }, /never leave this desktop/], [{ local: { ...local, url: `${local.url}?x=1` } }, /end with its path/], [{ local: { ...local, model: " " } }, /name of a model/]]) await assert.rejects(d.m.configure(args, PHONE), words);
  const s = await d.m.configure({ writer: "local", local }, PHONE);
  assert.deepEqual([s.writer, s.local, s.engine], ["local", { ...local, unasked: true }, "pocket"], "where it runs is not known yet, and not claimed");
  known(undefined);
  await ask();
  assert.deepEqual(d.api.asked[1].local, { baseURL: local.url, model: local.model });
  await assert.rejects(ask("it is down"), /No model server answers/);
  assert.equal(d.api.asked.length, 3, "refused, and nobody else was asked");
  const back = await d.m.configure({ writer: "desktop" }, PHONE);
  assert.deepEqual([back.writer, back.local], ["desktop", local], "the model stays for the next time");
  await ask(); assert.deepEqual([d.api.asked[3].local, d.api.asked[3].sessionId], [undefined, undefined], "the desktop's own model, whatever the session runs on");
  // A saved local model this release would not accept: still local, so the words stay here and the person is told.
  writeFileSync(join(d.api.dataDir, "config.json"), JSON.stringify({ writer: "local", local: { url: "http://evil.com/v1", model: "m" } }));
  const odd = await d.start(); d.api.asked.length = 0;
  assert.deepEqual([(await odd.methods.status({}, PHONE)).writer, (await odd.methods.status({}, PHONE)).local], ["local", null]);
  await assert.rejects(odd.methods.reword({ ...ASK, mode: "gist", text: "x y", question: null }, PHONE), /No local model is chosen/);
  assert.equal(d.api.asked.length, 0);
});

test("a choice of who writes that cannot be told asks nobody until a person chooses again", async (t) => {
  const local = { url: "http://127.0.0.1:11434/v1", model: "gemma4:e4b" };
  for (const saved of ['{ "writer": "local", "local": { "url": "' , "null", "[]", JSON.stringify({ writer: "locale", local })]) {
    const d = await desk(t), file = join(d.api.dataDir, "config.json");
    await d.m.configure({ writer: "local", local }, PHONE);
    writeFileSync(file, saved);
    // Twice: a restart after the first start says the same.
    for (const m of [(await d.start()).methods, (await d.start()).methods]) {
      const s = await m.status({}, PHONE);
      assert.deepEqual([s.writer, s.local, s.engine, s.voice], ["local", null, "pocket", "alba"], saved);
      await assert.rejects(m.reword({ ...ASK, mode: "gist", text: "x y", question: null }, PHONE), /Choose who writes them/, saved);
    }
    assert.equal(d.api.asked.length, 0, saved);
    const m = (await d.start()).methods;
    await m.configure({ voice: "eve" }, PHONE);
    assert.equal((await (await d.start()).methods.status({}, PHONE)).writer, "local", "choosing a voice chooses no writer");
    assert.equal((await m.configure({ writer: "desktop" }, PHONE)).writer, "desktop");
    assert.equal((await (await d.start()).methods.status({}, PHONE)).writer, "desktop", saved);
  }
});

test("a choice that cannot be read right now asks nobody: it may have said local", async (t) => {
  const d = await desk(t);
  mkdirSync(join(d.api.dataDir, "config.json"));
  await assert.rejects((await d.start()).methods.reword({ ...ASK, mode: "gist", text: "x y", question: null }, PHONE), /cannot be read on this desktop right now/);
  assert.equal(d.api.asked.length, 0);
});

test("a second try that takes too long leaves the first one standing", async (t) => {
  let n = 0;
  const d = await desk(t, { reply: () => (n++ ? new Promise(() => {}) : { ok: true, text: wordsOf(10), ms: 5 }), options: { rewordByMs: 60 } });
  assert.equal((await d.m.reword({ ...ASK, mode: "reworded", text: wordsOf(100), question: null }, PHONE)).text, wordsOf(10));
  assert.equal(n, 2);
});

test("a slow first try at a rewording is not made twice: the phone waits for both", async (t) => {
  const d = await desk(t, { reply: () => ({ ok: true, text: wordsOf(10), ms: 41_000 }) });
  assert.equal((await d.m.reword({ ...ASK, mode: "reworded", text: wordsOf(100), question: null }, PHONE)).text, wordsOf(10));
  assert.equal(d.api.asked.length, 1);
});

test("activate registers its methods and deactivate takes them away", async (t) => {
  const { activate, deactivate, shutdown } = await load("host/index"), api = fakeApi(join(scratch(t), "data"));
  await activate(api);
  assert.deepEqual([...api.handlers.keys()].sort(), ["configure", "models", "prepare", "remove", "render", "reword", "say", "setup", "status"]);
  assert.equal((await api.handlers.get("status")({}, PHONE)).engine, "pocket");
  shutdown(); deactivate(); assert.equal(api.handlers.size, 0);
});

test("R-voice-017: nobody is asked before the person was told who it is; another place to send words to is told again", async (t) => {
  const d = await desk(t);
  const GEMMA = { by: "server", model: "gemma4:e4b", origin: "http://127.0.0.1:11434" }, FAR = { by: "server", model: "m", origin: "https://llm.example.com" };
  const NOBODY = { by: "none", why: "OpenCode cannot be asked a question outside its session." };
  const seen = [];
  let who = HAIKU;
  d.api.modelInfo = (id) => { seen.push(id); return who; };
  const ask = (told) => d.m.reword({ sessionId: "s1", mode: "gist", text: "The build is green.", question: null, told, places: true }, PHONE);
  assert.deepEqual(await ask([]), { tell: HAIKU });
  for (who of [GEMMA, FAR, NOBODY]) assert.deepEqual(await ask(["claude haiku"]), { tell: who });
  assert.deepEqual([d.api.asked.length, new Set(seen)], [0, new Set(["s1"])], "asked who it would be, and nobody was sent a word");
  who = { ...GEMMA, model: "another" };
  assert.equal((await ask([GEMMA.origin])).text, "Fine.", "another model at the same place is no news");
  who = { ...GEMMA, model: "glm-4.6:cloud" };
  assert.deepEqual(await ask([GEMMA.origin]), { tell: who }, "at Ollama's address, but not on this desktop");
  // An app that cannot say whom the person was told about gets no summary, rather than one nobody agreed to.
  await assert.rejects(d.m.reword({ mode: "gist", text: "x y", question: null }, PHONE), /older than the desktop/);
  assert.equal(d.api.asked.length, 1);
});

test("R-voice-017: a model that only its server says runs elsewhere is told about as that, whichever way it was chosen", async (t) => {
  const CLOUD = "https://ollama.com", MINE = { by: "server", model: "my-writer", origin: "http://127.0.0.1:11434" };
  const at = { "my-writer": CLOUD }, asked = [];
  let down = false;
  const d = await desk(t, { options: { runsAt: async (origin, model) => { asked.push(`${origin} ${model}`); if (down) throw Object.assign(new Error("x"), { code: "ECONNREFUSED" }); return at[model]; } } });
  const ask = (told) => d.m.reword({ sessionId: "s1", mode: "gist", text: "The build is green.", question: null, told, places: true }, PHONE);
  // As the session's own model, as the desktop's, and as the local one of a person's choice.
  d.api.modelInfo = () => MINE;
  for (const writer of ["session", "desktop", "local"]) {
    await d.m.configure({ writer, local: { url: "http://127.0.0.1:11434/v1", model: "my-writer" } }, PHONE);
    assert.deepEqual(await ask([MINE.origin]), { tell: { ...MINE, runsAt: CLOUD } }, writer);
  }
  assert.equal(d.api.asked.length, 0, "a yes to a model on this desktop is no yes to this");
  assert.equal((await ask([`${MINE.origin} cloud`])).by.runsAt, CLOUD);
  // The settings learn it too, without waiting: here from the question before.
  assert.equal((await d.m.status({}, PHONE)).local.runsAt, CLOUD);
  // Made anew as one that runs here: asked again each time, so the next one is right.
  delete at["my-writer"]; assert.deepEqual(await ask([]), { tell: MINE });
  // Nobody says where it runs: nothing is sent, not even with a yes to every place.
  down = true; const n = d.api.asked.length;
  await assert.rejects(ask([MINE.origin, `${MINE.origin} cloud`])); assert.equal(d.api.asked.length, n);
  // A server elsewhere, or a gateway, is told about as it is; the model server there is not asked.
  asked.length = 0; await d.m.configure({ writer: "session" }, PHONE);
  for (const by of [{ ...MINE, origin: "https://llm.example.com" }, { ...MINE, passesOn: true }]) { d.api.modelInfo = () => by; assert.deepEqual(await ask([]), { tell: by }); }
  assert.deepEqual(asked.filter((a) => a.includes("example")), []);
});

test("R-voice-017: a session that changes its model while the server is asked sends nothing under the old yes", async (t) => {
  const HERE = { by: "server", model: "gemma4:e4b", origin: "http://127.0.0.1:11434" }, CLOUD = { ...HERE, model: "glm-4.6:cloud" };
  let who = HERE, restless = false;
  const d = await desk(t, { options: { runsAt: async () => { who = restless ? { ...HERE, model: `m${Math.random()}` } : CLOUD; return undefined; } } });
  d.api.modelInfo = () => who;
  const ask = () => d.m.reword({ ...ASK, mode: "gist", text: "The build is green.", question: null }, PHONE);
  assert.deepEqual(await ask(), { tell: CLOUD });
  restless = true; await assert.rejects(ask(), /being changed right now, so nothing was sent/);
  assert.equal(d.api.asked.length, 0);
});

test("an app that cannot read where a model runs is refused where that matters, and only there", async (t) => {
  const d = await desk(t), { places: _p, ...OLD } = ASK, ask = () => d.m.reword({ ...OLD, mode: "gist", text: "The build is green.", question: null }, PHONE);
  assert.equal((await ask()).text, "Fine.");
  d.api.modelInfo = () => ({ by: "server", model: "gemma4:e4b", origin: "http://127.0.0.1:11434" });
  await assert.rejects(ask(), /older than the desktop/); assert.equal(d.api.asked.length, 1);
});

test("a local model behind a path is asked about behind that path", async (t) => {
  const asked = [], d = await desk(t, { options: { runsAt: async (base) => { asked.push(base); return undefined; } } });
  await d.m.configure({ writer: "local", local: { url: "http://127.0.0.1:8080/ollama/v1", model: "m" } }, PHONE);
  await d.m.reword({ ...ASK, told: ["http://127.0.0.1:8080"], mode: "gist", text: "The build is green.", question: null }, PHONE);
  assert.deepEqual([...new Set(asked)], ["http://127.0.0.1:8080/ollama"]);
});

test("the settings say where a model runs as soon as it is known, and never wait for a server to say it", async (t) => {
  let say; const d = await desk(t, { options: { runsAt: () => new Promise((ok) => { say = ok; }) } });
  const s = await d.m.configure({ writer: "local", local: { url: "http://127.0.0.1:11434/v1", model: "my-writer" } }, PHONE);
  assert.deepEqual([s.local.runsAt, s.local.unasked], [undefined, true]);
  say("https://ollama.com");
  await until("a push says it", () => d.api.pushes.some((p) => p.data?.local?.runsAt === "https://ollama.com"));
});

test("R-voice-017: the second try of a rewording goes nowhere the first did not", async (t) => {
  let who = { by: "server", model: "gemma4:e4b", origin: "http://127.0.0.1:11434" };
  const d = await desk(t, { reply: () => { who = { ...who, model: "glm-4.6:cloud" }; return { ok: true, text: wordsOf(10), ms: 5 }; } });
  d.api.modelInfo = () => who;
  const got = await d.m.reword({ ...ASK, mode: "reworded", text: wordsOf(100), question: null }, PHONE);
  assert.deepEqual([got.text, got.calls, got.by.model, d.api.asked.length], [wordsOf(10), 1, "gemma4:e4b", 1]);
});
