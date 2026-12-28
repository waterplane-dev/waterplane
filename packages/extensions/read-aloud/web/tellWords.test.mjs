/**
 * What is said before the first summary and over a finished one (`tellWords.ts`), and what a yes covers (`toldKey`).
 *
 *     node --test packages/extensions/read-aloud/web/tellWords.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { staysHere, toldKey } from "../shared/writerName.mts";
import { byLine, nobodyWords, tellLines, tellShort } from "./tellWords.ts";

const CLAUDE = { by: "claude", model: "haiku" };
const HERE = { by: "server", model: "gemma4:e4b", origin: "http://127.0.0.1:11434" };
const CLOUD = { ...HERE, model: "glm-4.6:cloud" };
const FAR = { by: "server", model: "qwen3", origin: "https://llm.example.com" };
const said = (w) => Object.fromEntries(tellLines(w).map((l) => [l.lead, l.text]));
const WHO = "Summary and Reworded";

test("R-voice-017: Claude: the text goes to Anthropic, and every new summary is an extra call", () => {
  const s = said(CLAUDE);
  assert.match(s[WHO], /^Claude Haiku writes it\. .* goes to Anthropic, through your desktop's Claude login/);
  assert.match(s.Cost, /every new summary is an extra call that counts toward your Claude usage/);
  assert.match(s["As written"], /no model/);
  assert.match(s.Voice, /your desktop makes the sound/);
});

test("R-voice-017: only a model that runs here is said to keep the text here and to cost nothing", () => {
  assert.match(said(HERE)[WHO], /stays there/); assert.match(said(HERE).Cost, /^nothing\./);
  for (const w of [CLOUD, FAR]) { assert.doesNotMatch(said(w)[WHO], /stays there|on your desktop/); assert.match(said(w).Cost, /may charge/); }
  assert.match(said(CLOUD)[WHO], /Ollama's own servers/); assert.match(said(FAR)[WHO], /https:\/\/llm\.example\.com/);
  assert.deepEqual([CLAUDE, HERE, { ...HERE, origin: "http://localhost:1234" }, CLOUD, FAR, { ...HERE, origin: "http://127.0.0.1.evil.com" }].map(staysHere), [false, true, true, false, false, false]);
});

test("R-voice-017: a model its server passes on is not said to run here, though its name says nothing", () => {
  const mine = { ...HERE, model: "my-writer", runsAt: "https://ollama.com" }, gpu = { ...mine, runsAt: "https://gpu.example.com" };
  assert.match(said(mine)[WHO], /goes to Ollama's own servers/); assert.match(said(gpu)[WHO], /goes to https:\/\/gpu\.example\.com/);
  for (const w of [mine, gpu]) { assert.equal(staysHere(w), false); assert.doesNotMatch(said(w)[WHO], /stays there/); assert.match(said(w).Cost, /may charge/); }
  assert.equal(toldKey(mine), toldKey(CLOUD), "the same place, by whatever name"); assert.equal(new Set([HERE, mine, gpu].map(toldKey)).size, 3);
  assert.match(said({ ...mine, runsAt: "https://notollama.com" })[WHO], /goes to https:\/\/notollama\.com/);
});

test("R-voice-017: a server on another machine may pass the text on, and one yes covers it with that said", () => {
  const box = { by: "server", model: "llama3.1:8b", origin: "http://192.168.1.5:11434" };
  assert.match(said(box)[WHO], /goes to http:\/\/192\.168\.1\.5:11434, which may pass it on/);
  assert.equal(toldKey(box), toldKey({ ...box, model: "glm-4.6:cloud" })); assert.notEqual(toldKey(box), box.origin, "a yes from before that was said does not count");
});

test("R-voice-017: a gateway on this desktop is not a model on it: its text may go on, at a price", () => {
  const w = { by: "server", model: "bedrock-sonnet", origin: "http://127.0.0.1:4000", passesOn: true }, s = said(w);
  assert.match(s[WHO], /a server on your desktop, http:\/\/127\.0\.0\.1:4000, which may pass it on/); assert.match(s.Cost, /may charge/);
  assert.doesNotMatch(byLine(w, 1), /on your desktop/); assert.notEqual(toldKey(w), toldKey({ ...w, passesOn: undefined }));
  // Only at Ollama's own address does the name say "Ollama's servers"; another company's gateway may use the same word.
  assert.match(said({ by: "server", model: "kimi-cloud", origin: "https://gw.example.com" })[WHO], /goes to https:\/\/gw\.example\.com/);
  assert.equal(byLine(CLOUD, 1), "Written by glm-4.6:cloud at Ollama's own servers: one extra call.");
});

test("R-voice-017: Claude Code that is not on the Claude login is not said to be, and is told again", () => {
  assert.match(said({ ...CLAUDE, goes: "key" })[WHO], /to Anthropic, with the API key/); assert.match(said({ ...CLAUDE, goes: "key" }).Cost, /paid for on that API key/);
  const other = said({ ...CLAUDE, goes: "elsewhere" }); assert.doesNotMatch(other[WHO], /Anthropic/); assert.match(other[WHO], /not to your Claude login/); assert.match(other.Cost, /may charge/);
  assert.equal(new Set([CLAUDE, { ...CLAUDE, goes: "key" }, { ...CLAUDE, goes: "elsewhere" }].map(toldKey)).size, 3);
  assert.doesNotMatch(byLine({ ...CLAUDE, goes: "elsewhere" }, 1), /your Claude account/);
});

test("R-voice-017: a yes covers one place, whatever model answers there, and at Claude the model that is paid for", () => {
  assert.equal(toldKey(HERE), toldKey({ ...HERE, model: "another" }));
  assert.equal(new Set([CLAUDE, { ...CLAUDE, model: "sonnet" }, HERE, CLOUD, FAR].map(toldKey)).size, 5);
});

test("over a finished one stands who wrote it and in how many calls", () => {
  assert.equal(byLine(CLAUDE, 1), "Written by Claude Haiku: one extra call on your Claude account.");
  assert.equal(byLine(CLAUDE, 2), "Written by Claude Haiku: 2 extra calls on your Claude account.");
  assert.equal(byLine(HERE, 1), "Written by gemma4:e4b on your desktop.");
  assert.equal(byLine(FAR, 1), "Written by qwen3 at https://llm.example.com: one extra call.");
  assert.match(tellShort(CLAUDE), /Claude Haiku would write it/); assert.match(nobodyWords("No."), /^No\. Choose/);
});
