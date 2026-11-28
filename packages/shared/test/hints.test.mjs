// Button hints: the rule that decides whether a tap is spent on an explanation (moved from
// scripts/e2e-hints.mjs, which never booted a host).
//
// Worth pinning because both failure directions are SILENT. Too eager and a fresh install
// becomes a click-through: every one of the app's ~290 buttons wanting an OK before it does
// anything. Too shy and the feature is simply absent: no error, just the row of unlabelled
// icons it was built to explain. Neither shows up anywhere except in someone's hands.
//
// The second half checks something no other test could: that every `data-hint` written into
// the UI names a hint that exists. A typo there is invisible: the button keeps working and
// silently falls back to its own `title`, which is the tooltip a phone never renders.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { decideHint, HINTS } from "../dist/hints.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

// The decision table
const hold = HINTS["queue.hold"];        // curated, interrupts once
const move = HINTS["queue.moveup"];      // curated copy, but never interrupts

test("the decision table: a curated action explains itself once, a plain one never interrupts", () => {
  assert.equal(decideHint({ mode: "first", explain: false, def: hold, seen: false }), "explainThenAct",
    "a curated action explains itself the first time it is tapped");
  assert.equal(decideHint({ mode: "first", explain: false, def: hold, seen: true }), "act",
    "...and never again once it has been read");
  assert.equal(decideHint({ mode: "first", explain: false, def: move, seen: false }), "act",
    "a hint without `confirm` never interrupts a tap, however many times");
  assert.equal(decideHint({ mode: "first", explain: false, def: undefined, seen: false }), "act",
    "a button with no hint at all is untouched");
  assert.equal(decideHint({ mode: "press", explain: false, def: hold, seen: false }), "act",
    "in long-press-only mode nothing interrupts a tap");
  assert.equal(decideHint({ mode: "off", explain: false, def: hold, seen: false }), "act",
    "...and \u201coff\u201d is off");
});

// Explain mode is switched on deliberately, seconds before the tap. A mode the user just
// enabled that silently did nothing would be worse than no feature at all, so it outranks
// every other state, including "off" and "already seen".
test("explain mode outranks every other state", () => {
  assert.equal(decideHint({ mode: "press", explain: true, def: move, seen: true }), "explain",
    "explain mode explains an action that never interrupts, and one already seen");
  assert.equal(decideHint({ mode: "off", explain: true, def: hold, seen: true }), "explain",
    "...and outranks \u201coff\u201d, which is the state it is the way out of");
  assert.equal(decideHint({ mode: "first", explain: true, def: hold, seen: false }), "explain",
    "explain mode never offers to go ahead: the tap buys the answer, not the action");
  assert.equal(decideHint({ mode: "first", explain: true, def: undefined, seen: false }), "act",
    "...but it cannot explain a button that has nothing to say, so that tap still acts");
});

// An `askAgain` entry (the logo) interrupts in the default mode too, until told not to.
test("R-tabs-020: the logo explains itself on a tap, long-press mode included", () => {
  const ask = HINTS["tabs.logo"];
  assert.ok(
    decideHint({ mode: "press", explain: false, def: ask, seen: false }) === "explainThenAct"
    && decideHint({ mode: "first", explain: false, def: ask, seen: false }) === "explainThenAct",
    "R-tabs-020: the logo explains itself on a tap, long-press mode included");
  assert.equal(decideHint({ mode: "press", explain: false, def: ask, seen: true }), "act",
    "...and never again once the person said so");
  assert.equal(decideHint({ mode: "off", explain: false, def: ask, seen: false }), "act", "...and not with hints off");
  assert.equal(Object.keys(HINTS).filter((k) => HINTS[k].askAgain).join(), "tabs.logo", "it is the only one");
});

// The catalog itself
test("the catalog: a curated few interrupt, and each owes the person more than a caption", () => {
  const ids = Object.keys(HINTS);
  const confirming = ids.filter((k) => HINTS[k].confirm);
  assert.ok(confirming.length > 0 && confirming.length <= 40,
    `only a curated few interrupt a tap (${confirming.length} of ${ids.length})`);
  assert.ok(ids.every((k) => HINTS[k].title && HINTS[k].what),
    "every hint says both what it is called and what it does");
  // A hint that interrupts has bought a whole tap; it owes more than a caption.
  assert.ok(confirming.every((k) => (HINTS[k].what + (HINTS[k].when ?? "")).length >= 120),
    "every interrupting hint earns the interruption (says when, or why not)");
  assert.ok(ids.every((k) => !/\bthis button\b/i.test(HINTS[k].what)),
    "no hint describes itself as \u201cthis button\u201d");
});

// The repo-health cards explain a screen whose whole discipline is that it holds no opinion:
// `tools/repohealth.mjs` fails its own build if "good", "bad", "healthy" or "grade" appears in
// what it writes, and `repoHealthWords.test.mjs` extends that ban to every sentence the phone
// draws. A help card sits one tap under those sentences and was outside both, and a card is the
// easiest place of all for a verdict to arrive, because explaining a metric is exactly when one
// wants to say what a high number means. The first draft said a rising re-touch rate "gets
// worse", one tap under an arrow drawn in `currentColor` precisely so that nothing on screen
// decides which direction is the bad one.
test("no repo-health card carries a verdict", () => {
  const RH = Object.keys(HINTS).filter((k) => k.startsWith("repohealth."));
  const VERDICT = ["score", "grade", "healthy", "unhealthy", "good", "bad", "should", "worse", "better"];
  const verdicts = RH.flatMap((k) => {
    const text = `${HINTS[k].title} ${HINTS[k].what} ${HINTS[k].when ?? ""}`;
    return VERDICT.filter((w) => new RegExp(`\\b${w}\\b`, "i").test(text)).map((w) => `${k}: "${w}"`);
  });
  assert.ok(RH.length > 0 && verdicts.length === 0,
    verdicts.length
      ? `no repo-health card carries a verdict, found ${verdicts.join(", ")}`
      : `no repo-health card carries a verdict (${RH.length} cards checked)`);
});

// Every data-hint in the UI names a real one. Every id carries a "." or a ":" by construction,
// which is what makes a DYNAMIC attribute (`data-hint={mode === "idle" ? "compose.idle" : ...}`)
// readable from source at all: the ids in the expression are separable from the ordinary
// strings around them.
test("every data-hint in the UI names a hint that exists", () => {
  assert.ok(Object.keys(HINTS).every((k) => /[.:]/.test(k)), "every hint id is shaped like an id");

  const SRC = join(ROOT, "packages/web/src");
  const used = new Map();
  // Recursive: a sheet under `features/<name>/` names hints like any other.
  for (const f of readdirSync(SRC, { recursive: true }).filter((n) => n.endsWith(".tsx") || n.endsWith(".ts"))) {
    const text = readFileSync(join(SRC, f), "utf8");
    for (const m of text.matchAll(/data-hint="([^"]+)"/g)) used.set(m[1], f);
    for (const m of text.matchAll(/data-hint=\{([^}]*)\}/g)) {
      for (const q of m[1].matchAll(/"([^"]*[.:][^"]*)"/g)) used.set(q[1], f);
    }
    // `HintChip` carries the id as a PROP and puts it on `data-hint` itself, so the two patterns
    // above see `data-hint={id}` (a variable) and none of the ids the chips actually name. Left
    // unscanned, renaming a def would make every one of those chips vanish (the chip renders
    // nothing rather than a dead tap) with no test saying so.
    for (const m of text.matchAll(/<HintChip\b[^>]*?\bid="([^"]+)"/g)) used.set(m[1], f);
    // ...and a component that takes an id and hands it to a chip further down
    // (`<MagnitudeCurve hint="...">`) is the same hole one level deeper. Any `hint="..."` whose
    // value is shaped like an id (the `.`/`:` rule above) is one of these.
    for (const m of text.matchAll(/\bhint="([^"]*[.:][^"]*)"/g)) used.set(m[1], f);
  }
  assert.ok(used.size >= 20, `the UI actually names hints (${used.size} attributes found)`);
  const unknown = [...used].filter(([id]) => !HINTS[id]);
  assert.ok(unknown.length === 0,
    `every data-hint names a real hint, missing: ${unknown.map(([i, f]) => `${i} (${f})`).join(", ")}`);

  // The registry may describe things by `title` fallback only, so unused entries are fine,
  // except the toolbar ones, which exist because `renderToolbarItem` looks them up by id.
  // The catalog lives in `toolbar.ts`. A name is a literal or a shared constant
  // (`TITLE.waiting`): a constant name is still an item.
  const app = readFileSync(join(SRC, "toolbar.ts"), "utf8");
  const toolbarIds = [...app.matchAll(/\{ id: "([a-z]+)", name: (?:"[^"]*"|[A-Za-z_.]+), Icon:/g)].map((m) => m[1]);
  assert.ok(toolbarIds.length > 10, `read the toolbar catalog (${toolbarIds.length} items)`);
  const strayToolbarHints = Object.keys(HINTS).filter((k) => k.startsWith("toolbar:") && !toolbarIds.includes(k.slice(8)));
  assert.ok(strayToolbarHints.length === 0,
    `a toolbar hint names an item that no longer exists: ${strayToolbarHints.join(", ")}`);
});

// The dismissal has to be able to follow the user.
test("dismissals are on the synced allow-list", () => {
  const synced = readFileSync(join(ROOT, "packages/shared/src/settings.ts"), "utf8");
  assert.ok(synced.includes(`lsKey("hints")`),
    "dismissals are on the synced allow-list: being re-taught on the desktop is the point of the feature, inverted");
});
