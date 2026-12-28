/** What the help says of a desktop, and that every label it quotes is drawn somewhere by that name. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_SERVER } from "../shared/wire.mts";
import { awayAt, modelName } from "../shared/writerName.mts";
import { helpWords } from "./helpWords.ts";

const CLAUDE = {
  engine: "pocket", voice: "alba", server: DEFAULT_SERVER, ready: true, why: null, pocketRefusal: null,
  pocketInstalled: true, voicesInstalled: ["alba"], needBytes: 0, diskBytes: 240e6, setup: { state: "idle" },
  writer: "desktop", local: null, desktopWriter: { by: "claude", model: "haiku" },
};
const LOCAL = { ...CLAUDE, engine: "server", writer: "local", local: { url: "http://127.0.0.1:11434/v1", model: "gemma4:e4b" } };
const { writer: _w, local: _l, desktopWriter: _d, ...OLDER } = CLAUDE;

const linesOf = (s, title) => helpWords(s).find((x) => x.title === title).lines.map(({ lead, text }) => (lead ? `${lead}: ${text}` : text));
const where = (s) => linesOf(s, "What runs where");
const summary = (s) => linesOf(s, "Three ways to hear it")[0];
const doorOf = (s) => helpWords(s).map((x) => x.door).filter(Boolean);
const all = (s) => helpWords(s).flatMap((x) => x.lines.map((l) => l.text)).join("\n");

test("R-voice-013: Pocket speaks and Claude writes: the help says that the text goes to Anthropic", () => {
  assert.deepEqual(where(CLAUDE), [
    "Voice: Alba, one of the voices of Kyutai's Pocket TTS, speaks on your desktop.",
    "Summary and Reworded: Claude Haiku writes them, so the answer's text goes to Anthropic, through your desktop's Claude login.",
    "As written: uses no model.",
  ]);
  assert.match(summary(CLAUDE), /at most 75 words.*5 to 15 seconds/);
  assert.match(linesOf(CLAUDE, "Three ways to hear it")[1], /about a second.*up to 90 words/);
  assert.deepEqual(doorOf(CLAUDE), ["change the voice or the model"]);
});

test("R-voice-017: where the session decides, the help says who writes for which", () => {
  const line = where({ ...CLAUDE, writer: "session" })[1];
  assert.match(line, /the assistant the session runs on writes them, each as an extra call.*Claude Haiku, and the text goes to Anthropic.*A session on a local model/);
});

test("R-voice-013: a speech server speaks and a local model writes: the text stays on the desktop, and no time is promised", () => {
  assert.deepEqual(where(LOCAL).slice(0, 2), [
    "Voice: your speech server at http://127.0.0.1:8101 speaks, with the voice af_heart.",
    "Summary and Reworded: gemma4:e4b writes them on your desktop, and the answer's text stays there.",
  ]);
  assert.doesNotMatch(linesOf(LOCAL, "Three ways to hear it").join("\n"), /seconds?\b/);
  assert.doesNotMatch(all(LOCAL), /Anthropic|Claude/);
});

test("R-voice-013: a model that Ollama runs on its own servers is never said to keep the text on the desktop", () => {
  for (const m of [{ model: "gpt-oss:120b-cloud" }, { model: "glm-4.6:cloud" }, { model: "my-writer", runsAt: "https://ollama.com" }]) {
    assert.equal(awayAt(m), "Ollama's own servers", m.model);
    for (const s of [{ ...LOCAL, local: { ...LOCAL.local, ...m } }, { ...CLAUDE, desktopWriter: { by: "server", ...m, origin: "http://localhost:11434" } }]) {
      assert.match(where(s)[1], /leaves your desktop/);
      assert.doesNotMatch(where(s)[1], /stays there/);
    }
  }
  assert.doesNotMatch(where({ ...LOCAL, local: { ...LOCAL.local, unasked: true } })[1], /stays there/);
  for (const model of ["gemma4:e4b", "cloudy:7b", "mistral-nemo:latest"]) assert.equal(awayAt({ model }), null, model);
});

test("R-voice-013: the desktop's other writers, nobody at all, and a local choice without a model", () => {
  const by = (desktopWriter) => where({ ...CLAUDE, desktopWriter })[1];
  assert.equal(by({ by: "server", model: "qwen3:8b", origin: "http://10.0.0.5:11434" }), "Summary and Reworded: qwen3:8b at http://10.0.0.5:11434 writes them.");
  assert.equal(by({ by: "none", why: "Short texts are switched off on this desktop." }), "Summary and Reworded: Short texts are switched off on this desktop.");
  assert.match(where({ ...LOCAL, local: null })[1], /no model is chosen/);
});

test("R-voice-013: a voice that is not set up is not said to speak", () => {
  const why = "Read aloud has no voice on this desktop yet. Set it up first.";
  assert.equal(where({ ...CLAUDE, ready: false, why })[0], `Voice: ${why}`);
  assert.equal(where({ ...CLAUDE, ready: false, why, pocketRefusal: "Pocket needs AVX2." })[0], "Voice: Pocket needs AVX2.");
});

test("R-voice-013: with no status, or one of an older desktop, it says only what holds without it", () => {
  for (const s of [null, OLDER]) {
    assert.equal(where(s)[1], "Summary and Reworded: your desktop asks a model to write them.");
    assert.doesNotMatch(all(s), /Anthropic|Haiku|undefined|null/);
  }
  assert.doesNotMatch(all(null), /Alba|Pocket/);
  assert.match(where(OLDER)[0], /Alba/);
  assert.deepEqual(doorOf(OLDER), ["change the voice"]); // An older desktop has no model to choose there.
});

test("R-voice-013: every label the help quotes is drawn by that name", () => {
  const DRAWN = {
    "Listen from here": ["index.ts", 'menuLabel: "Listen from here"'],
    "listen to these": ["index.ts", 'barLabel: "listen to these"'],
    "Listen to the last answer": ["index.ts", 'label: "Listen to the last answer"'],
    "As written": ["words.ts", 'written: "As written"'],
    "Pick lines": ["../../../web/src/core/session/pickUi.tsx", "/> Pick lines</Button>"],
  };
  const quoted = new Set([CLAUDE, LOCAL, OLDER, null].flatMap((s) => [...all(s).matchAll(/"([^"]+)"/g)].map((m) => m[1])));
  assert.deepEqual([...quoted].sort(), Object.keys(DRAWN).sort());
  for (const [label, [file, as]] of Object.entries(DRAWN)) {
    assert.ok(readFileSync(new URL(file, import.meta.url), "utf8").includes(as), `${label} is not drawn in ${file}`);
  }
});

test("a writer's name: Claude's as a person says it, a server's as it is", () => {
  const claude = (model) => modelName({ by: "claude", model });
  assert.equal(claude("haiku"), "Claude Haiku");
  assert.equal(claude("sonnet[1m]"), "Claude Sonnet");
  assert.equal(claude("claude-haiku-4-5-20251001"), "Claude Haiku 4.5");
  assert.equal(claude("us.anthropic.claude-haiku"), "us.anthropic.claude-haiku");
  assert.equal(modelName({ by: "server", model: "gemma4:e4b", origin: "http://localhost:11434" }), "gemma4:e4b");
  assert.equal(modelName({ by: "none", why: "No." }), null);
});
