/** The voice screen's rules: which part is shown, what a row offers, and a tap that waits for a download. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { POCKET_VOICES } from "../../shared/voices.mts";
import { DEFAULT_SERVER, SAY_MAX_CHARS } from "../../shared/wire.mts";
import {
  FIRST_VOICES, NO_FORM, SAMPLE, SERVER, WHAT_IT_IS, afterStatus, askFor, becameReady, creditLine, hearButton, leadOf, mb, onCover, onLeave, overWhy,
  progressLine, progressOf, readyLine, rowLine, serverUnsaved, setupButton, setupLine, shownVoices, stillLine, viewOf,
} from "./voiceLogic.ts";

const READY = {
  engine: "pocket", voice: "alba", server: DEFAULT_SERVER, ready: true, why: null, pocketRefusal: null,
  pocketInstalled: true, voicesInstalled: ["alba"], needBytes: 0, diskBytes: 240e6, setup: { state: "idle" },
  writer: "desktop", local: null, desktopWriter: { by: "claude", model: "haiku" },
};
const BARE = { ...READY, ready: false, why: "Read aloud has no voice on this desktop yet. Set it up first.", pocketInstalled: false, voicesInstalled: [], needBytes: 233.2e6, diskBytes: 0 };
const running = (doneBytes, totalBytes, label = "Anna's voice") => ({ state: "running", label, doneBytes, totalBytes });
const failed = { state: "failed", why: "The download stopped." };

test("the top of the screen is one of four things", () => {
  assert.equal(viewOf(BARE), "setup");
  assert.equal(viewOf(READY), "voices");
  assert.equal(viewOf({ ...BARE, pocketRefusal: "Pocket needs AVX2." }), "refused");
  // The server reads, so what Pocket still lacks is not the first thing to say.
  assert.equal(viewOf({ ...BARE, engine: "server", ready: true, pocketRefusal: "Pocket needs AVX2." }), "server");
});

test("sizes are megabytes, and something is never 0 MB", () => {
  assert.equal(mb(233.2e6), "233 MB");
  assert.equal(mb(6_244_152), "6 MB");
  assert.equal(mb(1200), "1 MB");
});

test("progress names what is fetched and never reads as complete while bytes are missing", () => {
  assert.equal(progressOf({ state: "idle" }), null);
  assert.equal(progressOf(failed), null);
  assert.equal(progressLine(progressOf(running(12.9e6, 233.2e6, "the English model"))), "The English model · 12 of 233 MB");
  assert.equal(progressOf(running(6.39e6, 6.4e6)).amount, "5 of 6 MB");
  assert.equal(progressOf(running(0, 0.2e6)).amount, "0 of 1 MB");
  // The first sentence is spoken after the last byte: no number, and the bar is full.
  const p = progressOf(running(233e6, 233e6, "a first sentence, to check that it speaks"));
  assert.equal(progressLine(p), "A first sentence, to check that it speaks");
  assert.equal(p.done, p.total);
});

test("the set-up button carries its size, and a failure stands in the desktop's words with the button again", () => {
  assert.equal(setupButton(BARE), "set up the voice · 233 MB");
  assert.deepEqual(setupLine(BARE), { text: WHAT_IT_IS, warn: false });
  const broken = { ...BARE, setup: failed, needBytes: 14e6 };
  assert.deepEqual(setupLine(broken), { text: "The download stopped.", warn: true });
  assert.equal(setupButton(broken), "set up the voice · 14 MB");
  // All downloaded and not spoken yet: no size, and the reason instead of what this is.
  const mute = { ...BARE, pocketInstalled: true, needBytes: 0, why: "The voice has not spoken on this desktop yet." };
  assert.equal(setupButton(mute), "try the voice");
  assert.deepEqual(setupLine(mute), { text: "The voice has not spoken on this desktop yet.", warn: false });
});

test("ready is said after a set-up that was seen running, not on a look at a desktop that was ready", () => {
  const busy = { ...BARE, setup: running(1, 2) };
  assert.equal(becameReady(busy, READY), true);
  assert.equal(becameReady(null, READY), false);
  assert.equal(becameReady(READY, READY), false);
  assert.equal(becameReady(BARE, READY), false);
  assert.equal(becameReady({ ...READY, setup: running(1, 2) }, READY), false, "a further voice is not a set-up");
  assert.equal(becameReady(busy, { ...READY, engine: "server" }), false);
});

test("one primary button: the set-up, then the answer that was asked for, else the voice that is new, else the server's form", () => {
  assert.deepEqual([leadOf(BARE, false, false), leadOf(BARE, false, true)], ["setup", "setup"]);
  assert.deepEqual([leadOf(READY, true, true), leadOf(READY, true, false), leadOf(READY, false, false)], ["listen", "hear", "server"]);
  assert.equal(leadOf({ ...READY, engine: "server" }, false, true), "listen", "the server was taken instead of Pocket");
  assert.equal(readyLine(true), "The voice is ready.");
  assert.match(readyLine(false), /^The voice is ready\. Tap the headphones/);
});

test("a row offers to be heard, with its size while the voice is not on the desktop", () => {
  assert.deepEqual(hearButton("alba", READY, null), { kind: "hear", text: "hear it" });
  assert.deepEqual(hearButton("anna", READY, null), { kind: "hear", text: "hear it · 8 MB" });
  assert.deepEqual(hearButton(SERVER, { ...READY, engine: "server" }, null), { kind: "hear", text: "hear it" });
});

test("a row says where its own request is, and no other row does", () => {
  const ask = askFor(null, 1, "anna", "hear"), fetching = { ...READY, setup: running(3e6, 8e6) };
  assert.deepEqual(hearButton("anna", READY, ask), { kind: "wait", text: "asking…" });
  assert.deepEqual(hearButton("anna", fetching, { ...ask, at: "fetch" }), { kind: "wait", text: "3 of 8 MB" });
  assert.deepEqual(hearButton("anna", READY, { ...ask, at: "make" }), { kind: "wait", text: "making it…" });
  assert.deepEqual(hearButton("anna", READY, { ...ask, at: "speak" }), { kind: "stop", text: "stop" });
  assert.equal(hearButton("anna", READY, { ...ask, at: "failed", why: "No." }).kind, "hear", "after a failure it can be asked again");
  assert.equal(hearButton("eve", fetching, { ...ask, at: "fetch" }).text, "hear it · 6 MB");
});

test("a second wish for the voice that is being fetched joins it; another voice takes its place", () => {
  const heard = { ...askFor(null, 1, "anna", "hear"), at: "fetch" };
  assert.deepEqual(askFor(heard, 2, "anna", "choose"), { n: 1, who: "anna", choose: true, hear: true, at: "fetch", why: null });
  assert.deepEqual(askFor(heard, 2, "eve", "choose"), { n: 2, who: "eve", choose: true, hear: false, at: "ask", why: null });
  // One that ended is no request to join.
  assert.deepEqual(askFor({ ...heard, at: "failed", why: "No." }, 2, "anna", "choose"), { n: 2, who: "anna", choose: true, hear: false, at: "ask", why: null });
});

test("a request goes on when its own voice is there, waits while anything downloads, and else is over", () => {
  const ask = { ...askFor(null, 1, "anna", "hear"), at: "fetch" };
  const busy = { ...READY, setup: running(1, 2) };
  assert.equal(afterStatus(ask, busy), "wait");
  assert.equal(afterStatus(ask, { ...busy, voicesInstalled: ["alba", "eve"] }), "wait");
  assert.equal(afterStatus(ask, { ...busy, voicesInstalled: ["alba", "anna"] }), "go", "whatever is still downloading behind it");
  assert.equal(afterStatus(ask, READY), "over");
  assert.equal(afterStatus(ask, { ...READY, setup: failed }), "over");
  assert.equal(overWhy({ ...READY, setup: failed }), "The download stopped.");
  assert.match(overWhy(READY), /Tap it again/);
  // Before the desktop answered the tap, an older status (an earlier failure) means nothing for it.
  for (const at of ["ask", "make", "speak", "failed"]) assert.equal(afterStatus({ ...ask, at }, { ...READY, setup: failed }), "none");
  assert.equal(afterStatus(null, READY), "none");
});

test("leaving the screen: nothing speaks afterwards, a chosen voice still becomes the chosen one", () => {
  const ask = { ...askFor(null, 1, "anna", "hear"), at: "fetch" };
  assert.equal(onLeave(ask), null);
  assert.deepEqual(onLeave({ ...ask, choose: true }), { ...ask, choose: true, hear: false });
  assert.equal(onLeave({ ...ask, choose: true, at: "make" }), null);
  assert.equal(onLeave(null), null);
});

test("the help over the screen: only a sample on its way or speaking is dropped", () => {
  for (const at of ["ask", "fetch", "failed"]) { const a = { ...askFor(null, 1, "anna", "hear"), at }; assert.equal(onCover(a), a, at); }
  for (const at of ["make", "speak"]) assert.equal(onCover({ ...askFor(null, 1, "anna", "hear"), at }), null, at);
  assert.equal(onCover(null), null);
});

test("the list starts short, keeps its order, and never hides the chosen, a fetched or an asked-for voice", () => {
  const ids = (s, a, all = false) => shownVoices(s, a, all).map((v) => v.id);
  const table = POCKET_VOICES.map((v) => v.id);
  assert.deepEqual(ids(READY, null), table.slice(0, FIRST_VOICES));
  assert.deepEqual(ids(READY, null, true), table);
  const some = ids({ ...READY, voice: "paul", voicesInstalled: ["alba", "paul", "mary"] }, askFor(null, 1, "vera", "hear"));
  assert.deepEqual(some, [...table.slice(0, FIRST_VOICES), "mary", "paul", "vera"]);
});

test("the server form has something to save when it differs, or when the server is only picked so far", () => {
  const server = { ...READY, engine: "server" };
  assert.equal(serverUnsaved(READY, { ...NO_FORM, open: true }), true);
  assert.equal(serverUnsaved(server, NO_FORM), false);
  assert.equal(serverUnsaved(server, { ...NO_FORM, draft: { ...DEFAULT_SERVER } }), false, "typed back to what is saved");
  for (const k of ["url", "model", "voice"]) assert.equal(serverUnsaved(server, { ...NO_FORM, draft: { ...DEFAULT_SERVER, [k]: "x" } }), true, k);
});

test("a server that is only picked: who reads until it is used stands there", () => {
  const picked = { ...NO_FORM, open: true };
  assert.equal(stillLine(READY, picked), 'Still reading with Alba until you tap "use this server".');
  assert.equal(stillLine(BARE, picked), 'This server does not read yet: tap "use this server".');
  assert.deepEqual([stillLine(READY, NO_FORM), stillLine({ ...READY, engine: "server" }, picked)], [null, null]);
});

test("the credit names Kyutai and whose recording the voice is", () => {
  assert.equal(creditLine("alba"), "Pocket TTS by Kyutai, CC BY 4.0. Alba: Alba MacKenna, CC BY 4.0.");
  assert.equal(creditLine("javert"), "Pocket TTS by Kyutai, CC BY 4.0. Javert: Unmute voice donations, CC0.");
  assert.equal(creditLine("gone"), "Pocket TTS by Kyutai, CC BY 4.0.");
});

test("the row in Settings says the state in a few words", () => {
  assert.equal(rowLine(null, true, null), "Asking the desktop…");
  assert.equal(rowLine(null, false, "no connection"), "No connection to the desktop.");
  assert.equal(rowLine(null, true, "it has no method"), "The desktop did not answer: it has no method");
  assert.equal(rowLine(READY, true, null), "Alba, from Pocket. Summaries by Claude Haiku.");
  assert.equal(rowLine({ ...READY, setup: running(1e6, 8e6) }, true, null), rowLine(READY, true, null), "a further voice does not stop it");
  assert.equal(rowLine({ ...READY, engine: "server" }, true, null), "af_heart, from the speech server on this desktop. Summaries by Claude Haiku.");
  const { writer: _w, local: _l, desktopWriter: _d, ...older } = READY;
  assert.equal(rowLine(older, true, null), "Alba, from Pocket.", "an older desktop does not say who writes");
  assert.equal(rowLine(BARE, true, null), "Not set up yet.");
  assert.equal(rowLine({ ...BARE, setup: running(45e6, 233e6) }, true, null), "Being set up · 45 of 233 MB");
  assert.equal(rowLine({ ...BARE, setup: failed }, true, null), "The set-up did not finish.");
  assert.equal(rowLine({ ...BARE, pocketRefusal: "Pocket needs AVX2." }, true, null), "Pocket needs AVX2.");
});

test("the sample fits one clip", () => { assert.ok(SAMPLE.length <= SAY_MAX_CHARS); });
