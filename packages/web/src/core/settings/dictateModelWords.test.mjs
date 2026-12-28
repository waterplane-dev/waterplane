import test from "node:test";
import assert from "node:assert/strict";
import { PROTOCOL_VERSION } from "@waterplane/shared";
import { createDemoHost } from "../../demo/host/index.ts";
import {
  AUTOMATIC, chosenWords, downloadConfirmLines, downloadedWords, failedWords, modelRows, modelSize, setupProgressWords, usedModel,
} from "./dictateModelWords.ts";

const list = (over = {}) => ({
  engine: "whisper-cli", chosen: null, automatic: true, pinned: null,
  options: [
    { id: "turbo-q8", label: "turbo-q8", bytes: 874188075, installed: true, autoPick: true, note: "Recommended." },
    { id: "ggml-own.bin", label: "own", bytes: null, installed: true, autoPick: false, note: "" },
    { id: "turbo", label: "turbo", bytes: 1624555275, installed: false, autoPick: false, note: "The largest download." },
  ],
  ...over,
});

test("R-voice-015: automatic comes first and names its pick, then every model with its size", () => {
  assert.deepEqual(modelRows(list(), null, null), [
    { key: AUTOMATIC, label: "automatic", note: "The desktop picks: turbo-q8." },
    { key: "turbo-q8", label: "turbo-q8 · 874 MB", note: "Recommended." },
    { key: "ggml-own.bin", label: "own", note: null },
    { key: "turbo", label: "turbo · 1.6 GB", note: "The largest download. Not on the desktop yet. Tap to download it." },
  ]);
});

test("R-voice-015: a tap on a model is kept by the desktop, and the row names the model in use", () => {
  const host = createDemoHost(
    { meta: { id: "t", protocol: PROTOCOL_VERSION, stamp: "s1" }, clock: { start: 1_000 }, state: { bootId: "b", model: { repos: [] } }, script: [] },
    { now: () => 1_000 },
  );
  const call = (method, path, body) => { const r = host.request({ method, path, body }); return { status: r.status, body: JSON.parse(r.body) }; };
  const path = "/api/host/dictate/models";
  const before = call("GET", path).body;
  assert.equal(usedModel(before).label, "turbo-q8");
  const after = call("POST", path, { model: "small" }).body;
  assert.equal(usedModel(after).label, "small");
  assert.equal(call("GET", path).body.chosen, "small");
  assert.equal(call("POST", path, { model: "turbo" }).status, 409, "a model that is not there cannot be chosen");
  assert.equal(call("GET", path).body.chosen, "small");
  assert.equal(call("POST", path, { model: null }).body.automatic, true);
});

test("a list that marks no automatic pick names no model, and neither does a pinned one", () => {
  const plain = list({ options: list().options.map((o) => ({ ...o, autoPick: false })) });
  assert.equal(usedModel(plain), null);
  assert.equal(modelRows(plain, null, null)[0].note, "The desktop picks a model by itself.");
  assert.equal(usedModel(list({ pinned: "WATERPLANE_WHISPER_MODEL is set.", automatic: false })), null);
});

test("a download shows on its own model's line, and a choice being saved on its own", () => {
  const running = { state: "running", model: "turbo", step: "download", bytesDone: 400e6, bytesTotal: 1624555275 };
  assert.equal(modelRows(list(), running, null)[3].note, "The largest download. Downloading the model: 400 MB of 1.6 GB");
  assert.equal(setupProgressWords({ ...running, step: "verify" }), "Checking the download…");
  assert.deepEqual(modelRows(list(), null, "turbo-q8").map((r) => r.note === "Saving…"), [false, true, false, false]);
});

test("the download's question says whether the model in use can change, and never that dictation moves", () => {
  const turbo = list().options[2];
  assert.deepEqual(downloadConfirmLines(list({ chosen: "turbo-q8", automatic: false }), turbo), [
    "Downloads the turbo model (1.6 GB) to the desktop.",
    "Dictation keeps using turbo-q8 until you choose another model here.",
  ]);
  assert.match(downloadConfirmLines(list(), turbo)[1], /on automatic, so the desktop may start using it by itself/);
});

test("a receipt names the model, and warns of the slower first dictation only when the model changes", () => {
  const own = list({ chosen: "ggml-own.bin", automatic: false });
  assert.match(chosenWords(list(), own), /^Dictation uses own\. The first dictation can take a few seconds longer/);
  assert.equal(chosenWords(list(), list({ chosen: "turbo-q8", automatic: false })), "Dictation uses turbo-q8.");
  assert.match(chosenWords(own, list()), /^The desktop picks the dictation model by itself: turbo-q8\. The first/);
});

test("a finished download says whether a tap is still needed; a failed one keeps its reason until the model is there", () => {
  const there = list({ options: list().options.map((o) => ({ ...o, installed: true })) });
  assert.equal(downloadedWords(there, "turbo"), "turbo is on the desktop. Tap it to use it for dictation.");
  assert.equal(downloadedWords(there, "turbo-q8"), "turbo-q8 is on the desktop, and dictation uses it.");
  const failed = { state: "failed", model: "turbo", step: "disk", reason: "The desktop has too little room." };
  assert.equal(failedWords(list(), failed), "turbo was not downloaded. The desktop has too little room.");
  assert.equal(failedWords(there, failed), null);
  assert.equal(failedWords(list(), null), null);
});

test("sizes read as a download page writes them", () => {
  assert.deepEqual([1, 487601967, 999.4e6, 1624555275].map(modelSize), ["1 MB", "488 MB", "999 MB", "1.6 GB"]);
});
