/** Who writes the summaries: what each choice says, which models a row is drawn for, and what a look at a server leaves. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LOCAL_URL, DEFAULT_SERVER } from "../../shared/wire.mts";
import {
  FIRST_MODELS, NO_PICK, addressShown, afterChoice, canChooseWriter, desktopChoice, emptyLine, leftPick, listView, localChoice, looked, lookedThere,
  looking, lookingThere, measuredLine, modelRows, pickedWriter, typeAddress, untilLine, writerLine, writerNow,
} from "./writerLogic.ts";

const CLAUDE = {
  engine: "pocket", voice: "alba", server: DEFAULT_SERVER, ready: true, why: null, pocketRefusal: null,
  pocketInstalled: true, voicesInstalled: ["alba"], needBytes: 0, diskBytes: 240e6, setup: { state: "idle" },
  writer: "desktop", local: null, desktopWriter: { by: "claude", model: "haiku" },
};
const OTHER_URL = "http://localhost:1234/v1";
const LOCAL = { ...CLAUDE, writer: "local", local: { url: DEFAULT_LOCAL_URL, model: "gemma4:e4b" } };
const { writer: _w, local: _l, desktopWriter: _d, ...OLDER } = CLAUDE;

const MODELS = [{ id: "gemma4:e4b", bytes: 9_608_350_718 }, { id: "llama3.1:8b", bytes: 4_920_753_328 }, { id: "own-model", bytes: null }];
const listed = (models = MODELS, url = DEFAULT_LOCAL_URL) => ({ ok: true, result: { url, models } });
const refused = { ok: false, error: "No model server answers there." };
/** The state after one look that was answered so. */
const after = (r, p = NO_PICK) => { const l = looking(p); return looked(l, l.look, r); };
const ids = (s, p, all = false) => modelRows(s, p, all).rows.map((m) => m.id);

test("R-voice-014: the desktop's own choice says who that is and where the words go", () => {
  assert.deepEqual(desktopChoice({ by: "claude", model: "haiku" }), { label: "Always Claude Haiku", note: "For every session, also one on a local model. The answer's text goes to Anthropic, through your desktop's Claude login.", warn: false });
  assert.equal(desktopChoice({ by: "claude", model: "claude-haiku-5-5" }).label, "Always Claude Haiku 5.5");
  assert.deepEqual(desktopChoice({ by: "server", model: "qwen3:8b", origin: "http://10.0.0.5:11434" }), { label: "Always qwen3:8b on http://10.0.0.5:11434", note: "The answer's text goes to http://10.0.0.5:11434.", warn: false });
  const none = desktopChoice({ by: "none", why: "The desktop's settings name no model." });
  assert.deepEqual([none.note, none.warn], ["The desktop's settings name no model.", true]);
});

test("R-voice-014: a model that Ollama runs on its own servers is never said to stay on the desktop", () => {
  assert.deepEqual(localChoice(LOCAL), { label: "Always a model on this desktop", note: "Nothing leaves this desktop. It costs nothing.", warn: false });
  const cloud = { ...LOCAL, local: { url: DEFAULT_LOCAL_URL, model: "glm-4.6:cloud" } };
  assert.match(localChoice(cloud).note, /leaves this desktop/);
  assert.equal(localChoice(cloud).warn, true);
  // Chosen once and not writing now: the choice is about models on this desktop again.
  assert.equal(localChoice({ ...cloud, writer: "desktop" }).warn, false);
  assert.match(desktopChoice({ by: "server", model: "gpt-oss:120b-cloud", origin: "http://localhost:11434" }).note, /Ollama's own servers/);
  assert.equal(modelRows(LOCAL, after(listed([{ id: "glm-4.6:cloud", bytes: null }])), true).rows.at(-1).note, "runs on Ollama's own servers, not on this desktop");
  // Under a name of a person's own, only the server's word tells.
  const mine = { model: "my-writer", runsAt: "https://ollama.com" };
  assert.deepEqual(localChoice({ ...LOCAL, local: { url: DEFAULT_LOCAL_URL, ...mine } }), { label: "Always a model on this desktop", note: "my-writer runs on Ollama's own servers, so the answer's text leaves this desktop.", warn: true });
  assert.match(desktopChoice({ by: "server", origin: "http://localhost:11434", ...mine }).note, /Ollama's own servers/);
  assert.equal(modelRows(LOCAL, after(listed([{ id: "my-writer", bytes: null, runsAt: mine.runsAt }])), true).rows.at(-1).note, "runs on Ollama's own servers, not on this desktop");
  assert.match(localChoice({ ...LOCAL, local: { ...LOCAL.local, unasked: true } }).note, /has not said yet/);
  // Another company's gateway may use the word too.
  assert.equal(desktopChoice({ by: "server", model: "kimi-cloud", origin: "https://gw.example.com" }).note, "The answer's text goes to https://gw.example.com.");
});

test("R-voice-014: an older desktop offers no choice and says nothing about one", () => {
  assert.deepEqual([canChooseWriter(CLAUDE), canChooseWriter(LOCAL), canChooseWriter(OLDER)], [true, true, false]);
  assert.equal(canChooseWriter({ ...CLAUDE, writer: "somebody" }), false);
  assert.equal(writerLine(OLDER), "");
});

test("R-voice-014: the row in Settings names who writes, or says that nobody does", () => {
  assert.equal(writerLine(CLAUDE), "Summaries by Claude Haiku.");
  assert.equal(writerLine(LOCAL), "Summaries by gemma4:e4b.");
  assert.equal(writerLine({ ...CLAUDE, writer: "session" }), "Summaries by the same service as the session.");
  for (const s of [{ ...LOCAL, local: null }, { ...CLAUDE, desktopWriter: { by: "none", why: "No." } }]) {
    assert.equal(writerNow(s), null);
    assert.equal(writerLine(s), "No model writes summaries yet.");
  }
});

test("R-voice-014: picked with no model chosen, it stays unsaved: the old writer is named until a model is tapped", () => {
  const open = { ...after(listed()), open: true };
  assert.equal(pickedWriter(CLAUDE, NO_PICK), "desktop");
  assert.equal(pickedWriter(CLAUDE, open), "local");
  assert.equal(modelRows(CLAUDE, open, false).chosen, null);
  assert.deepEqual(untilLine(CLAUDE, open), { text: "Claude Haiku writes until you choose a model here.", warn: false });
  assert.deepEqual(untilLine({ ...LOCAL, local: null }, open), { text: "No summary is written until you choose a model here.", warn: true });
  assert.equal(untilLine(LOCAL, open), null);
});

test("R-voice-014: a choice made here or on another phone closes what was only picked; any other status does not", () => {
  const open = { ...NO_PICK, open: true, refused: "No.", at: OTHER_URL };
  assert.equal(afterChoice(open, CLAUDE, { ...CLAUDE, voice: "anna" }), open);
  assert.equal(afterChoice(open, null, CLAUDE), open);
  for (const [a, b] of [[CLAUDE, LOCAL], [LOCAL, CLAUDE], [LOCAL, { ...LOCAL, local: { ...LOCAL.local, model: "own-model" } }], [LOCAL, { ...LOCAL, local: { ...LOCAL.local, url: OTHER_URL } }]]) {
    assert.deepEqual(afterChoice(open, a, b), { ...open, open: false, refused: null, at: null });
  }
});

test("R-voice-014: each model is a row with its size where the server says it, and the chosen one is marked", () => {
  const { rows, chosen, more } = modelRows(LOCAL, after(listed()), false);
  assert.deepEqual(rows, [{ id: "gemma4:e4b", note: "9.6 GB" }, { id: "llama3.1:8b", note: "4.9 GB" }, { id: "own-model", note: null }]);
  assert.deepEqual([chosen, more], ["gemma4:e4b", 0]);
  assert.equal(modelRows(LOCAL, after(listed([{ id: "tiny", bytes: 1200 }])), false).rows[1].note, "0.1 GB");
});

test("R-voice-014: a chosen model that its server no longer has is still shown, and says so", () => {
  const gone = { ...LOCAL, local: { url: DEFAULT_LOCAL_URL, model: "phi9" } };
  assert.deepEqual(modelRows(gone, after(listed()), false).rows[0], { id: "phi9", note: "not on this server any more" });
  // Not asked yet, or no answer: nobody knows whether it is there.
  assert.deepEqual(modelRows(gone, NO_PICK, false).rows, [{ id: "phi9", note: null }]);
  assert.deepEqual(modelRows(gone, after(refused), false).rows, [{ id: "phi9", note: null }]);
});

test("R-voice-014: another server's list marks nothing and says who writes meanwhile", () => {
  const there = after(listed(MODELS, OTHER_URL));
  assert.deepEqual([modelRows(LOCAL, there, false).chosen, ids(LOCAL, there)], [null, MODELS.map((m) => m.id)]);
  assert.equal(untilLine(LOCAL, there).text, `gemma4:e4b at ${DEFAULT_LOCAL_URL} writes until you choose a model here.`);
});

test("a long list starts short, keeps its order, and never hides the chosen model", () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, bytes: null }));
  const s = { ...LOCAL, local: { url: DEFAULT_LOCAL_URL, model: "m8" } }, p = after(listed(many));
  assert.deepEqual(ids(s, p), [...many.slice(0, FIRST_MODELS).map((m) => m.id), "m8"]);
  assert.equal(modelRows(s, p, false).more, 3);
  assert.deepEqual([ids(s, p, true).length, modelRows(s, p, true).more], [10, 0]);
});

test("R-voice-014: asking, no answer, no models, no link and a list are five different things", () => {
  assert.equal(listView(NO_PICK, true), "asking");
  assert.equal(listView(NO_PICK, false), "offline");
  const failed = after(refused);
  assert.deepEqual([listView(failed, true), failed.why], ["failed", "No model server answers there."]);
  assert.equal(listView(looking(failed), true), "asking", "a tap on look again shows");
  assert.equal(listView(failed, false), "offline");
  assert.equal(listView(after(listed([])), true), "empty");
  assert.equal(listView(looking(after(listed([]))), true), "asking", "R-ui-149: so does one on an empty list");
  const there = after(listed());
  assert.deepEqual([listView(there, true), listView(there, false), listView(looking(there), true)], ["list", "list", "list"], "a further look does not take the list away");
  assert.match(emptyLine(DEFAULT_LOCAL_URL), /ollama pull gemma4:e4b$/);
  assert.doesNotMatch(emptyLine(OTHER_URL), /Ollama/);
});

test("the answer to an older look is dropped, and so is one that comes after the screen was left", () => {
  const first = looking(NO_PICK), second = looking(first);
  assert.equal(looked(second, first.look, listed()), second);
  assert.deepEqual(looked(second, second.look, listed()).list, listed().result);
  const left = leftPick(second);
  assert.equal(looked(left, second.look, listed()), left);
  assert.equal(lookedThere(leftPick(lookingThere(second)), OTHER_URL, listed()).list, null);
});

test("R-voice-014: another address is kept by finding models there; a wrong one leaves the list as it was", () => {
  const p = after(listed());
  assert.equal(addressShown(CLAUDE, NO_PICK), DEFAULT_LOCAL_URL);
  assert.equal(addressShown({ ...CLAUDE, local: { url: OTHER_URL, model: "x" } }, NO_PICK), OTHER_URL);
  const asked = lookingThere(typeAddress({ ...p, address: { ...p.address, open: true } }, `${OTHER_URL} `));
  const no = lookedThere(asked, OTHER_URL, refused);
  assert.deepEqual([no.address, no.list, no.at], [{ open: true, typed: `${OTHER_URL} `, asking: false, why: "No model server answers there." }, p.list, null]);
  assert.equal(listView(no, true), "list");
  const yes = lookedThere(asked, OTHER_URL, listed([], OTHER_URL));
  assert.deepEqual([yes.address, yes.at, yes.list.url], [NO_PICK.address, OTHER_URL, OTHER_URL]);
  // A look at the old address that still runs does not bring its list back.
  assert.equal(looked(lookedThere(lookingThere(looking(p)), OTHER_URL, listed([], OTHER_URL)), p.look + 1, listed()).list.url, OTHER_URL);
  // Typed on while the desktop looked: the words stay.
  assert.equal(lookedThere(typeAddress(asked, "http://127.0.0.1:99"), OTHER_URL, listed()).address.typed, "http://127.0.0.1:99");
  assert.equal(leftPick(asked).address.typed, `${OTHER_URL} `);
});

test("R-voice-014: the measurement is one sentence with its numbers", () => {
  assert.equal(measuredLine(), "Claude Haiku got something wrong in 5 of 24 test summaries, the best local model (gemma4:e4b) in 13.");
});
