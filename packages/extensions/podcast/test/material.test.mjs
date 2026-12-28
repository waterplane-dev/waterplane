// The material's budget: what goes first, what goes last, and that it is said.
import test from "node:test";
import assert from "node:assert/strict";
import { commit, load, NOON, repo, turn } from "./lib.mjs";

const { BUDGET_CHARS, budgetFor, material, middleOut } = await load("shared/material");
const MIN = 60_000, DAY = 24 * 60 * MIN;
const long = (n, w = "word") => `START ${`${w} `.repeat(Math.ceil(n / (w.length + 1))).slice(0, n)} LAST-${w}`;

/** Ten own turns, ten background ones, commits with bodies, a record. */
const busy = () => repo({
  turns: [
    ...Array.from({ length: 10 }, (_, i) => turn({ at: NOON - (30 - i) * MIN, ask: `OWN ${i}`, answer: long(4000, "answer") })),
    ...Array.from({ length: 10 }, (_, i) => turn({ at: NOON - (30 - i) * MIN, ask: "a job came back", byPerson: false, answer: `BACKGROUND${i} ${"b".repeat(1500)}` })),
  ],
  commits: Array.from({ length: 50 }, (_, i) => commit({ at: NOON - i * MIN, subject: `SUBJECT${i}.`, body: `BODY${i}. ${"c".repeat(300)}\n\nCo-Authored-By: Someone <x@y>` })),
  notes: [{ path: "docs/decisions/wall.md", text: long(2000, "record") }],
});
const has = (s, ...what) => what.map((w) => s.includes(w));

test("what fits is whole: words, answers, records, commits with their reasons, no hash and no trailer", () => {
  const { text, leftOut } = material([busy()]);
  assert.equal(leftOut, null);
  assert.deepEqual(has(text, "# Project: harbour", "OWNER: OWN 0", "BACKGROUND0", "SUBJECT49.: BODY49.", "docs/decisions/wall.md", "a job came back", "aaaaaaa", "Co-Authored", "left out"), [true, true, true, true, true, false, false, false, false]);
  assert.ok(text.indexOf("OWN 0") < text.indexOf("OWN 9"));
});

test("the least telling goes first, and every cut is said", () => {
  const full = material([busy()]).text.length;
  const steps = [
    [full - 1000, /^There was more than one episode can take in, so this was left out: the details of 4 commits\.$/],
    [full - 18_000, /the details of 50 commits and \d+ background turns?\.$/],
    [full - 45_000, /10 background turns and the middle of 10 long answers\.$/],
    [12_000, /the middle of 10 long answers and \d+ commits\.$/],
  ];
  for (const [budget, said] of steps) {
    const { text, leftOut } = material([busy()], budget);
    assert.ok(text.length <= budget, `${text.length} > ${budget}`); assert.match(leftOut, said);
    assert.deepEqual(has(text, "OWN 0", "OWN 9", "docs/decisions/wall.md", "LAST-record"), [true, true, true, true], "the person's words and the records stay");
  }
  const half = material([busy()], full - 20_000).text;
  assert.equal(half.includes("BACKGROUND0"), false, "the oldest background turn goes first"); assert.equal(half.includes("BACKGROUND9"), true);
  const cut = material([busy()], 25_000).text;
  assert.match(cut, /AGENT: START answer/); assert.match(cut, /\[… left out …\]/); assert.match(cut, /LAST-answer/);
});

test("a long paste is cut before any answer, and what somebody typed is not", () => {
  const typed = `TYPED ${"t".repeat(1200)}`, r = repo({ turns: [turn({ ask: long(50_000, "paste") }), turn({ ask: typed, answer: long(3000, "answer") })] });
  const { text, leftOut } = material([r], 10_000);
  assert.ok(text.includes(typed)); assert.equal(text.includes("answer answer"), true); assert.match(leftOut, /: the middle of one long message\.$/); assert.ok(text.includes("START paste") && text.includes("LAST-paste"));
});

test("however small the budget, it is kept, and the newest of the person's turns are the last to go", () => {
  for (const budget of [9000, 4000, 1500]) {
    const { text, leftOut } = material([busy(), repo({ name: "other" })], budget);
    assert.ok(text.length <= budget, `${text.length} > ${budget}`); assert.ok(leftOut);
  }
  const { text, leftOut } = material([busy()], 4000);
  assert.deepEqual(has(text, "OWN 0", "OWN 9"), [false, true]); assert.match(leftOut, /of the oldest turns\.$/);
  const endless = repo({ turns: [], commits: [], notes: Array.from({ length: 400 }, (_, i) => ({ path: `docs/adr/${i}.md`, text: long(900) })) });
  assert.ok(material([endless], 5000).text.length <= 5000);
});

test("words a program put in the person's place are not the person's", () => {
  const { text } = material([repo({ turns: [turn({ ask: "Base directory for this skill: /x\nDo this" }), turn({ ask: "This session is being continued from a previous conversation" }), turn({ ask: "<command-name>/compact" })] })]);
  assert.doesNotMatch(text, /OWNER:/); assert.equal(text.split("(background work reported back)").length, 4);
});

test("the budget grows with the span up to its limit; middleOut keeps both ends", () => {
  assert.equal(budgetFor(DAY), 130_000); assert.equal(budgetFor(3 * DAY), 225_000); assert.equal(budgetFor(30 * DAY), BUDGET_CHARS);
  const cut = middleOut(`HEAD${"x".repeat(1000)}TAIL`, 200);
  assert.ok(cut.length <= 200); assert.match(cut, /^HEAD/); assert.match(cut, /TAIL$/); assert.equal(middleOut("abc", 3), "abc");
});
