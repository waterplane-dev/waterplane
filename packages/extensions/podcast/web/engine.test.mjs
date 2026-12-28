import assert from "node:assert/strict";
import test from "node:test";
import { createEngine } from "./engine.ts";
import { watchSounds } from "./oneVoice.ts";
import { createShelf } from "./shelf.ts";
import { createSoundOut } from "./sound.ts";

globalThis.URL.createObjectURL ??= () => "blob:x";
const turn = () => new Promise((r) => setTimeout(r));

/** An audio element as far as the player uses one. */
class FakeAudio {
  paused = true; ended = false; error = null; muted = false; currentTime = 0; playbackRate = 1; log = []; #src = ""; #heard = [];
  set src(v) { this.#src = v; this.currentTime = 0; this.ended = false; this.log.push(`src ${v}`); }
  get src() { return this.#src; }
  addEventListener(name, fn) { this.#heard.push(fn); }
  play() { const was = this.paused; this.paused = false; this.log.push("play"); if (was) this.onplay?.(); this.onloadedmetadata?.(); return Promise.resolve(); }
  pause() { if (this.paused) return; this.paused = true; this.log.push("pause"); this.onpause?.(); this.tellPause(); }
  tellPause() { for (const f of this.#heard) f(); }
  to(s) { this.currentTime = s; this.ontimeupdate?.(); }
  end() { this.paused = true; this.ended = true; this.onpause?.(); this.onended?.(); }
}
const list = ["a", "b"].map((title) => ({ project: "p", aspect: "built", title, ms: 30_000, lines: [{ who: "A", text: "x", ms: 0 }] }));
const episode = { id: "e", title: "E", list };

function rig(bytes = async (id, part) => ({ url: `${id}/${part.title}` })) {
  let state = null;
  const el = new FakeAudio(), asked = [], kept = [], hushed = [], missed = [];
  const engine = createEngine({
    store: { get: () => state, set: (p) => { state = p; } }, sound: createSoundOut(() => el),
    bytes: (id, part) => { asked.push(part.title); return bytes(id, part); }, rate: () => 1.4, keep: (p, lasting) => kept.push([p.at, Math.round(p.ms), lasting]), hush: () => hushed.push(1), missed: () => missed.push(1),
  });
  return { engine, el, asked, kept, hushed, missed, now: () => state };
}

test("one tap plays the whole episode: the element is started in the tap, and each chapter follows with nobody tapping", async () => {
  const r = rig();
  r.engine.tap({ t: "open", episode, from: { index: 0, ms: 12_000 } });
  assert.equal(r.el.log.filter((l) => l === "play").length, 1, "started inside the tap, on silence");
  await turn();
  assert.deepEqual([r.el.src, r.el.currentTime, r.el.playbackRate, r.now().status], ["e/a", 12, 1.4, "playing"]);
  assert.deepEqual(r.asked, ["a", "b"], "the next one is fetched ahead");
  r.el.end();
  await turn();
  assert.deepEqual([r.el.src, r.now().at, r.now().status], ["e/b", 1, "playing"]);
  r.el.end();
  assert.equal(r.now().status, "ended");
});

test("pause and play keep the sound; the place is kept for good when it stops and loosely while it runs", async () => {
  const r = rig();
  r.engine.tap({ t: "open", episode, from: null });
  await turn();
  r.el.to(9);
  assert.deepEqual(r.kept.at(-1), [0, 9000, false]);
  r.engine.tap({ t: "toggle" });
  assert.deepEqual([r.el.paused, r.kept.at(-1)], [true, [0, 9000, true]]);
  r.engine.tap({ t: "toggle" });
  assert.deepEqual([r.el.paused, r.el.src, r.el.currentTime], [false, "e/a", 9]);
  r.engine.tap({ t: "back" });
  assert.equal(r.el.currentTime, 0);
});

test("somebody else pauses it: it stays paused; a headset's play key goes on", async () => {
  const r = rig();
  r.engine.tap({ t: "open", episode, from: null });
  await turn();
  r.el.pause();
  assert.equal(r.now().status, "paused");
  void r.el.play();
  assert.deepEqual([r.now().status, r.el.paused], ["playing", false]);
});

test("a sound that comes after the player was paused or closed is not played", async () => {
  let give;
  const r = rig(() => new Promise((done) => { give = () => done({ url: "late" }); }));
  r.engine.tap({ t: "open", episode, from: null });
  r.engine.tell({ t: "pause" });
  give();
  await turn();
  assert.deepEqual([r.now().status, r.el.src === "late", r.el.paused], ["paused", false, true]);
});

test("a chapter added before the one that is coming: its sound is still played", async () => {
  let give;
  const r = rig((id, part) => new Promise((done) => { give = () => done({ url: `${id}/${part.title}` }); }));
  r.engine.tap({ t: "open", episode, from: { index: 1, ms: 0 } });
  const added = { ...list[0], title: "c", deeper: { of: 0, question: "why" } };
  r.engine.tell({ t: "episode", episode: { ...episode, list: [list[0], added, list[1]] } });
  give();
  await turn();
  assert.deepEqual([r.el.src, r.now().at, r.now().status], ["e/b", 2, "playing"]);
});

test("a chapter that cannot be fetched says why, and play asks again", async () => {
  let fails = true;
  const r = rig(async () => (fails ? { error: "The desktop is away." } : { url: "ok" }));
  r.engine.tap({ t: "open", episode, from: null });
  await turn();
  assert.deepEqual([r.now().status, r.now().why], ["problem", "The desktop is away."]);
  fails = false;
  r.engine.tap({ t: "toggle" });
  await turn();
  assert.equal(r.now().status, "playing");
});

test("a question: silence while they look it up, each line follows the one before, one that comes late is fetched ahead, and the episode is there again", async () => {
  const r = rig(async (id, part) => ({ url: part.clip ? `line ${part.index}` : `${id}/${part.title}` })), line = (i) => ({ index: i, key: `t ${i}`, title: "q", project: "", ms: 1000, lines: [{ who: "A", text: "x", ms: 0 }], talk: "t", clip: true });
  r.engine.tap({ t: "open", episode, from: null }); await turn(); r.el.to(9);
  r.engine.tell({ t: "hold" }); assert.equal(r.el.paused, true);
  const plays = () => r.el.log.filter((l) => l === "play").length, n = plays();
  r.engine.tap({ t: "ask", talk: "t", question: "q", open: null }); await turn();
  assert.deepEqual([plays(), r.now().status, r.el.src === "e/a"], [n + 1, "waiting", false], "started in the tap, on silence");
  r.engine.tell({ t: "talk", talk: "t", parts: [line(0)], whole: false }); await turn(); assert.deepEqual([r.el.src, r.now().status, r.el.playbackRate], ["line 0", "playing", 1.4]);
  r.asked.length = 0; r.engine.tell({ t: "talk", talk: "t", parts: [line(0), line(1)], whole: true }); assert.equal(r.asked.length, 1);
  r.el.end(); await turn(); assert.deepEqual([r.el.src, r.now().status], ["line 1", "playing"]);
  r.el.end(); await turn(); assert.deepEqual([r.el.src, r.now().status, r.now().aside], ["e/a", "playing", null]); assert.ok(r.kept.every(([at]) => at === 0), "the place kept is the episode's");
});

test("a line of an answer that cannot be had any more: the episode goes on, and play is no dead end", async () => {
  const r = rig(async (id, part) => (part.clip ? { error: "gone" } : { url: `${id}/${part.title}` })); r.engine.tap({ t: "open", episode, from: null }); await turn(); r.engine.tap({ t: "ask", talk: "t", question: "q", open: null });
  r.engine.tell({ t: "talk", talk: "t", whole: false, parts: [{ index: 0, key: "t 0", title: "q", project: "", ms: 1000, lines: [], talk: "t", clip: true }] }); await turn(); await turn();
  assert.deepEqual([r.now().aside, r.now().status, r.el.src, r.missed.length], [null, "playing", "e/a", 1]);
});

test("silence that is waited in tells nobody that the sound was stopped or is over", async () => {
  const r = rig(); r.engine.tap({ t: "open", episode, from: null }); await turn(); r.engine.tap({ t: "ask", talk: "t", question: "q", open: null }); await turn();
  r.el.end(); assert.equal(r.now().status, "waiting"); r.engine.tap({ t: "close" }); assert.equal(r.now(), null);
});

test("two voices never at once: another sound stops this one, and this one quiets the other; a muted film is no sound", async () => {
  const proto = { play: FakeAudio.prototype.play }, mine = new FakeAudio(), other = new FakeAudio(), film = new FakeAudio();
  film.muted = true;
  let told = 0;
  const real = proto.play, v = watchSounds(proto, () => mine, () => { told++; });
  await proto.play.call(mine);
  await proto.play.call(film);
  assert.equal(told, 0);
  await proto.play.call(other);
  assert.equal(told, 1);
  other.tellPause(); // the late word of a sentence that was replaced by the next one
  v.hush();
  assert.deepEqual([other.paused, mine.paused, film.paused], [true, false, false]);
  v.off();
  assert.equal(proto.play, real);
});

test("a chapter is fetched once, a failure is not kept, and the oldest go when there are too many", async () => {
  let n = 0;
  const freed = [], shelf = createShelf({ url: () => `u${++n}`, free: (u) => freed.push(u), max: 25 });
  const load = async () => new Blob(["0123456789"]);
  const [a, b] = await Promise.all([shelf.get("a", load), shelf.get("a", load)]);
  assert.deepEqual([a, b, n], [{ url: "u1" }, { url: "u1" }, 1]);
  assert.deepEqual(await shelf.get("x", async () => ({ error: "no" })), { error: "no" });
  assert.equal(shelf.has("x"), false);
  await shelf.get("b", load);
  await shelf.get("a", load); // heard again, so b is now the oldest
  await shelf.get("c", load);
  assert.deepEqual([freed, shelf.has("a"), shelf.has("b")], [["u2"], true, false]);
});
