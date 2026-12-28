import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_ASPECTS } from "../shared/wire.mts";
import { writerWords } from "../host/writers.mts";
import { chapterCall, clockWord, episodeCall, facts, footLine, minWord, minutesWord, momentWord, moreLine, olderLine, questionCall, sinceLine, sizeWord, sourceLine, speedOf, stepWord, sumOf, workWords, writerWhy } from "./words.ts";

/** The facts hold their words together with spaces that do not break. */
const plain = (s) => s.replaceAll("\u00a0", " ");
const date = () => "2026.12.01";
const NOW = new Date(2026, 11, 21, 9, 30).getTime(); // a Monday
const at = (day, h, m = 0) => new Date(2026, 11, day, h, m).getTime();

test("a moment is said as a person says it, and as a date only past a week", () => {
  assert.equal(momentWord(at(21, 5), NOW, date), "today 05:00");
  assert.equal(momentWord(at(20, 23, 59), NOW, date), "yesterday 23:59");
  assert.equal(momentWord(at(18, 5), NOW, date), "Friday 05:00");
  assert.equal(momentWord(at(14, 5), NOW, date), "2026.12.01 05:00", "a week ago has the same weekday as today");
});

const head = { id: "e", title: "t", madeAt: at(20, 7), from: at(18, 5), to: at(20, 7), projects: ["a", "b"], aspects: [], chapters: 3, ms: 9 * 60_000, bytes: 1 };
test("the line under a title", () => {
  assert.equal(plain(sinceLine(head, NOW, date)), "9 minutes · 2 projects · since Friday 05:00");
  assert.equal(plain(olderLine({ ...head, projects: ["a"], ms: null }, NOW, date)), "yesterday · 1 project · to read");
});

test("a row breaks between two facts, and a long one is let go", () => {
  assert.equal(facts(["4 minutes", "", "a sentence that is much too long for one row"]), "4\u00a0minutes · a sentence that is much too long for one row");
});

test("lengths", () => {
  assert.deepEqual([minutesWord(30_000), minutesWord(61_000), minutesWord(150_000)], ["under a minute", "1 minute", "3 minutes"]);
  assert.deepEqual([minWord(30_000), minWord(150_000), clockWord(65_900), clockWord(-5)], ["30 s", "3 min", "1:05", "0:00"]);
  assert.deepEqual([sizeWord(8.4e6), sizeWord(2_000), sizeWord(0)], ["8 MB", "2 KB", "1 KB"]);
});

test("a project's count names what it counts and leaves out a nought", () => {
  assert.equal(plain(workWords({ id: "a", name: "a", turns: 1, commits: 14 })), "1 answer · 14 commits");
  assert.equal(plain(workWords({ id: "a", name: "a", turns: 0, commits: 1 })), "1 commit");
});

const WRITER = { choice: "best", name: "Claude Opus 5.6", goes: "The words go to Anthropic", price: "about $0.50 at list price for a full day" };
test("what is folded away says how it stands: the voices, who writes, the person's own words", () => {
  const c = { span: "week", repos: null, aspects: DEFAULT_ASPECTS, minutes: 10, voices: "two", writer: "best", note: "" };
  assert.equal(plain(moreLine(c, WRITER)), "two voices · Claude Opus 5.6");
  assert.equal(plain(moreLine({ ...c, voices: "one", note: " only the tide " }, WRITER)), "one voice · Claude Opus 5.6 · “only the tide”");
});

test("before a tap that pays: who writes, about what it costs, where the words go; an unknown price is said", () => {
  assert.equal(episodeCall(WRITER), "Claude Opus 5.6 writes it for about $0.50. The words go to Anthropic.");
  assert.equal(chapterCall(WRITER), "Claude Opus 5.6 writes it for about $0.30. The words go to Anthropic.");
  assert.equal(chapterCall({ ...WRITER, name: "Claude Sonnet 5.6", price: "about $0.25" }), "Claude Sonnet 5.6 writes it for less than $0.30. The words go to Anthropic.");
  assert.equal(questionCall(WRITER), "Claude Opus 5.6 answers for about $0.25. The words go to Anthropic."); assert.equal(questionCall({ ...WRITER, name: "Claude Sonnet 5.6" }, false), "Claude Sonnet 5.6 answers for less than $0.25."); assert.equal(questionCall({ ...WRITER, price: null }, false), "Claude Opus 5.6 answers. What it costs is not known.");
  for (const f of [episodeCall, chapterCall]) assert.equal(f({ ...WRITER, name: "X", price: null }), "X writes it. What it costs is not known. The words go to Anthropic.");
  assert.deepEqual([sumOf(WRITER), footLine(WRITER)], ["about $0.50", "The words go to Anthropic."], "the sum is on the key, so not above it too");
  assert.deepEqual([sumOf({ ...WRITER, price: "two cents" }), footLine({ ...WRITER, price: "two cents" })], [null, "The words go to Anthropic. It costs two cents."]);
  assert.equal(footLine({ ...WRITER, price: null }), "The words go to Anthropic. What it costs is not known.");
});

test("when nobody can write, the desktop's reason is said, and its stand-in name never", () => {
  const status = (info) => ({ writers: writerWords({ writerInfo: () => info }) });
  const none = status({ why: "A long text is only ever written by Claude" });
  assert.equal(writerWhy(none, "best"), "A long text is only ever written by Claude.");
  assert.equal(plain(moreLine({ voices: "one", note: "" }, none.writers[0])), "one voice");
  assert.equal(writerWhy(status({ model: "claude-opus-5-6", goes: "The words go to Anthropic." }), "best"), null);
});

test("a session behind a chapter: what a tap finds there, and in words when there is no way back", () => {
  const s = { id: "x", title: "T", dir: "/x", at: at(21, 8, 5) };
  assert.deepEqual([sourceLine(s, "open", NOW, date), sourceLine({ ...s, at: at(20, 23) }, "closed", NOW, date), sourceLine({ ...s, at: 0 }, "closed", NOW, date)].map(plain), ["open now · answered today 08:05", "closed · answered yesterday 23:00", "closed"]);
  assert.match(sourceLine(s, null, NOW, date), /^Can't be opened: /);
});

test("each step of a job", () => {
  const job = { state: "running", step: "writing", done: 0, of: 0, since: 0, what: "episode", episodeId: null };
  assert.deepEqual([stepWord({ ...job, step: "gathering" }), stepWord(job), stepWord({ ...job, what: "deeper" })], ["Collecting what was done", "Writing the episode", "Writing the answer"]);
  assert.deepEqual([stepWord({ ...job, step: "speaking", done: 2, of: 7 }), stepWord({ ...job, step: "speaking", done: 7, of: 7 }), stepWord({ ...job, step: "speaking", done: 0, of: 1 })], ["Speaking chapter 3 of 7", "Speaking chapter 7 of 7", "Speaking it"]);
});

test("a speed that is not on the list is the plain one", () => assert.deepEqual([speedOf(1.4), speedOf(3), speedOf("2")], [1.4, 1, 1]));
