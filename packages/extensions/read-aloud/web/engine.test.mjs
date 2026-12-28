/** The player with a pretend sound, desktop and clock: what is asked for when, what plays, and what is let go. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { NOT_ENGLISH, createPlayer } from "./engine.ts";
import { MIC_ON } from "./playerLogic.ts";
import { createSoundOut } from "./sound.ts";
import { waitOf } from "./words.ts";

const LINES = ["The first sentence stands here alone.", "The second sentence stands here alone.", "The third sentence stands here alone.", "The fourth sentence stands here alone."];
const turnOf = (text, id = "t1") => ({ id, n: 1, prompt: "", promptLabel: "", toolCount: 0, files: [], sidechains: 0, blocks: [{ kind: "text", text }] });
const SHORT = { sessionId: "s", turn: turnOf(LINES.join(" ")) };
const LONG = { sessionId: "s", turn: turnOf(`${LINES.join(" ").repeat(6)}\n\nShould I push it?`) };
const READY = { ready: true };
const tick = () => new Promise((r) => setTimeout(r, 0));

function rig(over = {}) {
  let r = null, n = 0, on = null, sounds = 0, clock = [];
  const log = [], says = [], rewords = [], told = [], live = new Set(), marks = [], toasts = [], held = [];
  const d = {
    store: { get: () => r, set: (v) => { r = v; } },
    sound: {
      unlock: () => log.push("unlock"),
      start: (url, rate, ends) => { on = { url, ends, n: ++sounds }; log.push(`start ${url} x${rate}`); return on.n; },
      pause: (m) => { if (on?.n === m) log.push(`pause ${on.url}`); },
      resume: (m) => { if (on?.n !== m) return false; log.push(`resume ${on.url}`); return true; },
      setRate: (m, rate) => { if (on?.n === m) log.push(`rate ${rate}`); },
      atMs: () => rig.at,
    },
    say: (text, reading) => new Promise((answer) => says.push({ text, reading, answer })),
    reword: (args) => new Promise((answer) => rewords.push({ ...args, answer })),
    told: () => [...told], agree: (key) => told.push(key), showPlayer: () => log.push("player screen"),
    url: (clip) => { live.add(clip.b64); return clip.b64; },
    free: (url) => live.delete(url),
    voice: () => READY, refreshVoice: async () => READY, openVoice: () => log.push("voice screen"), openWriter: () => log.push("writer setting"), hold: (ask) => held.push(ask),
    mic: () => false, link: () => true, speed: () => 1, mark: (m) => marks.push(m), awake: () => {},
    toast: (text) => toasts.push(text),
    later: (fn, ms) => { const w = { fn, ms }; clock.push(w); return () => { clock = clock.filter((x) => x !== w); }; },
    mintId: () => `r${++n}`,
    ...over,
  };
  const player = createPlayer(d);
  return {
    d, player, log, says, rewords, live, marks, toasts, held,
    get r() { return r; }, get clock() { return clock; },
    async clip(i) { const s = says[i]; s.answer({ ok: true, result: { codec: "m4a", rate: 1, ms: 1000, b64: `${s.reading}:${s.text.slice(4, 9)}` } }); await tick(); },
    async refuse(i, error) { says[i].answer({ ok: false, error }); await tick(); },
    async end() { on.ends.ended(); await tick(); },
    async time() { const due = clock; clock = []; for (const w of due) w.fn(); await tick(); },
  };
}
rig.at = 0;

test("the sound element is unlocked in the tap itself, before anything is waited for", () => {
  const x = rig({ voice: () => null });
  x.player.listen(SHORT);
  assert.deepEqual(x.log, ["unlock"]);
  assert.equal(x.r.status, "preparing");
});

test("R-voice-008: two clips are asked for, the first plays when it comes, and the third is asked for then", async () => {
  const x = rig();
  x.player.listen(SHORT);
  assert.deepEqual(x.says.map((s) => s.text), LINES.slice(0, 2));
  await x.clip(1);
  assert.deepEqual([x.r.status, x.says.length], ["loading", 3]);
  await x.clip(0);
  assert.deepEqual([x.r.status, x.log.at(-1)], ["playing", "start r1:first x1"]);
  await x.end();
  assert.equal(x.log.at(-1), "start r1:secon x1");
});

test("the last answer: the strip waits from the tap on, and what comes too late is dropped without a word", async () => {
  const x = rig(), found = [];
  const last = () => x.player.listenOnce("s", () => new Promise((r) => found.push(r)));
  x.player.listen({ ...SHORT, turn: turnOf(LINES.join(" "), "t0") });
  await x.clip(0);
  last();
  assert.deepEqual([x.log.slice(-2), x.r.status, waitOf(x.r, false)], [["unlock", "pause r1:first"], "preparing", "fetching the last answer…"]);
  found[0]({ ask: SHORT, note: "saved 2h ago" }); await tick();
  assert.deepEqual([x.r.turnId, x.r.status, x.toasts], ["t1", "loading", ["saved 2h ago"]]);
  last();
  x.player.listen({ ...SHORT, turn: turnOf(LINES.join(" "), "t2") });
  found[1]({ ask: SHORT, note: "late" }); await tick();
  assert.equal(x.r.turnId, "t2", "something newer was tapped");
  last();
  x.player.tell({ t: "close" });
  found[2]({ why: "late" }); await tick();
  assert.deepEqual([x.r, x.toasts], [null, ["saved 2h ago"]], "stopped while it was fetched");
});

test("the last answer: nothing to read is said and leaves no strip; paused while it is fetched, it waits for a tap", async () => {
  const none = rig();
  none.player.listenOnce("s", async () => ({ why: "There is none." })); await tick();
  assert.deepEqual([none.r, none.toasts], [null, ["There is none."]]);
  const held = rig();
  held.player.listenOnce("s", async () => ({ ask: SHORT }));
  held.player.toggle(); await tick(); await held.clip(0);
  assert.deepEqual([held.r.status, held.r.segments.length], ["paused", 4]);
  held.player.toggle();
  assert.equal(held.log.at(-1), "start r2:first x1");
  const voiceless = rig({ voice: () => ({ ready: false }) });
  voiceless.player.listenOnce("s", async () => ({ ask: SHORT })); await tick();
  assert.deepEqual([voiceless.r, voiceless.log.at(-1)], [null, "voice screen"]);
});

test("a clip that comes after its reading was replaced never plays and leaves nothing behind", async () => {
  const x = rig();
  x.player.listen(SHORT);
  await x.clip(1);
  x.player.listen({ ...SHORT, turn: turnOf(LINES.join(" "), "t2") });
  await x.clip(0);
  assert.deepEqual([x.r.id, x.r.status, x.r.held.length, x.live.size], ["r2", "loading", 0, 0]);
  assert.ok(!x.log.some((l) => l.startsWith("start")));
});

test("close stops the sound and gives every clip back, also one still on its way", async () => {
  const x = rig();
  x.player.listen(SHORT);
  await x.clip(0);
  x.player.tell({ t: "close" });
  await x.clip(1);
  assert.deepEqual([x.r, x.live.size, x.log.at(-1), x.marks.at(-1)], [null, 0, "pause r1:first", null]);
});

test("pause and play go on in the middle of a sentence; back within its first moments goes one back", async () => {
  const x = rig();
  x.player.listen(SHORT);
  await x.clip(0); await x.clip(1); await x.end();
  x.player.toggle(); x.player.toggle();
  assert.deepEqual(x.log.slice(-2), ["pause r1:secon", "resume r1:secon"]);
  rig.at = 4000; x.player.back(); rig.at = 0;
  assert.equal(x.log.at(-1), "start r1:secon x1");
  x.player.back();
  assert.equal(x.log.at(-1), "start r1:first x1");
});

test("after another clip had the element, play starts the sentence again", async () => {
  const x = rig();
  x.player.listen(SHORT);
  await x.clip(0);
  x.player.tell({ t: "pause" });
  x.d.sound.start("sample", 1, { ended() {}, failed() {} });
  x.player.toggle();
  assert.equal(x.log.at(-1), "start r1:first x1");
});

test("the pause a paragraph leaves is waited for, shorter at a higher speed, and dropped by a pause", async () => {
  const x = rig({ speed: () => 2 });
  x.player.listen({ sessionId: "s", turn: turnOf(LINES.join("\n\n")) });
  await x.clip(0); await x.clip(1); await x.end();
  const starts = () => x.log.filter((l) => l.startsWith("start")).length;
  assert.deepEqual([x.r.index, x.clock.map((w) => w.ms), starts()], [1, [200], 1]);
  x.player.toggle();
  assert.equal(x.clock.length, 0);
  x.player.toggle();
  assert.equal(x.log.at(-1), "start r1:secon x2");
});

test("R-voice-012: another speed is heard in the sentence on now, and the next one starts with it", async () => {
  let rate = 1;
  const x = rig({ speed: () => rate });
  x.player.listen(SHORT);
  await x.clip(0); await x.clip(1);
  rate = 1.5;
  x.player.speedChanged();
  assert.equal(x.log.at(-1), "rate 1.5");
  await x.end();
  assert.equal(x.log.at(-1), "start r1:secon x1.5");
});

test("a refusal pauses with the desktop's sentence; a dropped ask is never shown and is asked again", async () => {
  const x = rig();
  x.player.listen(SHORT);
  await x.refuse(0, "superseded");
  assert.deepEqual([x.r.status, x.r.why, x.says.length], ["loading", null, 2]);
  await x.time();
  assert.deepEqual([x.says.length, x.says[2].text], [3, LINES[0]]);
  await x.refuse(2, "Something on this desktop got in the way. Try again.");
  assert.deepEqual([x.r.status, x.r.why], ["paused", "Something on this desktop got in the way. Try again."]);
  x.player.toggle();
  assert.equal(x.says.at(-1).text, LINES[0]);
});

test("with the link down nothing is asked or refused; it goes on by itself when the link is back", async () => {
  let up = true;
  const x = rig({ link: () => up });
  x.player.listen(SHORT);
  up = false;
  x.player.tell({ t: "link", up });
  await x.refuse(0, "no connection — the desktop can't be asked from here");
  await x.refuse(1, "no connection — the desktop can't be asked from here");
  assert.deepEqual([x.r.status, x.r.why, x.says.length], ["loading", null, 2]);
  up = true;
  x.player.tell({ t: "link", up });
  assert.equal(x.says.length, 4);
  await x.clip(2);
  assert.equal(x.r.status, "playing");
});

test("R-voice-009: a long answer is bought as a summary, with its question kept back and read after it", async () => {
  const x = rig();
  x.player.listen(LONG);
  assert.deepEqual([x.r.mode, x.r.status, x.rewords[0].mode, x.rewords[0].question], ["gist", "preparing", "gist", "Should I push it?"]);
  x.rewords[0].answer({ ok: true, result: { text: "It works. Nothing else is open now.", ms: 1 } });
  await tick();
  assert.deepEqual([x.r.segments.at(-1).show, x.r.question], ["Should I push it?", x.r.segments.length - 1]);
});

test("each rewording is bought once for the same words, also when it was left while still on its way", async () => {
  const x = rig();
  x.player.listen(LONG);
  x.player.pick("written");
  assert.equal(x.r.status, "loading");
  x.rewords[0].answer({ ok: true, result: { text: "It works.", ms: 1 } });
  await tick();
  assert.equal(x.r.mode, "written", "a late summary does not replace what was chosen since");
  x.player.pick("gist"); await tick();
  assert.deepEqual([x.rewords.length, x.r.segments[0].show], [1, "It works."]);
  x.player.listen(LONG); await tick();
  assert.equal(x.rewords.length, 1);
  x.player.pick("reworded");
  assert.deepEqual([x.rewords.length, x.rewords[1].mode], [2, "reworded"]);
});

test("R-voice-017: before the first summary the player says who writes it; a yes asks again with that, and only once", async () => {
  const x = rig(), haiku = { by: "claude", model: "haiku" };
  x.player.listen(LONG);
  assert.deepEqual([x.rewords[0].sessionId, x.rewords[0].told], [LONG.sessionId, []]);
  x.rewords[0].answer({ ok: true, result: { tell: haiku } }); await tick();
  assert.deepEqual([x.r.status, x.r.tell, x.r.offers, x.log.at(-1)], ["problem", haiku, ["agree", "written", "writer"], "player screen"]);
  x.player.take("writer");
  assert.deepEqual([x.log.at(-1), x.r.status, x.rewords.length], ["writer setting", "problem", 1], "a look at the settings agrees to nothing");
  x.player.take("agree");
  assert.deepEqual([x.rewords.length, x.rewords[1].told, x.r.mode, x.r.tell], [2, ["claude haiku"], "gist", null]);
  x.rewords[1].answer({ ok: true, result: { text: "It works.", ms: 1, by: haiku, calls: 1 } }); await tick();
  assert.deepEqual([x.r.segments[0].show, x.r.by], ["It works.", { who: haiku, calls: 1 }]);
});

test("R-voice-017: another writer chosen while the notice is up: it names the new one, and only that one can be agreed to", async () => {
  const x = rig(), gemma = { by: "server", model: "gemma4:e4b", origin: "http://127.0.0.1:11434" };
  x.player.listen(LONG);
  x.rewords[0].answer({ ok: true, result: { tell: { by: "claude", model: "haiku" } } }); await tick();
  x.player.writerChanged();
  assert.deepEqual([x.r.tell, x.r.offers.includes("agree"), x.rewords[1].told], [null, false, []], "nothing to agree to until the desktop has said who");
  x.player.writerChanged();
  x.rewords[2].answer({ ok: true, result: { tell: gemma } }); await tick();
  x.rewords[1].answer({ ok: true, result: { tell: { by: "claude", model: "haiku" } } }); await tick();
  assert.deepEqual([x.r.tell, x.r.offers], [gemma, ["agree", "written", "writer"]], "the last choice, whichever answer comes first");
  x.player.take("agree");
  assert.deepEqual(x.rewords[3].told, [gemma.origin], "no yes to the one that was not chosen");
  x.rewords[3].answer({ ok: true, result: { text: "It works.", ms: 1, by: gemma, calls: 1 } }); await tick();
  x.player.writerChanged();
  assert.equal(x.rewords.length, 4, "a summary that is there stays, and none is asked for");
});

test("R-voice-017: as written needs no yes, and gives none", async () => {
  const x = rig();
  x.player.listen(LONG);
  x.rewords[0].answer({ ok: true, result: { tell: { by: "claude", model: "haiku" } } }); await tick();
  x.player.take("written");
  assert.deepEqual([x.r.mode, x.r.tell], ["written", null]);
  x.player.pick("gist");
  assert.deepEqual([x.rewords.length, x.rewords[1].told], [2, []]);
});

test("R-voice-017: told, but left meanwhile: the player's screen does not come up by itself", async () => {
  const x = rig();
  x.player.listen(LONG);
  x.player.pick("written");
  x.rewords[0].answer({ ok: true, result: { tell: { by: "claude", model: "haiku" } } }); await tick();
  assert.deepEqual([x.r.mode, x.r.status, x.log.includes("player screen")], ["written", "loading", false]);
});

test("R-voice-017: an assistant that cannot write: its reason, the setting, and as written", async () => {
  const x = rig();
  x.player.listen(LONG);
  x.rewords[0].answer({ ok: true, result: { tell: { by: "none", why: "OpenCode cannot be asked a question outside its session." } } }); await tick();
  assert.match(x.r.why, /^OpenCode cannot .* Choose who writes/);
  assert.deepEqual([x.r.offers, x.r.tell], [["writer", "written"], null]);
});

test("a refused summary says why and leaves two ways on", async () => {
  const x = rig();
  x.player.listen(LONG);
  x.rewords[0].answer({ ok: false, error: "The limit is reached." }); await tick();
  assert.deepEqual([x.r.status, x.r.why, x.r.offers], ["problem", "The limit is reached.", ["written", "again"]]);
  x.player.take("again");
  assert.deepEqual([x.rewords.length, x.r.mode], [2, "gist"]);
  x.player.take("written");
  assert.deepEqual([x.r.mode, x.r.status], ["written", "loading"]);
});

test("a summary the link lost: said in the player's own words, asked again first or read as written", async () => {
  // Word for word what `packages/web/src/core/pluginCall.ts` says.
  for (const core of ["the link dropped before read-aloud answered — it may have run; look before trying again", "no connection — the desktop can't be asked from here",
    "read-aloud did not answer within 120 s", "could not reach the desktop: closed"]) {
    const x = rig();
    x.player.listen(LONG);
    x.rewords[0].answer({ ok: false, error: core }); await tick();
    assert.deepEqual([x.r.status, x.r.why, x.r.offers], ["problem", "The desktop did not answer, so there is no summary yet.", ["again", "written"]]);
    x.player.take("again");
    assert.deepEqual([x.rewords.length, x.r.status], [2, "preparing"]);
  }
  const y = rig();
  y.player.listen(SHORT);
  await y.refuse(0, "read-aloud did not answer within 120 s");
  assert.match(y.r.why, /^The desktop did not answer, so this sentence has no sound yet/);
});

test("words that are not English: said first, read on the person's word, and a chosen summary needs no such word", async () => {
  const german = { sessionId: "s", turn: turnOf("Der Fehler ist jetzt behoben und die Tests sind grün. Das war nicht die Datei, die ich zuerst im Auge hatte, und es ist noch nicht auf dem Telefon.") };
  const x = rig();
  x.player.listen(german);
  assert.deepEqual([x.r.status, x.r.why, x.r.offers], ["problem", NOT_ENGLISH, ["anyway"]]);
  x.player.pick("gist");
  assert.deepEqual([x.rewords[0].mode, x.rewords[0].question], ["gist", null]);
  x.player.pick("written");
  assert.equal(x.r.why, NOT_ENGLISH);
  x.player.take("anyway");
  assert.deepEqual([x.r.status, x.says.length], ["loading", 2]);
});

test("too long for a model call: said, and nothing is asked", () => {
  const x = rig();
  x.player.listen({ sessionId: "s", turn: turnOf(`${LINES[0]} `.repeat(1200)) });
  assert.deepEqual([x.r.status, x.r.offers, x.rewords.length], ["problem", ["written"], 0]);
});

test("no voice yet: the voice screen opens and nothing is started, known before or asked now", async () => {
  const known = rig({ voice: () => ({ ready: false }) });
  known.player.listen(SHORT);
  assert.deepEqual([known.log, known.r], [["unlock", "voice screen"], null]);
  const asked = rig({ voice: () => null, refreshVoice: async () => ({ ready: false }) });
  asked.player.listen(SHORT); await tick();
  assert.deepEqual([asked.log, asked.r, asked.says.length], [["unlock", "voice screen"], null, 0]);
  assert.deepEqual([known.held.at(-1), asked.held.at(-1)], [SHORT, SHORT], "kept for the voice screen to offer");
});

test("an ask kept for the voice screen is forgotten when anything is read, or fetched to be read", () => {
  let ready = false;
  const x = rig({ voice: () => ({ ready }) }), other = { ...SHORT, turn: turnOf(LINES[0], "t2") };
  x.player.listen(SHORT);
  ready = true;
  x.player.listen(other);
  assert.deepEqual(x.held, [SHORT, null]);
  x.player.listenOnce("s", () => new Promise(() => {}));
  assert.deepEqual(x.held, [SHORT, null, null]);
});

test("R-voice-012: a microphone pauses and nothing goes on by itself when it closes; started with it open, it says why", async () => {
  const x = rig();
  x.player.listen(SHORT); await x.clip(0);
  x.player.tell({ t: "mic", open: true });
  assert.deepEqual([x.r.status, x.log.at(-1)], ["paused", "pause r1:first"]);
  x.player.tell({ t: "mic", open: false });
  await x.clip(1);
  assert.deepEqual([x.r.status, x.log.at(-1)], ["paused", "pause r1:first"]);
  const y = rig({ mic: () => true });
  y.player.listen(SHORT);
  assert.deepEqual([y.r.status, y.r.why, y.says.length], ["paused", MIC_ON, 0]);
});

test("the reader's mark follows the words as they are written, and only those", async () => {
  const x = rig();
  x.player.listen(SHORT);
  assert.deepEqual(x.marks.at(-1), { sessionId: "s", turnId: "t1", block: 0, l0: 1, l1: 1 });
  x.player.pick("gist");
  assert.equal(x.marks.at(-1), null);
});

test("the system pauses the sound: the reading is paused, the screen is let go, and one tap goes on", async () => {
  const a = { paused: true, ended: false, src: "", currentTime: 0, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; } };
  const screen = [];
  const x = rig({ sound: createSoundOut(() => a), awake: (on) => screen.push(on) });
  x.player.listen(SHORT);
  await x.clip(0);
  assert.deepEqual([x.r.status, a.paused, screen.at(-1)], ["playing", false, true]);
  a.pause(); a.onpause();
  assert.deepEqual([x.r.status, screen.at(-1)], ["paused", false]);
  x.player.toggle();
  assert.deepEqual([x.r.status, a.paused, screen.at(-1)], ["playing", false, true]);
});

/** An `<audio>` element that answers a headset's one key the way a browser does, with nobody asking the page. */
function element() {
  let src = "";
  return {
    paused: true, ended: false, error: null, currentTime: 0,
    get src() { return src; }, set src(v) { src = v; this.paused = true; this.ended = false; },
    play() { this.paused = false; this.ended = false; this.onplay?.(); return Promise.resolve(); },
    pause() { if (this.paused) return; this.paused = true; this.onpause?.(); },
    runOut() { this.paused = true; this.ended = true; this.onpause?.(); this.onended?.(); },
    key() { if (this.paused) void this.play(); else this.pause(); },
  };
}

test("a headset's key is the strip's play and pause, and never starts a sound the reading does not ask for", async () => {
  const a = element(), x = rig({ sound: createSoundOut(() => a) });
  const now = () => [x.r.status, a.paused ? null : a.src];
  x.player.listen(SHORT);
  await x.clip(0); await x.clip(1);
  a.key();
  assert.deepEqual(now(), ["paused", null]);
  a.key();
  assert.deepEqual(now(), ["playing", "r1:first"]);
  a.runOut();
  assert.deepEqual(now(), ["playing", "r1:secon"], "the reading moves on");
  // Paused and moved on by the strip's keys: the element still holds the sentence before.
  x.player.toggle();
  x.player.back();
  a.key();
  assert.deepEqual(now(), ["playing", "r1:first"]);
  // The next one is not here yet, and the element is at the end of the one before.
  a.runOut(); a.runOut();
  assert.equal(x.r.status, "loading");
  a.key(); a.key();
  assert.deepEqual(now(), ["loading", null]);
  await x.clip(2);
  assert.deepEqual(now(), ["playing", "r1:third"]);
  x.player.tell({ t: "mic", open: true });
  a.key();
  assert.deepEqual([...now(), x.r.why], ["paused", null, MIC_ON]);
  x.player.tell({ t: "close" });
  a.key();
  assert.deepEqual([x.r, a.paused], [null, true]);
});
