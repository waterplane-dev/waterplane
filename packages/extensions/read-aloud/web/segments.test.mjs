/**
 * An answer cut into what is read (`shared/segments.mts` over `shared/markdown.mts`): which blocks, on which
 * source lines, sentence by sentence, and never a clip too long to send. The lines are checked against the
 * reader itself (`packages/web/src/Markdown.tsx`, run here), because a mark set on them is drawn there.
 *
 *     node --test packages/extensions/read-aloud/web/segments.test.mjs
 */
import "../../../../scripts/lib-tsload.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { plainSegments, spokenWords, toSegments } from "../shared/segments.mts";
import { unitsOf } from "../shared/markdown.mts";
import { SAY_MAX_CHARS } from "../shared/wire.mts";

const { Markdown } = await import("../../../web/src/Markdown.tsx");

const says = (md, opts) => toSegments(md, opts).map((s) => s.say);
const shows = (md, opts) => toSegments(md, opts).map((s) => s.show);
/** The line ranges the reader tags, in order, without repeats. */
const readerLines = (src) => {
  const out = [];
  // Called, not rendered: `Markdown` uses no hook itself, and its table reads a store only a phone has.
  const walk = (n) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n?.props) return;
    const tag = n.props.outer ?? n.props;
    if (tag["data-l0"] !== undefined) out.push(`${tag["data-l0"]}-${tag["data-l1"]}`);
    walk(n.props.children);
  };
  walk(Markdown({ src, q: "", lineTag: () => ({}), subLines: true }));
  return out;
};
const ourLines = (src) => [...new Set(unitsOf(src).map((u) => `${u.l0}-${u.l1}`))];

const EVERYTHING = `# Harbour lights

The east lamp is **out**, and
the west one flickers.
## What to do
1. Call the keeper.
   - His number is on the wall.
   - Ask for Mira.
     She has the key.
2. Order a lamp
   from the usual shop.
3) Wait.
- one
* two
+ three

  indented text after a gap

> Quoted line one
> and two
>
> - a quoted item

| Lamp | State |
|---|---|
| East | out |
| West | flickers |
Straight after the table.
\`\`\`sh
echo "| not | a table |"
\`\`\`
Text after a fence.
\`\`\`md
# A draft
With words.
\`\`\`

<!-- a note
to nobody -->
Last <!-- hidden --> words.
#not a heading
a | b
10. Ten
11. Eleven
- then a bullet`;

test("the blocks stand on the lines the reader gives them", () => {
  assert.deepEqual(ourLines(EVERYTHING), readerLines(EVERYTHING));
  for (const src of ["", "\n\n", "one", "a\n\n\nb\n", "- a\n\n- b\n  c\n\n  d", "```\nopen fence", "x ```y``` z\n\nw", "|a|b|\n|-|-|\n", "  - a\n- b\n    - c", "> a\nb\n> c", "---\n***\n- x\n---", "a\r\n\r\n- b\r\n- c"]) {
    assert.deepEqual(ourLines(src), [...new Set(readerLines(src))], JSON.stringify(src));
  }
});

test("one sentence is one segment, on its block's lines, with a pause where the block ends", () => {
  assert.deepEqual(toSegments("The lamp in the east tower is out.\nThe one in the west tower still flickers.\n\n- Nobody has called the keeper yet.", { block: 3 }), [
    { say: "The lamp in the east tower is out.", show: "The lamp in the east tower is out.", at: { block: 3, l0: 1, l1: 2 } },
    { say: "The one in the west tower still flickers.", show: "The one in the west tower still flickers.", at: { block: 3, l0: 1, l1: 2 }, gapMs: 400 },
    { say: "Nobody has called the keeper yet.", show: "Nobody has called the keeper yet.", at: { block: 3, l0: 4, l1: 4 }, gapMs: 250 },
  ]);
  assert.equal(toSegments("Words.")[0].at, undefined, "no block given, no place claimed");
  assert.ok(toSegments("# A heading\n\nwords")[0].gapMs > toSegments("# A heading\n\nwords")[1].gapMs);
});

test("a tiny sentence is said with its neighbour, never with another block's", () => {
  assert.deepEqual(says("No. The lamp in the east tower is still out today.\n\nYes.\n\n- One\n- Two"), [
    "No. The lamp in the east tower is still out today.", "Yes.", "One.", "Two.",
  ]);
});

test("a full stop inside a name, a number or a short form ends nothing", () => {
  for (const one of [
    "Version 3.2.120 costs $1.50 more than config.yml says it should cost.",
    "Take a lamp, e.g. The Beacon, or a lantern, i.e. The Old One, from the shed.",
    "Ask J. Smith or Dr. Jones whether the lamp of the U.S. Coast Guard is free.",
    "It weighs approx. 5 kg vs. 4 kg for the older one from the harbour shed.",
    "Run `lamp.on(). Wait. Then lamp.off()` in the shed and wait for the light.",
  ]) assert.equal(toSegments(one).length, 1, one);
  assert.deepEqual(shows("We need lamps, wicks, oil, matches, etc. The shed has none of these things."), [
    "We need lamps, wicks, oil, matches, etc.", "The shed has none of these things.",
  ]);
  assert.equal(says('He said "The lamp in the tower is out." Then he went home to the harbour and slept.').length, 2);
});

test("a long sentence is cut where one would breathe, and every part fits a clip", () => {
  const long = `The keeper ${"walked along the harbour wall and looked at the sea, ".repeat(9)}and went home.`;
  const parts = toSegments(long);
  assert.ok(parts.length > 1);
  for (const p of parts.slice(0, -1)) assert.match(p.say, /,$/);
  assert.equal(parts.map((p) => p.show).join(" "), long);
  const endless = toSegments(`${"lamp".repeat(300)} and \`${"x".repeat(900)}\``);
  for (const p of [...parts, ...endless]) assert.ok(p.say.length <= SAY_MAX_CHARS && p.say.length > 0);
});

test("a list keeps its numbers, in words", () => {
  assert.deepEqual(says("3. Order a lamp for the tower\n4. Call the keeper at home\n   - His number is on the wall\n- [ ] Buy oil\n- [x] Buy wicks"), [
    "Three: Order a lamp for the tower.", "Four: Call the keeper at home.", "His number is on the wall.", "Still to do: Buy oil.", "Done: Buy wicks.",
  ]);
  assert.equal(shows("1. Order a lamp for the tower")[0], "1. Order a lamp for the tower");
});

test("R-voice-009: code, diagrams, big tables and pictures are announced, not read", () => {
  assert.deepEqual(says("```sh\nrm lamp\n```\n\n```mermaid\na-->b\n```\n\n![the tower at night](.claude/outbox/tower.png)"), [
    "There is a code block on the screen.", "There is a diagram on the screen.", "a picture on the screen, the tower at night.",
  ]);
  const wide = "| a | b | c | d |\n|---|---|---|---|\n| 1 | 2 | 3 | 4 |";
  const tall = `| a | b |\n|---|---|\n${"| 1 | 2 |\n".repeat(12)}`;
  assert.deepEqual(says(`${wide}\n\n${tall}`), ["There is a table with one row on the screen.", "There is a table with twelve rows on the screen."]);
});

test("a small table is read row by row with its column names", () => {
  assert.deepEqual(says("| Lamp | Hours left | Safe |\n|---|--:|:-:|\n| **East** | 12 | ✅ |\n| West | — | ❌ |"), [
    "Lamp: East. Hours left: twelve. Safe: yes.", "West. Safe: no.",
  ]);
});

test("links, paths and code spans are said as a person would call them", () => {
  assert.deepEqual(says([
    "Read [the lamp guide](https://lamps.example/guide) or https://www.lamps.example/a/b?c=1.",
    "It is in `packages/web/src/lampRoom.test.mjs` and in docs/lamps/east-tower.md.",
    "The `num_lamps` value is 4096 and `isLampOn()` is `!ready`.",
    "Run `npm run test:lamps` with `--no-oil`, or type `/light`.",
    "The model `llama3.1:8b` ran at commit `c1b7824`, port `8770`.",
    "This `if (a) { b(); } else { c(); }` is long.",
  ].join("\n\n")), [
    "Read the lamp guide or a link to lamps dot example.",
    "It is in lamp Room test and in east tower.",
    "The num lamps value is four thousand ninety-six and is Lamp On is not ready.",
    "Run npm run test lamps with no oil, or type slash light.",
    "The model llama three point one eight b ran at commit a hash on the screen, port eight seven seven zero.",
    "This a piece of code on the screen is long.",
  ]);
  assert.equal(shows("It is in `packages/web/lamp.ts`, see **here**.")[0], "It is in packages/web/lamp.ts, see here.");
});

test("a quote and a markdown fence are read, a comment and a line of signs are not", () => {
  assert.deepEqual(says("> The lamp is out.\n\n---\n\n<!-- secret -->\n\n```md\n# Draft\n```\n\n🎉\n\n***"), ["The lamp is out.", "Draft."]);
  assert.deepEqual(toSegments("a\n\n> one line of the quote here\n> - and an item of the quote", { block: 0 }).slice(1).map((s) => s.at), [{ block: 0, l0: 3, l1: 4 }, { block: 0, l0: 3, l1: 4 }]);
});

test("from a line on, and only these lines", () => {
  const md = "First block here.\n\n- item one\n  - nested\n- item two\n\nLast block here.";
  assert.deepEqual(shows(md, { from: { l0: 3 } }), ["item one", "nested", "item two", "Last block here."]);
  assert.deepEqual(shows(md, { from: { l0: 6 } }), ["Last block here."], "a line between blocks starts at the next one");
  assert.deepEqual(shows(md, { only: [{ l0: 1, l1: 1 }, { l0: 5, l1: 5 }] }), ["First block here.", "item two"]);
  assert.deepEqual(shows(md, { from: { l0: 99 } }), []);
});

test("one sub-item is read without the item around it, and that item with all it holds", () => {
  const md = "- outer\n  goes on\n  - first\n  - second\n    goes on\n- next\n\n> - outer\n>   - inner";
  assert.deepEqual(shows(md, { only: [{ l0: 4, l1: 5 }] }), ["second goes on"]);
  assert.deepEqual(shows(md, { only: [{ l0: 1, l1: 5 }] }), ["outer goes on", "first", "second goes on"]);
  assert.deepEqual(shows(md, { from: { l0: 4 } }), ["second goes on", "next", "outer", "inner"]);
  assert.deepEqual(shows(md, { only: [{ l0: 8, l1: 9 }] }), ["outer", "inner"], "a quote is one block");
  assert.deepEqual(toSegments(md, { block: 0 }).slice(0, 3).map((s) => [s.at.l0, s.at.l1]), [[1, 5], [3, 3], [4, 5]]);
});

test("a model's text has no place in the reader; its words are counted as spoken", () => {
  const segs = plainSegments("The lamp in the tower is out.\n\nIt costs $12 to replace it, by tomorrow.");
  assert.deepEqual(segs.map((s) => [s.say, s.at]), [["The lamp in the tower is out.", undefined], ["It costs twelve dollars to replace it, by tomorrow.", undefined]]);
  assert.equal(spokenWords(segs), 16);
  assert.equal(spokenWords([]), 0);
});

test("nothing it is given makes an empty, silent or too long segment, or leaves a digit", () => {
  const bits = ["word ", "Lamp. ", "3.2 ", "`a.b()` ", "**bold", "** ", "\n", "\n\n", "- ", "1. ", "   - ", "| ", "|---|\n", "```", "> ", "# ", "[a](b) ", "https://x.y/z ", "<!--", "-->", "? ", "… ", "🎉", "(", ") ", "a/b ", "src/a.ts:12 ", "e.g. ", "~~x~~ ", "\\*", "$5 ", "x".repeat(400), "lamp, ".repeat(70)];
  let seed = 5;
  const next = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 3000; i++) {
    const md = Array.from({ length: 2 + next(16) }, () => bits[next(bits.length)]).join("");
    const lines = md.split("\n").length;
    for (const s of toSegments(md, { block: 1 })) {
      assert.ok(s.say.length <= SAY_MAX_CHARS && /\p{L}/u.test(s.say) && !/\d/.test(s.say) && s.show.trim(), JSON.stringify([md, s]));
      assert.ok(s.at.l0 >= 1 && s.at.l1 >= s.at.l0 && s.at.l1 <= lines, JSON.stringify([md, s.at]));
    }
  }
});

test("an operator in a code span keeps its meaning, and a not is never lost", () => {
  for (const [code, said] of [
    ["x!=0", "x is not zero."], ["exitCode!==0", "exit Code is not zero."], ["retries>=3", "retries at least three."],
    ["len(s)<=280", "len at most two hundred eighty."], ["n>5", "n more than five."], ["!(isReady)", "not is Ready."],
    ["!$ok", "not ok."], ["Array<string>", "Array string."],
  ]) assert.deepEqual(says(`\`${code}\``), [said], code);
});

test("what a command or a sentence would hit is said, a pattern or a bare target too", () => {
  for (const [md, said] of [
    ["Should I delete `*.log`?", "Should I delete star dot log?"],
    ["I removed dist/*.js and src/**/*.ts.", "I removed dist slash star dot js and src slash star star slash star dot ts."],
    ["I removed *.log and *.tmp files.", "I removed star dot log and star dot tmp files."],
    ["Clear build/* and test-*.mjs now.", "Clear build slash star and test dash star dot mjs now."],
    ["`rm -rf ~`", "rm dash rf tilde."], ["`rm -rf /`", "rm dash rf slash."], ["`rm -rf .`", "rm dash rf dot."],
    ["`rm -rf *`", "rm dash rf star."], ["`git add .`", "git add dot."], ["`rm -rf ./*`", "rm dash rf dot slash star."],
  ]) assert.deepEqual(says(md), [said], md);
});

test("a branch or a remote is said whole, with its slashes as words apart; a file is its name", () => {
  for (const [md, said] of [
    ["Should I run `git reset --hard origin/main`?", "Should I run git reset hard origin main?"],
    ["Push to `upstream/main`?", "Push to upstream main?"],
    ["I deleted `origin/feature/x`.", "I deleted origin feature x."],
    ["Merge `feature/payments` into `release/2.0`.", "Merge feature payments into release two point zero."],
    ["I deleted `origin/feature/my-branch`.", "I deleted origin feature my branch."],
    ["I deleted origin/feature/my-branch today.", "I deleted origin feature, my-branch today."],
    ["See `./scripts/deploy` and `src/lamp.ts:12`.", "See deploy and lamp line twelve."],
  ]) assert.deepEqual(says(md), [said], md);
});

test("the folder etc is named in code, plain text and a path", () => {
  for (const [md, said] of [
    ["I ran `rm -rf /etc` by mistake.", "I ran rm dash rf slash E T C by mistake."],
    ["Do not run `chmod -R 777 /etc`.", "Do not run chmod dash R seven hundred seventy-seven slash E T C."],
    ["Delete the `etc` folder.", "Delete the E T C folder."],
    ["Do not delete `/etc`.", "Do not delete slash E T C."],
  ]) assert.deepEqual(says(md), [said], md);
});

test("+/- in a code span keeps its minus", () => {
  assert.deepEqual(says("It is `+/-5%` off."), ["It is plus or minus five percent off."]);
});

test("only a real tag goes: two comparisons in a sentence keep their signs and words", () => {
  for (const [md, said] of [
    ["Check a<b and c>d now.", "Check a less than b and c greater than d now."],
    ["The <span class=\"lamp\">east</span> lamp<br/>is out.", "The east lamp, is out."],
    ["<details open><summary>Lamps</summary></details>", "Lamps."],
  ]) assert.deepEqual(says(md), [said], md);
});

test("a quoted callout is named", () => {
  assert.deepEqual(says("> [!WARNING]\n> The lamp is hot."), ["Warning. The lamp is hot."]);
});

test("a variable path ending in etc before a full stop is the folder", () => {
  assert.deepEqual(says("Set $PREFIX/etc."), ["Set PREFIX, E T C."]);
});

test("in code as in prose: a ref or a package is said whole, any other path as its last name", () => {
  for (const [md, said] of [
    ["Open `packages/web/src` now.", "Open src now."],
    ["Look at `host/sessions`.", "Look at sessions."],
    ["Push `origin/release/next` now.", "Push origin release next now."],
    ["It imports `@waterplane/shared`.", "It imports at waterplane shared."],
    ["It imports @lamp-co/ui-kit/dist today.", "It imports at lamp-co, ui-kit, dist today."],
    ["The `n/a` rows.", "The n a rows."],
  ]) assert.deepEqual(says(md), [said], md);
});

test("comments that never close stay, and cost no more than their length", () => {
  assert.deepEqual(unitsOf("Lamp <!-- a\nb --> on <!-- never closed").map((u) => u.md), ["Lamp\n on <!-- never closed"]);
  const text = "<!--".repeat(64 * 1024);
  const t0 = performance.now();
  assert.equal(unitsOf(text)[0]?.md, text);
  const ms = performance.now() - t0;
  assert.ok(ms < 700, `256 KB took ${Math.round(ms)} ms`);
});
