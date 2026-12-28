/** Which words are read, how a reading starts, and every way it can move, wait, stop and be answered too late. */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AHEAD, BACK_MS, MIC_ON, NOTHING, clipsToAsk, hasAnswer, lastAnswer, msLeft, paragraphsOf, rewordedSteps, startMode, step, wordsOf,
} from "./playerLogic.ts";
import { barKeys, leftWords, lineOf, moves, speedOf, waitOf } from "./words.ts";

const text = (t) => ({ kind: "text", text: t });
const tool = { kind: "tool", id: "x", name: "Bash", label: "run" };
const turn = (id, blocks, more = {}) => ({ id, n: 1, prompt: "", promptLabel: "", toolCount: 0, files: [], sidechains: 0, blocks, ...more });
const words = (n) => `${Array(n).fill("word").join(" ")}.`;
const said = (steps) => steps.map((s) => s.show);

// ── which words ──

const NARRATION = "First I will look at the three files that hold the state.";
const ANSWER = "The build is green now.\n\n- The first file was the cause of it.\n- The second file only needed a rename.\n\nThat leaves the phone, which nobody has tried yet, and the note in the docs that still names the old file.";
const T = turn("t1", [text(NARRATION), tool, text(ANSWER), text("The last block says who has to look at it next.")]);

test("a tap on a turn reads its answer, not what was said on the way to it", () => {
  const { segments, markdown } = wordsOf({ sessionId: "s", turn: T });
  assert.equal(said(segments)[0], "The build is green now.");
  assert.ok(!markdown.includes("look at the three files"));
  assert.ok(markdown.endsWith("look at it next."));
  assert.deepEqual(segments[0].at, { block: 2, l0: 1, l1: 1 });
  assert.ok(segments.every((s) => s.turnId === "t1"));
});

test("R-voice-010: listen from here: the rest of the answer from that block on", () => {
  const { segments, markdown } = wordsOf({ sessionId: "s", turn: T, from: true, picks: [{ turn: T, block: 2, l0: 4, l1: 4, text: "" }] });
  assert.equal(said(segments)[0], "The second file only needed a rename.");
  assert.equal(said(segments).at(-1), "The last block says who has to look at it next.");
  assert.ok(markdown.startsWith("- The second file"));
});

test("listen from something said before the tools: that block and every later text", () => {
  const { segments } = wordsOf({ sessionId: "s", turn: T, from: true, picks: [{ turn: T, block: 0, l0: 1, l1: 1, text: "" }] });
  assert.deepEqual([said(segments)[0], said(segments)[1]], [NARRATION, "The build is green now."]);
  assert.equal(said(segments).at(-1), "The last block says who has to look at it next.");
});

test("R-voice-010: picked blocks: only those, each naming the turn it stands in, a nested line once", () => {
  const U = turn("t2", [text("Another turn's only paragraph, long enough to stand.")]);
  const { segments, markdown } = wordsOf({ sessionId: "s", turn: T, from: false, picks: [
    { turn: T, block: 2, l0: 3, l1: 4, text: "" }, { turn: T, block: 2, l0: 4, l1: 4, text: "" }, { turn: U, block: 0, l0: 1, l1: 1, text: "" }] });
  assert.deepEqual(said(segments), ["The first file was the cause of it.", "The second file only needed a rename.", "Another turn's only paragraph, long enough to stand."]);
  assert.deepEqual(segments.map((s) => s.turnId), ["t1", "t1", "t2"]);
  assert.equal(markdown, "- The first file was the cause of it.\n- The second file only needed a rename.\n\nAnother turn's only paragraph, long enough to stand.");
});

test("R-voice-009: a short answer starts as it is written, a long one as its summary, picked words never as a summary", () => {
  const modeOf = (ask) => startMode(ask, wordsOf(ask).segments);
  const long = turn("l", [text(`${words(60)}\n\n${words(60)}`)]);
  assert.equal(modeOf({ sessionId: "s", turn: turn("k", [text(words(80))]) }), "written");
  assert.equal(modeOf({ sessionId: "s", turn: long }), "gist");
  assert.equal(modeOf({ sessionId: "s", turn: long, picks: [{ turn: long, block: 0, l0: 1, l1: 3, text: "" }], from: true }), "written");
  assert.equal(modeOf({ sessionId: "s", turn: long, mode: "reworded" }), "reworded");
});

test("R-voice-009: the voice says that a summary is one, and after it the question as it is written", () => {
  const { segments, question } = rewordedSteps("It works. One test is missing.", "gist", "Should I push it?");
  assert.equal(question, 1);
  assert.deepEqual(segments.map((s) => [s.show, s.say]), [
    ["It works. One test is missing.", "In short: It works. One test is missing."],
    ["Should I push it?", "The question: Should I push it?"],
  ]);
  assert.equal(rewordedSteps("It works.", "gist", null).question, null);
});

test("a rewording is the whole answer: neither called a summary nor followed by its question a second time", () => {
  const { segments, question } = rewordedSteps("It works. Should I push it?", "reworded", "Should I push it?");
  assert.deepEqual(segments.map((s) => s.say).join(" "), "It works. Should I push it?");
  assert.equal(question, null);
});

test("a question too long to be announced in one clip is announced in a clip of its own", () => {
  const long = `Should I ${"really ".repeat(37)}do it?`;
  const { segments, question } = rewordedSteps("It works.", "gist", long);
  assert.equal(segments[question].say, "The question.");
  assert.equal(segments[question + 1].show, long);
});

test("the last answer: not the turn still being worked on, not a prompt waiting, not a turn without words", () => {
  const a = turn("a", [text("An answer.")]), b = turn("b", [tool]), c = turn("c", [text("Half an ans")]);
  assert.equal(lastAnswer([a, b, c], false)?.id, "c");
  assert.equal(lastAnswer([a, b, c], true)?.id, "a");
  assert.equal(lastAnswer([a, c, turn("q", [], { queued: true })], true)?.id, "a");
  assert.equal(lastAnswer([c], true), null);
  assert.deepEqual([hasAnswer(a), hasAnswer(b), hasAnswer(turn("d", [text("---")]))], [true, false, false]);
});

// ── the reading ──

const START = { t: "start", id: "r1", sessionId: "s", turnId: "t1", mode: "written", mic: false, link: true };
const SEGMENTS = Array.from({ length: 8 }, (_, i) => ({ say: `Sentence number ${i}.`, show: `Sentence number ${i}.`, ...(i % 2 ? { gapMs: 400 } : {}) }));
const run = (r, ...events) => events.reduce(step, r);
const WORDS = { t: "words", id: "r1", segments: SEGMENTS, question: null };
const clip = (index, id = "r1") => ({ t: "clip", id, index, ms: 1000 });
const ended = (r) => ({ t: "ended", id: r.id, take: r.take });
const loading = () => run(null, START, WORDS);
const playing = () => run(loading(), clip(0), clip(1), clip(2));

test("words, then the first clip, and it plays", () => {
  assert.equal(run(null, START).status, "preparing");
  assert.equal(loading().status, "loading");
  assert.equal(run(loading(), clip(1)).status, "loading", "the next sentence's clip is not this one's");
  assert.equal(run(loading(), clip(0)).status, "playing");
  assert.deepEqual([run(null, START, { ...WORDS, segments: [] })].map((r) => [r.status, r.why]), [["problem", NOTHING]]);
});

test("answers for another reading change nothing, whatever they are", () => {
  const r = loading();
  for (const e of [clip(0, "r0"), { t: "clipRefused", id: "r0", index: 0, why: "no" }, { ...WORDS, id: "r0" }, { t: "problem", id: "r0", why: "no", offers: [] }, { t: "ended", id: "r0", take: r.take }]) assert.equal(step(r, e), r);
  assert.equal(step(null, clip(0)), null);
});

test("a clip for a sentence that was skipped does not play, and one out of reach is not kept", () => {
  const r = run(loading(), { t: "next" }, clip(0));
  assert.deepEqual([r.status, r.index, r.held], ["loading", 1, [0]]);
  const far = run(loading(), { t: "jump", index: 6 }, clip(0));
  assert.deepEqual([far.status, far.held], ["loading", []]);
});

test("a sound's end moves on after the pause its sentence leaves; the end of an earlier sound does not", () => {
  const r = playing(), one = step(r, ended(r));
  assert.deepEqual([one.index, one.gapMs, one.status], [1, 0, "playing"]);
  const two = step(one, ended(one));
  assert.deepEqual([two.index, two.gapMs], [2, 400]);
  assert.equal(step(two, ended(one)), two);
  assert.equal(run(two, { t: "next" }).gapMs, 0, "a tap waits for nothing");
});

test("the end: finished, and play begins again", () => {
  let r = run(loading(), { t: "jump", index: 7 }, clip(7));
  r = step(r, ended(r));
  assert.equal(r.status, "ended");
  assert.deepEqual([run(r, { t: "play" })].map((x) => [x.index, x.status]), [[0, "loading"]]);
  assert.deepEqual([run(r, { t: "back", atMs: 0 })].map((x) => [x.index, x.status]), [[7, "playing"]]);
  assert.equal(step(r, { t: "pause" }), r);
  assert.equal(run(loading(), { t: "jump", index: 7 }, { t: "next" }).status, "ended");
});

test("back: the sentence before within its first moments, later this one again", () => {
  const r = step(playing(), { t: "next" });
  const before = step(r, { t: "back", atMs: BACK_MS - 1 }), again = step(r, { t: "back", atMs: BACK_MS });
  assert.deepEqual([before.index, before.status], [0, "playing"]);
  assert.deepEqual([again.index, again.status, again.take], [1, "playing", r.take + 1]);
  assert.equal(step(playing(), { t: "back", atMs: 0 }).index, 0);
});

test("R-voice-012: next and back while it is paused stay quiet; a tap on a sentence is asking to hear it", () => {
  const r = run(playing(), { t: "pause" });
  assert.deepEqual([step(r, { t: "next" })].map((x) => [x.index, x.status]), [[1, "paused"]]);
  assert.equal(step(r, { t: "jump", index: 2 }).status, "playing");
  assert.equal(step(r, { t: "jump", index: 99 }), r);
  assert.equal(run(r, { t: "next" }, { t: "play" }).status, "playing");
});

test("pausing while it waits holds it: neither the words nor the clip start it", () => {
  assert.equal(run(null, START, { t: "pause" }, WORDS, clip(0)).status, "paused");
  assert.equal(run(null, START, { t: "pause" }, { t: "play" }).status, "preparing");
  assert.equal(run(null, START, { t: "pause" }, WORDS, clip(0), { t: "play" }).status, "playing");
});

test("a sound that ended just as it was paused goes on with the next sentence, when asked to", () => {
  const r = run(playing(), { t: "pause" }), on = step(r, ended(r));
  assert.deepEqual([on.index, on.status], [1, "paused"]);
});

test("a microphone pauses, whatever is going on, and closing it starts nothing", () => {
  for (const r of [run(null, START), loading(), playing()]) {
    const open = step(r, { t: "mic", open: true });
    assert.equal(open.status, "paused");
    assert.equal(step(open, { t: "mic", open: false }).status, "paused");
  }
});

test("with the microphone open nothing starts, and it says why", () => {
  const r = run(null, { ...START, mic: true }, WORDS);
  assert.deepEqual([r.status, r.why], ["paused", MIC_ON]);
  assert.deepEqual([step(r, { t: "play" })].map((x) => [x.status, x.why]), [["paused", MIC_ON]]);
  assert.equal(step(r, { t: "jump", index: 3 }).status, "paused");
  const free = step(r, { t: "mic", open: false });
  assert.deepEqual([free.status, free.why], ["paused", null]);
  assert.equal(step(free, { t: "play" }).status, "loading");
});

test("a refused clip pauses with the desktop's sentence; play asks again", () => {
  const no = step(loading(), { t: "clipRefused", id: "r1", index: 0, why: "The voice is not set up." });
  assert.deepEqual([no.status, no.why], ["paused", "The voice is not set up."]);
  const again = step(no, { t: "play" });
  assert.deepEqual([again.status, again.why, clipsToAsk(again, [])], ["loading", null, [0, 1]]);
});

test("a refusal two sentences ahead is not said now, and that clip is asked for again when it is its turn", () => {
  let r = run(loading(), clip(0), { t: "clipRefused", id: "r1", index: 1, why: "no" });
  assert.deepEqual([r.status, r.why, clipsToAsk(r, [])], ["playing", null, [2]]);
  r = step(r, ended(r));
  assert.deepEqual([r.index, r.status, clipsToAsk(r, [])], [1, "loading", [1, 2]]);
});

test("the clips asked for: this sentence and two ahead, two at a time, and none while nothing plays", () => {
  assert.deepEqual(clipsToAsk(loading(), []), [0, 1]);
  assert.deepEqual(clipsToAsk(loading(), [0]), [1]);
  assert.deepEqual(clipsToAsk(loading(), [0, 1]), []);
  assert.deepEqual(clipsToAsk(run(loading(), clip(0)), [1]), [2]);
  assert.deepEqual(clipsToAsk(playing(), []), []);
  assert.deepEqual(clipsToAsk(run(loading(), { t: "jump", index: 7 }), []), [7]);
  assert.deepEqual(clipsToAsk(step(loading(), { t: "pause" }), []), []);
  assert.deepEqual(clipsToAsk(step(loading(), { t: "link", up: false }), []), []);
  assert.deepEqual(clipsToAsk(null, []), []);
});

test("sounds are kept a few sentences back and dropped beyond that", () => {
  let r = playing();
  for (let i = 0; i < 5; i++) { r = step(r, ended(r)); r = step(r, clip(r.index + AHEAD)); r = step(r, clip(r.index)); }
  assert.equal(r.index, 5);
  assert.deepEqual([...r.held].sort((a, b) => a - b), [2, 3, 4, 5, 6, 7]);
});

test("another voice: the sentence that sounds is finished, everything else is said again by the new one", () => {
  const r = step(playing(), { t: "voice" });
  assert.deepEqual([r.status, r.held, r.take, clipsToAsk(r, [])], ["playing", [0], playing().take, [1, 2]]);
  const quiet = run(playing(), { t: "pause" }, { t: "voice" }, { t: "play" });
  assert.deepEqual([quiet.status, quiet.held, quiet.index], ["loading", [], 0]);
});

test("a browser that wants a tap: paused with its sentence, and the sound is still there", () => {
  const r = playing(), no = step(r, { t: "soundFailed", id: "r1", take: r.take, why: "blocked" });
  assert.deepEqual([no.status, no.take, step(no, { t: "play" }).status], ["paused", r.take, "playing"]);
  assert.match(no.why, /tap/);
});

test("a sound that broke is fetched again", () => {
  const r = playing(), no = step(r, { t: "soundFailed", id: "r1", take: r.take, why: "broken" });
  assert.deepEqual([no.status, no.held.includes(0), step(no, { t: "play" }).status], ["paused", false, "loading"]);
  assert.equal(step(no, { t: "soundFailed", id: "r1", take: r.take, why: "broken" }), no);
});

test("no words: the reason and what is left to do, until another reading starts", () => {
  const r = run(null, START, { t: "problem", id: "r1", why: "Over the limit.", offers: ["written", "again"] });
  assert.deepEqual([r.status, r.why, r.offers], ["problem", "Over the limit.", ["written", "again"]]);
  assert.equal(run(r, { t: "play" }, WORDS, { t: "next" }), r);
  assert.equal(run(r, { ...START, id: "r2" }).status, "preparing");
  assert.equal(step(r, { t: "close" }), null);
});

test("what is left counts from the sentence on now, at this voice's own pace and this speed", () => {
  const each = SEGMENTS[0].say.length, r = run(loading(), { t: "clip", id: "r1", index: 0, ms: each * 100 });
  assert.equal(msLeft(r, 1), 8 * each * 100 + 4 * 400);
  assert.equal(msLeft(r, 2), msLeft(r, 1) / 2);
  assert.equal(msLeft(run(r, { t: "jump", index: 7 }), 1), each * 100 + 400);
  assert.equal(msLeft(run(null, START), 1), null);
});

test("R-voice-009: a summary says that it is one, before its words and with the first of them", () => {
  const gist = run(null, { ...START, mode: "gist" });
  assert.equal(waitOf(gist, false), "writing a summary…");
  assert.equal(lineOf(run(gist, WORDS)), "Summary: Sentence number 0.");
  assert.equal(lineOf(run(gist, WORDS, { t: "next" })), "Sentence number 1.");
  assert.equal(lineOf(loading()), "Sentence number 0.");
});

test("what the player says: the sentence on now, how long is left, a speed it knows", () => {
  assert.equal(lineOf(run(playing(), { t: "next" })), "Sentence number 1.");
  assert.equal(lineOf({ ...playing(), segments: [{ say: "The question.", show: "" }, { say: "a", show: "Should I?" }] }), "Should I?");
  assert.deepEqual([leftWords(null), leftWords(59_999), leftWords(170_000)], ["", "under 1 min left", "about 3 min left"]);
  assert.deepEqual([speedOf(1.25), speedOf(9), speedOf("2")], [1.25, 1, 1]);
});

test("what it waits for is said: words at once, a sound only when it takes long, and paused before the words came too", () => {
  const writing = run(null, { ...START, mode: "gist" }), down = { t: "link", up: false };
  assert.equal(waitOf(writing, false), "writing a summary…");
  assert.equal(waitOf(run(null, { ...START, mode: "reworded" }), false), "rewording it…");
  assert.equal(waitOf(run(writing, { t: "pause" }), false), "paused, writing a summary…");
  assert.equal(waitOf(run(writing, { t: "pause" }, down), false), "paused, waiting for the desktop");
  assert.equal(waitOf(run(writing, { t: "mic", open: true }, { t: "play" }), false), null, "a reason is said instead");
  assert.deepEqual([waitOf(loading(), false), waitOf(loading(), true), waitOf(run(loading(), down), true)], [null, "waiting for the voice", "waiting for the desktop"]);
  assert.deepEqual([waitOf(playing(), false), waitOf(run(playing(), { t: "pause" }), false), waitOf(null, true)], [null, null, null]);
});

test("paragraphs end where a pause is left, and the question is one of its own", () => {
  const p = (question) => paragraphsOf(SEGMENTS.slice(0, 5), question).map((x) => [x.from, x.to]);
  assert.deepEqual(p(null), [[0, 2], [2, 4], [4, 5]]);
  assert.deepEqual(p(3), [[0, 2], [2, 3], [3, 4], [4, 5]]);
});

test("R-voice-012: the strip's keys: back and next while there is a sentence to read, only play and stop beside a reason or a wait", () => {
  const keys = (r, long = false) => { const k = barKeys(r, waitOf(r, long)); return ["full", "back", "next"].filter((x) => k[x]).join(" "); };
  const gist = { ...playing(), mode: "gist" }, end = { t: "jump", index: 7 };
  assert.deepEqual([keys(playing()), keys(run(playing(), { t: "pause" })), keys(gist)], ["back next", "back next", "back next"]);
  assert.deepEqual([keys(run(playing(), { t: "mic", open: true }, { t: "play" })), keys(loading(), true)], ["", ""]);
  assert.equal(keys(run(null, { ...START, mode: "gist" })), "full", "while a summary is written");
  const over = (r) => run(r, end, { t: "next" });
  assert.deepEqual([keys(over(playing())), keys(over(gist))], ["back", "full back"], "at the end there is no next sentence");
  assert.deepEqual([moves(run(null, START)), moves(over(playing()))], [{ back: false, next: false }, { back: true, next: false }]);
});
