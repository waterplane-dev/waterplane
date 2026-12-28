/**
 * Which model this desktop would use, and what it says when it has none.
 *
 * No whisper run here: the transcription itself is a binary this test cannot
 * assume, and the decisions worth pinning are the ones made BEFORE it — which
 * file is picked out of the model directory, and whether every way of having
 * no engine comes back as a sentence naming the fix rather than as a silent
 * false. The phone draws no microphone on a `false`, so a reason that says
 * nothing is a button that vanished for no visible cause.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dictateStatus, modelPath, whisperSaid } from "../dist/dictate.js";

/** A model directory `dictateStatus` will scan, via XDG. */
function models(names) {
  const root = mkdtempSync(join(tmpdir(), "waterplane-dictate-test-"));
  const dir = join(root, "waterplane", "models");
  writeFileSync(join(root, "marker"), "");
  mkdirSync(dir, { recursive: true });
  for (const n of names) writeFileSync(join(dir, n), "x");
  return root;
}

function withEnv(env, fn) {
  const saved = {};
  for (const [k, v] of Object.entries(env)) {
    saved[k] = process.env[k];
    if (v === null) delete process.env[k]; else process.env[k] = v;
  }
  try { return fn(); } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
}

const CLEAR = { WATERPLANE_DICTATE: null, WATERPLANE_WHISPER_MODEL: null, XDG_DATA_HOME: null };

test("the kill switch is its own sentence, not a missing model", () => {
  const r = withEnv({ ...CLEAR, WATERPLANE_DICTATE: "0" }, dictateStatus);
  assert.equal(r.available, false);
  assert.match(r.reason, /WATERPLANE_DICTATE=0/);
});

test("a model named by hand that does not exist says so by name", () => {
  // Never fall through to a scan: a typo in the variable would then be
  // answered by transcribing with some other model, which is a wrong answer
  // wearing the right shape.
  const r = withEnv({ ...CLEAR, WATERPLANE_WHISPER_MODEL: "/nope/ggml-x.bin" }, dictateStatus);
  assert.equal(r.available, false);
  assert.match(r.reason, /\/nope\/ggml-x\.bin/);
});

test("turbo wins, and the unquantized one of those", () => {
  const root = models(["ggml-base.bin", "ggml-large-v3-turbo-q5_0.bin", "ggml-large-v3-turbo.bin"]);
  const p = withEnv({ ...CLEAR, XDG_DATA_HOME: root }, modelPath);
  assert.equal(p.endsWith("ggml-large-v3-turbo.bin"), true, p);
});

test("with no turbo, a model is still picked rather than none", () => {
  const root = models(["ggml-base.bin", "notes.txt"]);
  const p = withEnv({ ...CLEAR, XDG_DATA_HOME: root }, modelPath);
  assert.equal(p.endsWith("ggml-base.bin"), true, p);
});

test("an empty model directory names the directory and the fix", () => {
  const root = models([]);
  const r = withEnv({ ...CLEAR, XDG_DATA_HOME: root }, dictateStatus);
  assert.equal(r.available, false);
  assert.match(r.reason, /ggml-\*\.bin|WATERPLANE_WHISPER_MODEL/);
});

test("a transcriber that read no audio says so, without the temp path", () => {
  // The measured failure: whisper.cpp reads its audio BEFORE loading the model
  // and exits 0 when it cannot, leaving only the JSON it never wrote. The phone
  // was shown `ENOENT … /var/folders/…/myapp-dictate-rt7exu/out.json` for a
  // 61.4 s recording, after 250 ms — a path naming a directory this module was
  // about to delete. What whisper said is the answer; where we put the file is
  // not part of it.
  const said = whisperSaid([
    "read_audio_data: reading audio data from '/var/folders/7_/x/T/myapp-dictate-rt7exu/clip.wav' ...",
    "read_audio_data: failed to read audio data",
    "error: failed to read audio file '/var/folders/7_/x/T/myapp-dictate-rt7exu/clip.wav'",
  ].join("\n"));
  assert.equal(said, "failed to read audio file the clip");
  assert.doesNotMatch(said, /var\/folders|myapp-dictate|out\.json/);
});

test("what whisper names that is NOT a path survives the scrub", () => {
  // The first version replaced every quoted run, which turned the one complaint
  // that names its own cause — the language it was handed — into "unknown
  // language the clip". A sentence that scrubs away its own subject is worse
  // than the temp path it was written to remove.
  assert.equal(
    whisperSaid("whisper_lang_id: unknown language 'de-de'\nerror: unknown language 'de-de'"),
    "unknown language 'de-de'",
  );
});

test("a transcriber that said nothing at all does not invent a reason", () => {
  // Absent, not guessed: the caller names the binary instead, which is a fact.
  assert.equal(whisperSaid(""), "");
  assert.equal(whisperSaid("whisper_init: loading model\nsystem_info: METAL = 1"), "");
});

// ── whisperd first, whisper-cli when it cannot answer ─────────────────────────
//
// A fake whisperd on a loopback port: what it is sent, and what it answers, is
// the whole boundary. The CLI is made unavailable (a binary that is not on
// PATH), so an answer that could only have come from the CLI path shows up as
// that path's own "not on PATH" sentence — proof the fallback was taken.

import { createServer } from "node:http";
import { chmodSync, readdirSync, readFileSync, statSync } from "node:fs";
import { keepDir, transcribe, whisperdUrl } from "../dist/dictate.js";

/** 0.5 s of 16 kHz mono PCM16 silence, with the header the phone writes. */
function wav(seconds = 0.5) {
  const n = Math.round(16000 * seconds) * 2;
  const b = Buffer.alloc(44 + n);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVE", 8);
  b.write("fmt ", 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(n, 40);
  return b;
}

async function fakeWhisperd(reply) {
  const seen = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const url = new URL(req.url, "http://x");
      seen.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), bytes: Buffer.concat(chunks).length, origin: req.headers.origin });
      const [status, body] = reply(url);
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${server.address().port}`, seen, close: () => new Promise((ok) => server.close(ok)) };
}

async function withEnvAsync(env, fn) {
  const saved = {};
  for (const [k, v] of Object.entries(env)) {
    saved[k] = process.env[k];
    if (v === null) delete process.env[k]; else process.env[k] = v;
  }
  try { return await fn(); } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
}

const NO_CLI = { ...CLEAR, WATERPLANE_WHISPER_BIN: "waterplane-test-no-such-whisper-cli", WATERPLANE_DICTATE_KEEP: null, WATERPLANE_WHISPERD_MODEL: null };

test("whisperd answers when it is up, with the model, language and prompt it was asked for", async () => {
  const d = await fakeWhisperd(() => [200, { text: " Öffne dictate.ts bitte.", model_file: "ggml-small.bin", heard_no_speech: false }]);
  try {
    const r = await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url, WATERPLANE_WHISPERD_MODEL: "small" },
      () => transcribe(wav(), { lang: "de-DE", terms: "BA3" }));
    assert.equal(r.text, "Öffne dictate.ts bitte.");
    assert.equal(r.model, "ggml-small.bin");
    assert.equal(r.engine, "whisper.cpp");
    const [call] = d.seen;
    assert.equal(call.path, "/v1/transcribe");
    assert.equal(call.query.model, "small");
    assert.equal(call.query.lang, "de", "the BCP-47 tag is normalised before it leaves");
    assert.match(call.query.prompt, /BA3/);
    assert.equal(call.origin, undefined, "whisperd refuses requests carrying an Origin");
  } finally { await d.close(); }
});

test("an auto clip heard as a language the person does not dictate in is re-read pinned, and the surest read kept", async () => {
  const d = await fakeWhisperd((url) => {
    const lang = url.searchParams.get("lang");
    if (lang === "auto") return [200, { text: "Hvað það séð þú", language: "is", avg_logprob: -0.3, heard_no_speech: false }];
    if (lang === "en") return [200, { text: "What does it do?", language: "is", avg_logprob: -0.37, heard_no_speech: false }];
    return [200, { text: "Wörter seht du", language: "is", avg_logprob: -0.76, heard_no_speech: false }];
  });
  try {
    const r = await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url }, () => transcribe(wav(), { lang: "auto", langs: "en,de" }));
    assert.equal(r.text, "What does it do?");
    assert.deepEqual(d.seen.map((c) => c.query.lang), ["auto", "en", "de"]);
  } finally { await d.close(); }
});

test("an auto clip in one of the person's languages, or with no list, is read once", async () => {
  const d = await fakeWhisperd(() => [200, { text: "Hallo zusammen", language: "de", avg_logprob: -0.2, heard_no_speech: false }]);
  try {
    await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url }, async () => {
      await transcribe(wav(), { lang: "auto", langs: "en,de" });
      await transcribe(wav(), { lang: "auto" });
      await transcribe(wav(), { lang: "en", langs: "en,de" });
    });
    assert.equal(d.seen.length, 3);
  } finally { await d.close(); }
});

test("a clip past one whisper window asks for timestamps and no carried context; a short one does not", async () => {
  const d = await fakeWhisperd(() => [200, { text: "ok words here", heard_no_speech: false }]);
  try {
    await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url }, async () => {
      await transcribe(wav(5));
      await transcribe(wav(31));
    });
    const [short, long] = d.seen;
    assert.equal(short.query.timestamps, undefined);
    assert.equal(short.query.context, undefined);
    assert.equal(long.query.timestamps, "1");
    assert.equal(long.query.context, "0");
  } finally { await d.close(); }
});

test("whisperd that is busy or failing hands the clip to whisper-cli", async () => {
  for (const status of [503, 502, 404]) {
    const d = await fakeWhisperd(() => [status, { error: "busy" }]);
    try {
      const r = await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url }, () => transcribe(wav()));
      assert.match(r.error, /not on this desktop's PATH/, `status ${status} must fall back`);
      assert.equal(d.seen.length, 1);
    } finally { await d.close(); }
  }
});

test("whisperd that is not running hands the clip to whisper-cli", async () => {
  const r = await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: "http://127.0.0.1:9" }, () => transcribe(wav()));
  assert.match(r.error, /not on this desktop's PATH/);
});

test("audio whisperd cannot read is final, not retried on the CLI", async () => {
  const d = await fakeWhisperd(() => [400, { error: "bad_audio", message: "ffmpeg could not read the audio" }]);
  try {
    const r = await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url }, () => transcribe(wav()));
    assert.match(r.error, /read no audio/);
    assert.doesNotMatch(r.error, /PATH/);
  } finally { await d.close(); }
});

test("whisperd's inventions are refused like the CLI's", async () => {
  for (const [text, flag] of [["Untertitelung des ZDF für funk, 2017", false], ["[Musik]", true], ["  ", false]]) {
    const d = await fakeWhisperd(() => [200, { text, heard_no_speech: flag }]);
    try {
      const r = await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url }, () => transcribe(wav()));
      assert.ok("error" in r, `${JSON.stringify(text)} must not come back as words`);
    } finally { await d.close(); }
  }
});

test("off means off: WATERPLANE_WHISPERD_URL=off never makes a request", async () => {
  assert.equal(withEnv({ WATERPLANE_WHISPERD_URL: "off" }, whisperdUrl), null);
  assert.equal(withEnv({ WATERPLANE_WHISPERD_URL: null }, whisperdUrl), "http://127.0.0.1:8777");
});

test("a dictation is kept only when asked, as wav + json, outside the repo", async () => {
  const dir = mkdtempSync(join(tmpdir(), "waterplane-keep-test-"));
  chmodSync(dir, 0o755); // an existing, too-open directory must be tightened
  const d = await fakeWhisperd(() => [200, { text: "Hallo Welt.", model_file: "ggml-large-v3-turbo.bin" }]);
  try {
    await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url, WATERPLANE_DICTATE_KEEP_DIR: dir }, () => transcribe(wav()));
    assert.deepEqual(readdirSync(dir), [], "nothing is kept without WATERPLANE_DICTATE_KEEP=1");
    await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url, WATERPLANE_DICTATE_KEEP_DIR: dir, WATERPLANE_DICTATE_KEEP: "1" },
      () => transcribe(wav()));
    assert.equal(statSync(dir).mode & 0o777, 0o700, "the keep dir is owner-only");
    const files = readdirSync(dir).sort();
    for (const f of files) assert.equal(statSync(join(dir, f)).mode & 0o777, 0o600, f);
    assert.equal(files.length, 2);
    assert.ok(files[0].endsWith(".json") && files[1].endsWith(".wav"), files.join());
    const meta = JSON.parse(readFileSync(join(dir, files[0]), "utf8"));
    assert.equal(meta.text, "Hallo Welt.");
    assert.equal(meta.via, "whisperd");
    assert.equal(withEnv({ WATERPLANE_DICTATE_KEEP_DIR: null, XDG_DATA_HOME: "/x" }, keepDir), "/x/waterplane/dictations");
  } finally { await d.close(); }
});

test("the doctor's dictate line counts a running whisperd as a transcriber", async () => {
  const { checkDictate } = await import("../dist/doctor.js");
  const d = await fakeWhisperd(() => [200, { ok: true }]);
  try {
    const up = await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url }, checkDictate);
    assert.equal(up.status, "ok");
    assert.match(up.detail, /whisperd/);
    assert.equal(up.fix, undefined);
    const down = await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: "http://127.0.0.1:9" }, checkDictate);
    assert.match(down.detail, /not on this desktop's PATH/);
    assert.ok(down.fix);
  } finally { await d.close(); }
});

test("whisper-cli's full JSON gives the language and a mean log-probability of the TEXT tokens only", async () => {
  const { cliParse } = await import("../dist/dictate.js");
  const r = cliParse(JSON.stringify({ result: { language: "is" }, transcription: [{ text: " Hva", tokens: [
    { text: "[_BEG_]", p: 0.01 }, { text: " H", p: 0.5 }, { text: "va", p: 0.5 }] }] }));
  assert.equal(r.text, "Hva");
  assert.equal(r.language, "is");
  assert.ok(Math.abs(r.avgLogprob - Math.log(0.5)) < 1e-9);
  const bare = cliParse(JSON.stringify({ transcription: [{ text: " ok" }] }));
  assert.deepEqual(bare, { text: "ok" }, "no tokens, no language: absent, never a made-up score");
});

test("the whisper-cli fallback re-reads a misheard auto clip pinned, like whisperd", async () => {
  const dir = mkdtempSync(join(tmpdir(), "wp-fakecli-"));
  const model = join(dir, "ggml-test.bin");
  writeFileSync(model, "x");
  const log = join(dir, "langs.log");
  const bin = join(dir, "whisper-cli");
  // Answers per `-l`: auto is heard as Icelandic, en is the surest pinned read.
  writeFileSync(bin, `#!/usr/bin/env node
const a = process.argv.slice(2), l = a[a.indexOf("-l") + 1], stem = a[a.indexOf("-of") + 1];
require("fs").appendFileSync(${JSON.stringify(log)}, l + "\\n");
const by = { auto: ["is", " Hvað það", 0.6], en: ["en", " What does it do?", 0.7], de: ["de", " Wörter seht du", 0.4] }[l];
require("fs").writeFileSync(stem + ".json", JSON.stringify({ result: { language: by[0] }, transcription: [{ text: by[1], tokens: [{ text: "w", p: by[2] }] }] }));
`);
  chmodSync(bin, 0o755);
  const env = { ...NO_CLI, WATERPLANE_WHISPER_BIN: bin, WATERPLANE_WHISPER_MODEL: model, WATERPLANE_WHISPERD_URL: "off" };
  const r = await withEnvAsync(env, () => transcribe(wav(), { lang: "auto", langs: "en,de" }));
  assert.equal(r.text, "What does it do?");
  assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), ["auto", "en", "de"]);
  writeFileSync(log, "");
  const once = await withEnvAsync(env, () => transcribe(wav(), { lang: "auto" }));
  assert.equal(once.text, "Hvað það", "no list from the phone: auto is trusted as before");
  assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), ["auto"]);
});

// ── Which model, and who decides (R-voice-input-006's choice half) ──────────
//
// env > a person's choice > the automatic rule, on both engines. The store is a
// fresh state dir per test, so no test reads another's choice.

import { rmSync, symlinkSync } from "node:fs";
import { DictateChoiceStore, dictateChoiceStore, installDictateChoice } from "../dist/dictatechoice.js";
import { chooseDictateModel, dictateModels, startDictateSetup } from "../dist/dictatesetup.js";
import { DICTATE_ROUTES } from "../dist/routes/apidictate.js";
import { dictateStatusLive } from "../dist/dictate.js";

const TURBO = "ggml-large-v3-turbo.bin";
const Q5 = "ggml-large-v3-turbo-q5_0.bin";

/** A state dir with nothing chosen, installed as the daemon does at boot. */
function freshChoice(choice = {}) {
  const root = mkdtempSync(join(tmpdir(), "waterplane-dictate-choice-"));
  installDictateChoice(root);
  for (const [engine, id] of Object.entries(choice)) dictateChoiceStore().set(engine, id);
  return root;
}

/** An executable whisper-cli that logs the model file it was handed. */
function fakeCli() {
  const dir = mkdtempSync(join(tmpdir(), "wp-modelcli-"));
  const bin = join(dir, "whisper-cli"), log = join(dir, "models.log");
  writeFileSync(log, "");
  writeFileSync(bin, `#!/usr/bin/env node
const a = process.argv.slice(2), fs = require("fs");
fs.appendFileSync(${JSON.stringify(log)}, require("path").basename(a[a.indexOf("-m") + 1]) + "\\n");
fs.writeFileSync(a[a.indexOf("-of") + 1] + ".json", JSON.stringify({ transcription: [{ text: " from the cli" }] }));
`);
  chmodSync(bin, 0o755);
  return { bin, used: () => readFileSync(log, "utf8").trim().split("\n").filter(Boolean) };
}

/** A whisperd that has `names`, as the real one lists them, and answers 404 for any other model. */
function whisperdWith(names) {
  const alias = { "large-v3-turbo": ["turbo"], "large-v3-turbo-q8_0": ["turbo-q8"] };
  return fakeWhisperd((url) => {
    if (url.pathname === "/health") return [200, { ok: true }];
    if (url.pathname === "/v1/models") {
      return [200, { models: names.map((m, i) => ({ model: m, aliases: alias[m] ?? [], file: `/srv/models/ggml-${m}.bin`, bytes: 1000 + i })) }];
    }
    const asked = url.searchParams.get("model");
    const hit = names.find((m) => m === asked || alias[m]?.includes(asked));
    return hit ? [200, { text: "heard", model_file: `ggml-${hit}.bin` }] : [404, { error: "unknown_model" }];
  });
}
const clips = (d) => d.seen.filter((c) => c.path === "/v1/transcribe").map((c) => c.query.model);
const cliEnv = (cli, files, more = {}) => ({ ...NO_CLI, WATERPLANE_WHISPER_BIN: cli.bin, WATERPLANE_WHISPERD_URL: "off", XDG_DATA_HOME: models(files), ...more });

test("whisper-cli: the env setting beats the choice, the choice beats the automatic rule", async () => {
  const cli = fakeCli();
  freshChoice();
  const env = cliEnv(cli, [TURBO, Q5, "ggml-base.bin"]);
  await withEnvAsync(env, () => transcribe(wav()));
  assert.equal((await withEnvAsync(env, () => chooseDictateModel("ggml-base.bin"))).ok, true);
  await withEnvAsync(env, () => transcribe(wav()));
  const named = join(env.XDG_DATA_HOME, "waterplane", "models", Q5);
  await withEnvAsync({ ...env, WATERPLANE_WHISPER_MODEL: named }, () => transcribe(wav()));
  assert.deepEqual(cli.used(), [TURBO, "ggml-base.bin", Q5]);
  assert.equal(withEnv(env, dictateStatus).model, "ggml-base.bin", "the synchronous status names it too");
});

test("whisperd: the env setting beats the choice, the choice beats the automatic rule", async () => {
  const d = await whisperdWith(["base", "large-v3-turbo", "small"]);
  try {
    freshChoice();
    const env = { ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url };
    await withEnvAsync(env, () => transcribe(wav()));
    const r = await withEnvAsync(env, () => chooseDictateModel("small"));
    assert.equal(r.models.chosen, "small");
    await withEnvAsync(env, () => transcribe(wav()));
    assert.equal((await withEnvAsync(env, dictateStatusLive)).model, "whisperd:small");
    await withEnvAsync({ ...env, WATERPLANE_WHISPERD_MODEL: "base" }, () => transcribe(wav()));
    assert.deepEqual(clips(d), ["turbo", "small", "base"]);
  } finally { await d.close(); }
});

test("the whisper-cli list is what is in the folder plus what can be downloaded, and says which one is automatic", async () => {
  freshChoice();
  const env = cliEnv(fakeCli(), [TURBO, "ggml-base.bin", "notes.txt", "ggml-x.bin.part"]);
  symlinkSync(join(env.XDG_DATA_HOME, "nowhere"), join(env.XDG_DATA_HOME, "waterplane", "models", "ggml-dangling.bin"));
  const m = await withEnvAsync(env, dictateModels);
  assert.equal(m.engine, "whisper-cli");
  assert.deepEqual([m.chosen, m.automatic, m.pinned], [null, true, null]);
  assert.deepEqual(m.options.map((o) => [o.id, o.label, o.bytes, o.installed]), [
    ["ggml-base.bin", "base", 1, true],
    ["turbo", "turbo", 1, true],
    ["turbo-q8", "turbo-q8", 874188075, false],
    ["small", "small", 487601967, false],
  ]);
  assert.deepEqual(m.options.filter((o) => o.autoPick).map((o) => o.id), ["turbo"]);
});

test("the whisperd list is what it reports, all of it installed, and an odd row is dropped or left without a size", async () => {
  freshChoice();
  const d = await fakeWhisperd((url) => (url.pathname === "/v1/models"
    ? [200, { models: [{ model: "large-v3-turbo", aliases: ["turbo"], file: `/m/${TURBO}`, bytes: 5 }, { model: "odd", bytes: "big" }, { nope: 1 }, null] }]
    : [200, { ok: true }]));
  try {
    const m = await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url }, dictateModels);
    assert.equal(m.engine, "whisperd");
    assert.deepEqual(m.options.map((o) => [o.id, o.label, o.bytes, o.installed]), [["large-v3-turbo", "turbo", 5, true], ["odd", "odd", null, true]]);
    assert.deepEqual(m.options.map((o) => o.autoPick), [true, false]);
    assert.match(m.options[0].note, /Full-precision/);
    assert.equal(m.options[1].note, "");
  } finally { await d.close(); }
});

test("a chosen file that is gone falls back to the automatic rule, never to a refusal, and is good again when it is back", async () => {
  const cli = fakeCli();
  freshChoice();
  const env = cliEnv(cli, [TURBO, "ggml-base.bin"]);
  const base = join(env.XDG_DATA_HOME, "waterplane", "models", "ggml-base.bin");
  await withEnvAsync(env, () => chooseDictateModel("ggml-base.bin"));
  rmSync(base);
  assert.equal((await withEnvAsync(env, () => transcribe(wav()))).text, "from the cli");
  const gone = await withEnvAsync(env, dictateModels);
  assert.deepEqual([gone.chosen, gone.automatic], [null, true]);
  writeFileSync(base, "x");
  assert.equal((await withEnvAsync(env, dictateModels)).chosen, "ggml-base.bin");
  await withEnvAsync(env, () => transcribe(wav()));
  assert.deepEqual(cli.used(), [TURBO, "ggml-base.bin"]);
});

test("a model whisperd no longer has: the automatic one reads the clip", async () => {
  freshChoice({ whisperd: "small" });
  const d = await whisperdWith(["large-v3-turbo"]);
  try {
    const env = { ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url };
    const r = await withEnvAsync(env, () => transcribe(wav()));
    assert.equal(r.text, "heard");
    assert.deepEqual(clips(d), ["small", "turbo"]);
    const m = await withEnvAsync(env, dictateModels);
    assert.deepEqual([m.chosen, m.automatic], [null, true]);
    assert.equal((await withEnvAsync(env, dictateStatusLive)).model, "whisperd:turbo");
  } finally { await d.close(); }
});

test("a model named by the env is taken as said: whisperd is not asked again for another one", async () => {
  freshChoice({ whisperd: "large-v3-turbo" });
  const d = await whisperdWith(["large-v3-turbo"]);
  try {
    await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url, WATERPLANE_WHISPERD_MODEL: "small" }, () => transcribe(wav()));
    assert.deepEqual(clips(d), ["small"]);
  } finally { await d.close(); }
});

test("an id is matched against the list: a path, a file name's neighbour or no id at all changes nothing", async () => {
  freshChoice();
  const env = cliEnv(fakeCli(), [TURBO, "ggml-base.bin"]);
  writeFileSync(join(env.XDG_DATA_HOME, "ggml-outside.bin"), "x");
  for (const bad of ["../../ggml-outside.bin", "../ggml-base.bin", "a/b", "..", "", join(env.XDG_DATA_HOME, "ggml-outside.bin"), TURBO, undefined, 7, ["turbo"], {}]) {
    const r = await withEnvAsync(env, () => chooseDictateModel(bad));
    assert.equal(r.ok, false, String(bad));
    assert.match(r.error, /Choose one from the list/);
  }
  assert.equal(dictateChoiceStore().get("whisper-cli"), null);
});

test("a model that is not on the desktop is downloaded first, and a download is not a choice", async () => {
  freshChoice();
  const env = cliEnv(fakeCli(), [TURBO]);
  const r = await withEnvAsync(env, () => chooseDictateModel("small"));
  assert.deepEqual(r, { ok: false, error: "small is not on this desktop. Download it first." });
  assert.equal(dictateChoiceStore().get("whisper-cli"), null);
});

test("while the env decides, the sentence names it, a choice is refused with it, and so is a download that would not be used", async () => {
  freshChoice({ "whisper-cli": "ggml-base.bin" });
  const env = cliEnv(fakeCli(), [TURBO, "ggml-base.bin"]);
  const named = { ...env, WATERPLANE_WHISPER_MODEL: join(env.XDG_DATA_HOME, "waterplane", "models", TURBO) };
  const m = await withEnvAsync(named, dictateModels);
  assert.match(m.pinned, /^WATERPLANE_WHISPER_MODEL is set on this desktop, so dictation uses ggml-large-v3-turbo\.bin\./);
  assert.deepEqual([m.chosen, m.automatic], [null, false]);
  for (const v of ["turbo", null]) assert.deepEqual(await withEnvAsync(named, () => chooseDictateModel(v)), { ok: false, error: m.pinned });
  assert.equal(dictateChoiceStore().get("whisper-cli"), "ggml-base.bin", "the choice is kept for when the setting goes");
  const dl = withEnv(named, () => startDictateSetup("small"));
  assert.equal(dl.ok, false);
  assert.match(dl.error, /WATERPLANE_WHISPER_MODEL/);

  const d = await whisperdWith(["small"]);
  try {
    const w = await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: d.url, WATERPLANE_WHISPERD_MODEL: "small" }, dictateModels);
    assert.match(w.pinned, /WATERPLANE_WHISPERD_MODEL is set .* uses small\./);
  } finally { await d.close(); }
});

test("with whisperd down, or running with no model, the list is whisper-cli's and each engine keeps its own choice", async () => {
  freshChoice({ whisperd: "small", "whisper-cli": "ggml-base.bin" });
  const env = cliEnv(fakeCli(), [TURBO, "ggml-base.bin"]);
  const empty = await whisperdWith([]);
  const some = await whisperdWith(["large-v3-turbo", "small"]);
  try {
    for (const url of ["http://127.0.0.1:9", empty.url]) {
      const m = await withEnvAsync({ ...env, WATERPLANE_WHISPERD_URL: url }, dictateModels);
      assert.deepEqual([m.engine, m.chosen], ["whisper-cli", "ggml-base.bin"], url);
      assert.equal((await withEnvAsync({ ...env, WATERPLANE_WHISPERD_URL: url }, dictateStatusLive)).model, "ggml-base.bin");
    }
    const up = await withEnvAsync({ ...env, WATERPLANE_WHISPERD_URL: some.url }, () => chooseDictateModel(null));
    assert.deepEqual([up.models.engine, up.models.chosen, up.models.automatic], ["whisperd", null, true]);
    assert.equal(dictateChoiceStore().get("whisper-cli"), "ggml-base.bin", "back to automatic on one engine only");
  } finally { await empty.close(); await some.close(); }
});

test("a whisperd that answers dictation but lists nothing is said, not drawn as whisper-cli's list", async () => {
  const d = await fakeWhisperd((url) => (url.pathname === "/health" ? [200, { ok: true }] : [404, { error: "no such route" }]));
  try {
    const m = await withEnvAsync(cliEnv(fakeCli(), [TURBO], { WATERPLANE_WHISPERD_URL: d.url }), dictateModels);
    assert.match(m.error, /does not list its models/);
  } finally { await d.close(); }
});

test("the choice survives a restart, a damaged file is no choice, and one that cannot be saved changes nothing", async () => {
  const root = freshChoice({ whisperd: "small" });
  assert.equal(new DictateChoiceStore(root).get("whisperd"), "small");
  assert.equal(new DictateChoiceStore(root).get("whisper-cli"), null);
  const file = readdirSync(root, { recursive: true }).find((f) => String(f).endsWith("dictate-models.json"));
  writeFileSync(join(root, file), JSON.stringify({ whisperd: 7, whisperCli: "turbo", other: "x" }));
  const odd = new DictateChoiceStore(root);
  assert.deepEqual([odd.get("whisperd"), odd.get("whisper-cli")], [null, "turbo"]);
  installDictateChoice(root);
  rmSync(join(root, file)); mkdirSync(join(root, file)); // a folder in the file's place: the rename cannot land
  const r = await withEnvAsync(cliEnv(fakeCli(), [TURBO, "ggml-base.bin"]), () => chooseDictateModel("ggml-base.bin"));
  assert.equal(r.ok, false);
  assert.match(r.error, /could not be saved/);
  assert.equal(dictateChoiceStore().get("whisper-cli"), "turbo");
});

test("the routes: a list, a choice and the way back at 200; a refusal in words at 409", async () => {
  const server = createServer((req, res) => {
    const r = DICTATE_ROUTES.find((e) => e.method === req.method && e.pattern === req.url);
    void Promise.resolve(r.handler({ req, res, url: new URL(req.url, "http://x") })).catch((e) => { res.writeHead(500); res.end(String(e)); });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const call = async (method, body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/host/dictate/models`, { method, ...(body === undefined ? {} : { body }) });
    return [r.status, await r.json()];
  };
  try {
    freshChoice();
    await withEnvAsync(cliEnv(fakeCli(), [TURBO, "ggml-base.bin"]), async () => {
      const [s, list] = await call("GET");
      assert.deepEqual([s, list.engine, list.chosen, list.options.length], [200, "whisper-cli", null, 4]);
      const [ps, after] = await call("POST", JSON.stringify({ model: "ggml-base.bin" }));
      assert.deepEqual([ps, after.chosen, after.automatic], [200, "ggml-base.bin", false]);
      assert.deepEqual((await call("GET"))[1], after, "the POST answers what the next GET reads");
      for (const bad of ["{", "null", "{}", JSON.stringify({ model: "../x" })]) {
        const [bs, b] = await call("POST", bad);
        assert.equal(bs, 409, bad);
        assert.deepEqual([b.ok, typeof b.error], [false, "string"]);
      }
      const [ns, back] = await call("POST", JSON.stringify({ model: null }));
      assert.deepEqual([ns, back.chosen, back.automatic], [200, null, true]);
    });
    await withEnvAsync({ ...NO_CLI, WATERPLANE_WHISPERD_URL: "off" }, async () => {
      const [s, b] = await call("GET");
      assert.equal(s, 409);
      assert.match(b.error, /not on this desktop's PATH/);
      assert.equal((await call("POST", JSON.stringify({ model: null })))[0], 409);
    });
    await withEnvAsync({ ...NO_CLI, WATERPLANE_DICTATE: "0" }, async () => {
      const [s, b] = await call("GET");
      assert.equal(s, 409);
      assert.match(b.error, /WATERPLANE_DICTATE=0/);
    });
  } finally { await new Promise((ok) => server.close(ok)); }
});
