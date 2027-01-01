// Which words "Podcast from here" sends, and what it says before the paid tap.
import test from "node:test";
import assert from "node:assert/strict";
import { answerOf, hereAsk, onlyThese, restFrom } from "./fromHereLogic.ts";

const text = (t) => ({ kind: "text", text: t }), tool = { kind: "tool" }, NOW = 9000;
const turn = (id, blocks, over = {}) => ({ id, prompt: `ask ${id}`, endedAt: 1000 * Number(id), blocks, ...over });
const A = turn("1", [text("looking"), tool, text("line one\nline two\n\nline four"), text("more")]);
const B = turn("2", [text("second answer")]), C = turn("3", [text("third, half")]);
const at = (l0, l1 = l0, t = A, block = 2) => ({ turn: t, block, l0, l1 });

test("from the picked line to the end of the conversation", () => {
  assert.deepEqual(restFrom(at(2), [A, B, C], false, NOW), [
    { at: 1000, ask: "ask 1", answer: "line two\n\nline four\n\nmore" }, { at: 2000, ask: "ask 2", answer: "second answer" }, { at: 3000, ask: "ask 3", answer: "third, half" }]);
});
test("a turn that still works counts only when it was picked itself", () => {
  assert.deepEqual(restFrom(at(1), [A, B, C], true, NOW).map((t) => t.ask), ["ask 1", "ask 2"]);
  assert.deepEqual(restFrom(at(1, 1, C, 0), [A, B, C], true, NOW).map((t) => t.answer), ["third, half"]);
});
test("what nobody answered is left out, and a turn the desktop no longer lists stands alone", () => {
  assert.equal(restFrom(at(1), [A, { ...B, marker: "compaction" }, { ...B, queued: true }, turn("4", [tool])], false, NOW).length, 1);
  assert.equal(restFrom(at(1), [B, C], false, NOW).length, 1);
});
test("picked passages stand under their own turn", () => {
  assert.deepEqual(onlyThese([at(1), at(4), at(1, 1, B, 0)], NOW).map((t) => t.answer), ["line one\n\nline four", "second answer"]);
});
test("a sign-off after the last tool call is not the answer", () => {
  assert.equal(answerOf(turn("1", [text("the plan"), tool, text("Done.")])), "the plan\n\nDone.");
  assert.equal(answerOf(turn("1", [text("looking"), tool, text("word ".repeat(30))])), "word ".repeat(30).trim());
});
test("before the paid tap: what it is about, who writes, and whether it can be heard", () => {
  const w = { choice: "best", name: "Claude Opus 5.6", goes: "The words go to Anthropic", price: "about $0.50" }, s = { last: { voices: "two" }, voiceWhy: null }, t = { at: 1, ask: "", answer: "x" };
  assert.match(hereAsk([t], false, s, w).lines[0], /^Two voices talk you through the rest of this answer\./);
  assert.match(hereAsk([t, t], false, s, w).lines[0], /and the one after it\./); assert.match(hereAsk([t, t, t], false, s, w).lines[0], /and the 2 answers after it\./);
  assert.match(hereAsk([t], true, { ...s, voiceWhy: "No voice yet." }, w).lines[0], /the parts you picked\. It will be there to read, not to hear: No voice yet\./);
  assert.match(hereAsk([t], false, s, w).lines[1], /^Claude Opus 5\.6 writes it for about \$0\.\d\d\. The words go to Anthropic\.$/);
});
