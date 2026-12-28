/**
 * Which text of a turn is its answer, what that answer asks at its end, and whether it is English
 * (`shared/answer.mts`).
 *
 *     node --test packages/extensions/read-aloud/web/answer.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerOf, answerText, closingQuestion, looksEnglish } from "../shared/answer.mts";

const text = (words, w = "lamp") => ({ kind: "text", text: Array(words).fill(w).join(" ") });
const tool = { kind: "tool", id: "t", name: "Bash", label: "ls" };
const turn = (...blocks) => ({ id: "u1", n: 1, prompt: "", promptLabel: "", blocks, toolCount: 0, files: [], sidechains: 0 });
const blocks = (...b) => answerOf(turn(...b)).map((p) => p.block);

test("the answer is the text after the last tool call, never thinking or terminal text", () => {
  assert.deepEqual(blocks(text(80), tool, { kind: "thinking", text: "hm" }, text(30), { kind: "screen", text: "x" }, text(5)), [3, 5]);
  assert.deepEqual(blocks(text(3)), [0], "a short answer is still the answer");
  assert.deepEqual(blocks(tool, tool), []);
  assert.deepEqual(blocks(), []);
  assert.deepEqual(blocks({ kind: "text", text: "  \n" }), []);
});

test("a sign-off brings the answer before it along, in order; narration it does not", () => {
  assert.deepEqual(blocks(text(70), tool, text(10), tool, text(24)), [0, 4]);
  assert.deepEqual(blocks(text(70), tool, text(65), tool, text(24)), [2, 4], "the nearest one");
  assert.deepEqual(blocks(text(59), tool, text(24)), [2]);
  assert.deepEqual(blocks(text(70), tool, text(25)), [2]);
});

test("a turn that ended on a tool call: its last real text, not what was said between two calls", () => {
  assert.deepEqual(blocks(text(30), tool), [0]);
  assert.deepEqual(blocks(text(8), tool), []);
});

test("the parts are one markdown text", () => {
  assert.equal(answerText([{ block: 0, text: "# A\n" }, { block: 2, text: "- b" }]), "# A\n\n- b");
});

const asks = (md, question) => assert.equal(closingQuestion(md), question, md);

test("the question that ends the answer, word for word without the marks, code spans aside", () => {
  asks("The lamp is **out**.\n\nShould I order `lamp-3000` from [the shop](https://x.y), or wait?", "Should I order `lamp-3000` from the shop, or wait?");
  asks("The lamp is out. Shall I order one? You would have to sign for it.", "Shall I order one?");
  asks("All done.\n\nShould I order one?\n\nAnd which colour do you want?", "Should I order one? And which colour do you want?");
  asks("Should I order one?\n\nThe old one is still in the shed.", "Should I order one?");
  // A code span keeps its marks: the question is read as markdown again, where a bare "~" would be dropped.
  asks("Should I run `rm -rf ~`?", "Should I run `rm -rf ~`?");
  asks("Want me to run this?\n\n```sh\nlamp on\n```", "Want me to run this?");
});

test("a closing list of questions is kept whole, its numbers in words", () => {
  asks("The lamp is out.\n\n**Questions:**\n1. The shop closes at 6. Should I call today?\n2. Red or `white`?", "One: The shop closes at 6. Should I call today? Two: Red or `white`?");
  asks("Text.\n\n## Decisions for you\n- Red or white\n- Today or tomorrow", "Red or white. Today or tomorrow.");
  asks("Before I go on:\n- Is the shop open?\n- Who pays?", "Is the shop open? Who pays?");
  asks("Which one should I take?\n1. The red one\n2. The white one", "Which one should I take? One: The red one. Two: The white one.");
});

test("what is not asked of the reader at the end is no question", () => {
  for (const md of [
    "Why is the lamp out? The oil ran dry.\n\nI filled it up and it burns again.",
    "**Why did it go out?**\n- The oil ran dry\n- The wick was old",
    "Why does this matter? Because nothing else warns the boats.",
    "What changed?\n\nThe lamp is new.",
    "> Should I order one?",
    "## Decisions made\n- The red lamp\n- Delivery tomorrow",
    "Open questions:\n- Why the oil ran dry\n- How long the wick lasts",
    "There are no open questions.\n- the lamp burns",
    "Tell me when the lamp is there.",
    "## Which one should I take?",
    "",
  ]) asks(md, null);
});

test("another language is noticed, English with code or a few foreign words is not", () => {
  const en = "The lamp in the east tower is out and nobody has called the keeper, so I ordered a new one for you.";
  for (const t of [en, "", "ok", "Fertig.", `${en} It says "Nicht verbunden" when the strap is off.`, "`der die das und ist nicht ein` is the list", "```\nder und die und das und ist nicht\n```\nDone."]) assert.equal(looksEnglish(t), true, t);
  for (const t of [
    "Die Lampe im Turm ist aus und niemand hat den Wärter angerufen, also habe ich für dich eine neue bestellt.",
    "La lampe de la tour est éteinte et personne n'a appelé le gardien, donc une nouvelle est commandée pour vous.",
    "La lámpara de la torre está apagada y nadie llamó al guardián, por eso pedí una nueva para el faro.",
    "La lampada della torre è spenta e non hanno chiamato il guardiano, quindi una nuova è in arrivo per il faro.",
    "A lâmpada da torre está apagada e não chamaram o guarda, por isso uma nova foi pedida para você.",
    "De lamp in de toren is uit en het is niet duidelijk wie de wachter belt, dus er komt een nieuwe voor je.",
  ]) assert.equal(looksEnglish(t), false, t);
});
