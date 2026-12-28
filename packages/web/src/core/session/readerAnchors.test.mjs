/**
 * From a block in the reader back to the answer's own lines (`readerAnchors.ts` over `Markdown.tsx`'s tags).
 *
 *     node --test packages/web/src/core/session/readerAnchors.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { ANCHOR_LINES, linesMatch, pickList, textAnchor } = await import("./readerAnchors.ts");
const { Markdown } = await import("../../Markdown.tsx");

const ANSWER = `# Harbour lights

The east lamp is out and
the west one flickers.

1. Call the keeper
   on the wall phone.
   - Ask for Mira.
     She has the key.
   - Not before nine.
2. Order a lamp.

> Quoted line one
> and two

| Lamp | State |
|---|---|
| East | out |

\`\`\`sh
echo on
\`\`\`
Last words.

\`\`\`md
# A draft
\`\`\``;

/** Every element of what `Markdown` returns, in document order, with its props. Called, not rendered: it uses no hook
 *  itself, and its table reads a store only a phone has. */
function elements(props) {
  const out = [];
  const walk = (n) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n?.props) return;
    out.push({ type: n.type, props: n.props.outer ?? n.props });
    walk(n.props.children);
  };
  walk(Markdown({ src: ANSWER, q: "", ...props }));
  return out;
}
const tags = (props) => elements(props).filter((e) => e.props["data-l0"] !== undefined)
  .map((e) => ({ l0: e.props["data-l0"], l1: e.props["data-l1"] }));
const words = ({ l0, l1 }) => ANSWER.split("\n").slice(l0 - 1, l1).join("\n");

test("a block's lines are the lines it was written on: heading, paragraph, items, sub-items, quote, table, fence", () => {
  assert.deepEqual(tags(ANCHOR_LINES).map(words), [
    "# Harbour lights",
    "The east lamp is out and\nthe west one flickers.",
    "1. Call the keeper\n   on the wall phone.\n   - Ask for Mira.\n     She has the key.\n   - Not before nine.",
    "   - Ask for Mira.\n     She has the key.",
    "   - Not before nine.",
    "2. Order a lamp.",
    "> Quoted line one\n> and two",
    "| Lamp | State |\n|---|---|\n| East | out |",
    "```sh\necho on\n```",
    "Last words.",
    "```md\n# A draft\n```",
  ]);
});

test("the file viewer's review mode, the other reader of the tags, still gets an item with its whole sublist and no sub-item", () => {
  const review = tags({ lineTag: () => ({}) });
  assert.equal(review.length, 9);
  assert.ok(!review.some((t) => t.l0 === 8 || t.l0 === 10));
  assert.deepEqual(tags({}), [], "and without `lineTag` nothing is tagged");
  assert.deepEqual(tags({ subLines: true }), []);
});

test("the anchors add lines and nothing else: same elements, same classes, one plain box around a markdown fence", () => {
  const look = (e) => [typeof e.type === "string" ? e.type : e.type.name, e.props.className ?? null];
  const plain = elements({}).map(look);
  const anchored = elements(ANCHOR_LINES).map(look).filter(([, c]) => c !== "tr-mdsnip-wrap");
  assert.deepEqual(anchored, plain);
});

test("which blocks a mark's lines mean: the same lines, else those inside, else the one around them", () => {
  const at = (l0, l1) => linesMatch(tags(ANCHOR_LINES), { l0, l1 }).map((i) => words(tags(ANCHOR_LINES)[i]).split("\n")[0]);
  assert.deepEqual(at(8, 9), ["   - Ask for Mira."]);
  assert.deepEqual(at(6, 10), ["1. Call the keeper"], "the item, not its sub-items as well");
  assert.deepEqual(at(1, 4), ["# Harbour lights", "The east lamp is out and"]);
  assert.deepEqual(at(1, 11), ["# Harbour lights", "The east lamp is out and", "1. Call the keeper", "2. Order a lamp."]);
  assert.deepEqual(at(6, 7), ["1. Call the keeper"], "an item's own lines, without its sublist");
  assert.deepEqual(at(9, 9), ["   - Ask for Mira."], "the innermost one");
  assert.deepEqual(at(5, 5), [], "an empty line is no block");
  assert.deepEqual(at(90, 91), []);
});

test("picked blocks come in document order, without what is not an answer, and a quote ticked twice is one", () => {
  const t = (n) => ({ id: `t${n}`, n, blocks: [] });
  const p = (n, block, l0, l1) => ({ turn: t(n), block, l0, l1, text: "" });
  const got = pickList([p(12, 0, 1, 1), null, p(2, 3, 8, 9), p(2, 3, 6, 10), p(2, 1, 40, 40), p(12, 0, 1, 1), null]);
  assert.deepEqual(got.map((x) => [x.turn.n, x.block, x.l0]), [[2, 1, 40], [2, 3, 6], [2, 3, 8], [12, 0, 1]]);
  assert.deepEqual(pickList([null, null]), [], "nothing left: the bar says why instead of running anything");
});

test("only an answer's text block is an anchor: never thinking, a prompt, a summary or a tool result", () => {
  const turn = { id: "t:1", n: 1, blocks: [] };
  const { "data-turn": id, "data-block": block } = textAnchor(turn, 4);
  assert.deepEqual([id, block], ["t:1", 4]);
  const src = ["TvBlocks.tsx", "TvTurn.tsx", "TvXMsg.tsx", "TvTail.tsx", "tvParts.tsx"]
    .map((f) => readFileSync(new URL(`../../transcript/${f}`, import.meta.url), "utf8")).join("\n");
  assert.equal(src.match(/\{\.\.\.textAnchor\(/g)?.length, 1);
  assert.equal(src.match(/\{\.\.\.ANCHOR_LINES\}/g)?.length, 1);
  assert.match(src, /if \(b\.kind === "text"\) return <div className="tr-say" \{\.\.\.textAnchor\(t, row\.i\)\}/);
});
