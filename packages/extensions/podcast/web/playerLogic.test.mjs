import assert from "node:assert/strict";
import test from "node:test";
import { BACK_MS, hasNext, isGoing, keyOf, lineAt, linesOf, msLeft, nextSound, partsOf, placeIn, placeOf, playOrder, soundMs, soundOf, step } from "./playerLogic.ts";

const ch = (title, ms, deeper) => ({ project: "todo-garden", aspect: "built", title, ms, lines: [{ who: "A", text: "one", ms: 0 }, { who: "B", text: "two", ms: 4000 }, { who: "A", text: "three", ms: 9000 }], ...(deeper ? { deeper } : {}) });
const LIST = [ch("a", 60_000), ch("b", 40_000), ch("c", 30_000)];
const ep = (list = LIST, id = "e1") => ({ id, title: "An episode", list });
const run = (s, ...events) => events.reduce(step, s);
const open = (from = null, list = LIST) => step(null, { t: "open", episode: ep(list), from });
const on = (from) => step(open(from), { t: "started" });

test("a chapter asked for stands under the one it belongs to, whatever its number, and is heard after it", () => {
  const list = [...LIST, ch("more on a", 20_000, { of: 0, question: "why?" }), ch("more on more", 20_000, { of: 3, question: "and?" }), ch("lost", 5000, { of: 99, question: "?" })];
  assert.deepEqual(playOrder(list), [0, 3, 4, 1, 2, 5]);
  assert.deepEqual(playOrder([ch("x", 1, { of: 1, question: "" }), ch("y", 1, { of: 0, question: "" })]).sort(), [0, 1], "two that name each other are shown all the same");
  assert.deepEqual(partsOf([LIST[0], { ...LIST[1], ms: null }, LIST[2]]).map((p) => p.index), [0, 2], "a chapter without a sound is passed over");
});

test("open plays from the beginning or from a place; an episode with no sound changes nothing", () => {
  const s = open();
  assert.deepEqual([s.status, s.at, s.ms, s.start], ["loading", 0, 0, 1]);
  assert.deepEqual([open({ index: 1, ms: 5000 }).at, open({ index: 1, ms: 5000 }).ms], [1, 5000]);
  assert.equal(step(s, { t: "open", episode: ep([{ ...LIST[0], ms: null }], "e2"), from: null }), s);
});

test("each chapter goes on into the next by itself, and the last one ends it; play then begins again", () => {
  let s = run(on(), { t: "tick", ms: 59_000 }, { t: "over" });
  assert.deepEqual([s.at, s.ms, s.status, s.start], [1, 0, "loading", 2]);
  s = run(s, { t: "started" }, { t: "over" }, { t: "started" }, { t: "over" });
  assert.deepEqual([s.at, s.status, hasNext(s)], [2, "ended", false]);
  assert.equal(placeOf(s, 1), null, "nothing is kept of an episode that was heard to its end");
  s = step(s, { t: "toggle" });
  assert.deepEqual([s.at, s.ms, s.status], [0, 0, "loading"]);
});

test("pause and play go on in the same sound; paused while it was still coming, play asks for it anew", () => {
  const paused = run(on(), { t: "tick", ms: 7000 }, { t: "toggle" });
  assert.deepEqual([paused.status, paused.loaded, paused.ms], ["paused", true, 7000]);
  const again = step(paused, { t: "toggle" });
  assert.deepEqual([again.status, again.start], ["playing", paused.start]);
  const early = run(open(), { t: "pause" });
  assert.equal(early.loaded, false);
  assert.deepEqual([step(early, { t: "play" }).status, step(early, { t: "play" }).start], ["loading", 2]);
  assert.equal(step(paused, { t: "pause" }), paused);
});

test("the quiet before a chapter is for one that follows by itself: a tap, next and previous begin with its words", () => {
  const list = LIST.map((c, i) => ({ ...c, lines: c.lines.map((l, k) => ({ ...l, ms: (i ? 1500 : 0) + k * 1000 })) })), s = on(null) && step(open(null, list), { t: "started" });
  const at = (x) => [x.at, x.ms];
  assert.deepEqual(at(step(s, { t: "over" })), [1, 0]); assert.deepEqual(at(step(s, { t: "step", by: 1 })), [1, 1500]);
  const index = list.indexOf(list.find((c) => c.lines[0].ms === 1500 && c.ms)); assert.equal(step(s, { t: "go", index, ms: 0 }).ms, 1500); assert.equal(step(s, { t: "go", index, ms: 5000 }).ms, 5000);
  assert.equal(open({ index, ms: 0 }, list).ms, 1500);
});

test("15 seconds back stays in the sound, or goes over into the end of the chapter before", () => {
  const s = run(on({ index: 1, ms: 0 }), { t: "tick", ms: 20_000 }, { t: "back" });
  assert.deepEqual([s.at, s.ms, s.seek, s.status], [1, 5000, 1, "playing"]);
  const over = step(s, { t: "back" });
  assert.deepEqual([over.at, over.ms, over.status], [0, 60_000 + 5000 - BACK_MS, "loading"]);
  assert.deepEqual([step(on(), { t: "back" }).at, step(on(), { t: "back" }).ms], [0, 0]);
});

test("previous is this chapter again, or the one before when it has only begun; paused stays paused", () => {
  const s = run(on({ index: 1, ms: 0 }), { t: "tick", ms: 10_000 });
  assert.deepEqual([step(s, { t: "step", by: -1 }).at, step(s, { t: "step", by: -1 }).ms], [1, 0]);
  assert.equal(run(s, { t: "step", by: -1 }, { t: "step", by: -1 }).at, 0);
  const still = run(s, { t: "pause" }, { t: "step", by: 1 });
  assert.deepEqual([still.at, still.status, still.loaded, still.start], [2, "paused", false, s.start]);
  assert.equal(step(still, { t: "step", by: 1 }), still, "there is none after the last");
});

test("a tap on a chapter plays it, also from paused; a line in the chapter that is on is a jump in the same sound", () => {
  const s = run(on(), { t: "pause" }, { t: "go", index: 2, ms: 0 });
  assert.deepEqual([s.at, s.status], [2, "loading"]);
  const jump = step(on(), { t: "go", index: 0, ms: 9000 });
  assert.deepEqual([jump.status, jump.seek, jump.start], ["playing", 1, 1]);
});

test("a chapter added while it plays: the one that is on goes on, and what was asked about it comes next", () => {
  const s = run(on({ index: 1, ms: 0 }), { t: "tick", ms: 3000 }, { t: "episode", episode: ep([LIST[0], LIST[1], ch("more on b", 9000, { of: 1, question: "q" }), LIST[2]]) });
  assert.deepEqual([s.at, s.ms, s.status, s.parts.length], [1, 3000, "playing", 4]);
  assert.equal(run(s, { t: "over" }).parts[2].title, "more on b");
  assert.equal(step(s, { t: "episode", episode: ep(LIST, "another") }), s);
});

test("an episode heard while it is still being spoken: the next chapter that comes is where it goes on, by a tap", () => {
  const silent = [LIST[0], { ...LIST[1], ms: null }], s = run(on(null), { t: "episode", episode: ep(silent) }, { t: "over" });
  assert.equal(s.status, "ended");
  const more = step(s, { t: "episode", episode: ep([LIST[0], LIST[1]]) });
  assert.deepEqual([more.status, more.at, more.ms, more.start], ["paused", 1, 0, s.start]);
  assert.equal(keyOf(silent[1]), keyOf(LIST[1]), "a chapter keeps its name when it gets a sound");
});

test("a failure keeps the place and play tries again; closed is nothing", () => {
  const s = run(on(), { t: "tick", ms: 8000 }, { t: "fail", why: "gone" });
  assert.deepEqual([s.status, s.why, s.ms], ["problem", "gone", 8000]);
  assert.deepEqual([step(s, { t: "toggle" }).status, step(s, { t: "toggle" }).why, step(s, { t: "toggle" }).ms], ["loading", null, 8000]);
  assert.equal(step(s, { t: "close" }), null);
  assert.equal(step(null, { t: "play" }), null);
});

test("a place is found again by its chapter, not by its number", () => {
  const s = run(on({ index: 1, ms: 0 }), { t: "tick", ms: 12_345.6 }), place = placeOf(s, 99);
  assert.deepEqual(place, { key: keyOf(LIST[1]), ms: 12_346, at: 99 });
  const moved = partsOf([LIST[0], ch("new", 5000, { of: 0, question: "q" }), LIST[1], LIST[2]]);
  assert.deepEqual(placeIn(moved, place), { index: 2, ms: 12_346 });
  assert.deepEqual(placeIn(moved, { ...place, ms: 39_500 }), { index: 3, ms: 0 }, "left at a chapter's very end: the next one");
  assert.equal(placeIn(partsOf([LIST[0]]), place), null);
  assert.equal(placeIn(moved, undefined), null);
  assert.equal(placeOf(on(), 1), null, "barely begun is not a place");
});

test("the line that is said, and how long it still takes at a speed", () => {
  assert.deepEqual([0, 3999, 4000, 20_000].map((ms) => lineAt(LIST[0].lines, ms)), [0, 0, 1, 2]);
  assert.equal(lineAt([{ who: "A", text: "no times" }], 5), -1);
  assert.equal(msLeft(run(on(), { t: "tick", ms: 10_000 }), 2), 60_000);
});

// ── a question while listening ──

const TALK = { id: "t1", episodeId: "e1", key: "k", question: "why?", at: 1, state: "answering", chapter: null, why: null, lines: [] };
const said = (n, { whole = false, id = "t1" } = {}) => ({ t: "talk", talk: id, whole, parts: linesOf({ ...TALK, id, lines: [["B", 2000], ["A", 9000], ["A", 5000], ["B", 1700, true]].slice(0, n).map(([who, ms, back]) => ({ who, text: `l${ms}`, ms, ...(back ? { back } : {}) })) }) });
const ASK = { t: "ask", talk: "t1", question: "why?", open: null };
/** In the second chapter, eleven seconds in: its line "three" began at nine. */
const mid = () => step(on({ index: 1, ms: 0 }), { t: "tick", ms: 11_000 });

test("R-voice-028: a question: the episode is still, the answer's lines sound one after the other as they come, and it goes on from the beginning of its line", () => {
  let s = run(mid(), { t: "hold" });
  assert.deepEqual([s.status, s.held, s.ms], ["paused", true, 11_000]);
  s = step(s, ASK);
  assert.deepEqual([s.status, soundOf(s), isGoing(s), hasNext(s), s.at, s.ms], ["waiting", null, true, true, 1, 11_000]);
  assert.equal(step(s, { ...said(0) }), s, "nothing new in it, nothing happens");
  s = step(s, said(1)); assert.deepEqual([s.status, soundOf(s).lines[0].text, s.start], ["loading", "l2000", 2]);
  s = run(s, { t: "started" }, { t: "tick", ms: 1500 }); assert.deepEqual([soundMs(s), s.ms, s.status], [1500, 11_000, "playing"]);
  const more = step(s, said(2)); assert.deepEqual([more.start, more.status, nextSound(more).lines[0].text], [s.start, "playing", "l9000"], "what comes meanwhile changes nothing that sounds");
  s = run(more, { t: "over" }, { t: "started" }, { t: "over" }); assert.equal(s.status, "waiting", "the next line is not spoken yet");
  s = run(s, said(4, { whole: true }), { t: "started" }, { t: "over" }); assert.equal(soundOf(s).back, true);
  s = run(s, { t: "started" }, { t: "over" });
  assert.deepEqual([s.aside, s.status, s.at, s.ms, s.held], [null, "loading", 1, 9000, false]);
});

test("begun and left, it goes on where it was; what was paused before the question stays paused after it, and \"back to the episode\" is not said", () => {
  const s = run(mid(), { t: "hold" }, { t: "unhold" }); assert.deepEqual([s.status, s.ms, s.held], ["playing", 11_000, false]);
  const paused = run(mid(), { t: "pause" }); assert.equal(step(paused, { t: "hold" }), paused); assert.equal(step(paused, { t: "unhold" }), paused);
  const after = run(paused, { t: "hold" }, ASK, said(4, { whole: true })); assert.deepEqual(after.aside.parts.map((p) => p.back ?? false), [false, false, false]);
  const over = run(after, { t: "started" }, { t: "over" }, { t: "over" }, { t: "over" }); assert.deepEqual([over.status, over.aside, over.ms], ["paused", null, 9000]);
  const ended = run(on({ index: 2, ms: 0 }), { t: "over" }, ASK, said(1, { whole: true }), { t: "over" }); assert.deepEqual([ended.status, ended.aside], ["ended", null]);
  const stopped = run(mid(), { t: "hold" }, { t: "toggle" }); assert.deepEqual([stopped.status, stopped.held], ["playing", false]);
});

test("no answer: it goes on; paused by hand meanwhile, it stays paused", () => {
  const none = { t: "talk", talk: "t1", parts: null, whole: true };
  assert.deepEqual([run(mid(), { t: "hold" }, ASK, none).status, run(mid(), { t: "hold" }, ASK, none).heard], ["loading", []]);
  assert.equal(run(mid(), ASK, { t: "pause" }, none).status, "paused"); assert.equal(step(mid(), none).aside, null);
  assert.equal(run(mid(), ASK, said(0, { whole: true })).status, "loading", "words without a voice: nothing to hear, so on it goes");
});

test("a question on top of a question ends the one before, and the episode still goes on after it", () => {
  let s = run(mid(), { t: "hold" }, ASK, said(2), { t: "started" }, { t: "hold" }, { ...ASK, talk: "t2", question: "and?" });
  assert.deepEqual([s.aside.talk, s.aside.then, s.status, s.heard], ["t2", "play", "waiting", ["t1"]]);
  assert.equal(step(s, said(3)), s, "a line of the old one is nobody's any more");
  s = run(s, said(1, { id: "t2", whole: true }), { t: "started" }, { t: "over" }); assert.deepEqual([s.status, s.at, s.ms, s.heard], ["loading", 1, 9000, ["t1", "t2"]]);
});

test("the first question fails while the next one is written: still, and after that one the episode goes on", () => {
  const s = run(mid(), { t: "hold" }, ASK, { t: "hold" }, { t: "talk", talk: "t1", parts: null, whole: true });
  assert.deepEqual([s.status, s.aside, s.held], ["paused", null, true]); assert.equal(step(s, { ...ASK, talk: "t2" }).aside.then, "play"); assert.equal(step(s, { t: "unhold" }).status, "loading");
  assert.equal(run(mid(), { t: "pause" }, ASK, { t: "hold" }, { t: "talk", talk: "t1", parts: null, whole: true }).held, false);
});

test("the keys while they answer: pause and go on, 15 seconds back over its lines, its beginning, and past it to the episode", () => {
  const s = run(mid(), { t: "hold" }, ASK, said(3), { t: "started" }, { t: "over" }, { t: "started" }, { t: "tick", ms: 4000 });
  const p = run(s, { t: "pause" }, { t: "play" }); assert.deepEqual([p.status, p.start, soundMs(p)], ["playing", s.start, 4000]);
  const back = step(s, { t: "back" }); assert.deepEqual([back.aside.at, soundMs(back), back.status], [0, 0, "loading"]);
  const first = step(s, { t: "step", by: -1 }); assert.deepEqual([first.aside.at, first.at, first.ms], [0, 1, 11_000]);
  const on_ = step(s, { t: "step", by: 1 }); assert.deepEqual([on_.aside, on_.status, on_.ms], [null, "loading", 9000]);
  const go = step(s, { t: "go", index: 2, ms: 0 }); assert.deepEqual([go.aside, go.at, go.status], [null, 2, "loading"]);
  const bad = run(s, { t: "fail", why: "no" }); assert.equal(bad.status, "problem"); const again = step(bad, { t: "play" }); assert.deepEqual([again.status, again.aside.at], ["loading", 1]);
  const far = run(s, { t: "over" }, { t: "started" }, { t: "tick", ms: 1000 }, { t: "back" }); assert.deepEqual([far.aside.at, soundMs(far)], [0, 0]);
});

test("R-voice-029: the answer stays as a chapter, and is not played again by itself to somebody who heard it; a tap plays it", () => {
  const answer = ch("the answer", 20_000, { of: 1, question: "why?", talk: "t1" }), list = [LIST[0], LIST[1], answer, LIST[2]];
  const heard = run(mid(), { t: "hold" }, ASK, said(1, { whole: true }), { t: "started" }, { t: "episode", episode: ep(list) }, { t: "over" });
  assert.deepEqual([heard.parts.length, heard.parts[heard.at].title, nextSound(heard).title, msLeft(heard, 1)], [4, "b", "c", 31_000 + 30_000]);
  assert.equal(run(heard, { t: "over" }).at, 3); assert.equal(run(heard, { t: "over" }, { t: "step", by: -1 }).at, 1);
  assert.equal(run(heard, { t: "go", index: 2, ms: 0 }).at, 2, "asked for, it plays"); assert.equal(run(on(), { t: "episode", episode: ep(list) }, { t: "over" }, { t: "over" }).at, 2, "somebody who did not hear it hears it in its place");
  const skipped = run(mid(), { t: "hold" }, ASK, { t: "step", by: 1 }, { t: "episode", episode: ep(list) }); assert.equal(nextSound(skipped).title, "the answer", "not waited for, it comes after the chapter");
});

test("a question about an episode that is not on: it stands where it was left, and is still after the answer", () => {
  const s = step(mid(), { ...ASK, open: { episode: ep(LIST, "e2"), from: { index: 2, ms: 4000 } } });
  assert.deepEqual([s.id, s.at, s.ms, s.status, s.aside.then], ["e2", 2, 4000, "waiting", "paused"]);
  assert.equal(step(null, { ...ASK, open: { episode: ep([{ ...LIST[0], ms: null }]), from: null } }), null); assert.equal(step(null, ASK), null);
});
