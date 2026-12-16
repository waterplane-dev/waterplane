/**
 * claude 2.1.348 draws the hint in its EMPTY composer in an explicit grey, not dim. Read as typed words it
 * refused every send into a new session, for ever ("the desk's input box already holds text"). The bytes
 * are the real ones, measured 2026-12-16 in a light theme; what a person types is in the default colour.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyHealth, healthSentence, observe, signalVerdict } from "@waterplane/shared";
import { litText, renderCells } from "../dist/render.js";
import { CLAUDE_COMPOSER, composerAnchorsFor, composerReading } from "../dist/composer.js";
import { cliSuggestionOf } from "../dist/clisuggest.js";
import { foreignInComposer, composerHoldsOnlyHint, noteFirstComposer } from "../dist/deliver/deliverscreen.js";
import { resolveBackend } from "../dist/backends/index.js";

const fg = (r, g, b, s) => `\x1b[38;2;${r};${g};${b}m${s}\x1b[39m`;
const GREY = (s) => fg(95, 95, 95, s);
const RULE = fg(138, 138, 138, "─".repeat(70));
const screen = (box, cursor = "❯", top = RULE) => `\x1b[H\x1b[2J  done\r\n\r\n${top}\r\n${cursor} ${box}\r\n${RULE}\r\n  ${fg(128, 76, 0, "⏵⏵ auto mode on")}${GREY(" (shift+tab to cycle) · ← 3 agents")}\r\n`;
const cells = (raw) => renderCells(raw, 70, 0);
const typed = async (raw) => composerReading(await cells(raw), CLAUDE_COMPOSER)?.typed;
const fake = (raw) => ({
  get: () => ({ backend: "claude" }),
  screenText: async () => (await cells(raw)).map((r) => r.text).join("\n"),
  screenCells: async () => cells(raw),
});

test("the grey first-run hint is an empty box: a send into a new session is not refused", async () => {
  const raw = screen(GREY('Try "refactor guards.mjs"'));
  assert.equal(await typed(raw), "");
  assert.equal(await foreignInComposer(fake(raw), "s", "I can not send", []), null);
});

test("what a person typed is still theirs: never typed over", async () => {
  for (const words of ["fix the tests", "/comp", "[Pasted text #1 +12 lines]", `${fg(224, 25, 25, "u")}${fg(76, 76, 179, "t")} about @README.md`]) {
    assert.ok(await typed(screen(words)), words);
    assert.ok(await foreignInComposer(fake(screen(words)), "s", "another prompt", []), words);
    assert.ok(await typed(screen(words, fg(95, 95, 95, "❯"))), `${words}, with the cursor grey as while a turn runs`);
  }
  // Typed words followed by a grey completion: the words stay.
  assert.equal(await typed(screen(`/comp${GREY("act")}`)), "/comp");
  // A theme that spells its text colour out, black or white.
  assert.equal(await typed(screen(fg(255, 255, 255, "mine"))), "mine");
  assert.equal(await typed(screen(fg(0, 0, 0, "mine"))), "mine");
});

test("the grey rules around the box stay rules, a labelled one too", async () => {
  const top = fg(138, 138, 138, `${"─".repeat(58)} ultracode ─`);
  assert.equal(await typed(screen(GREY("next step"), "❯", top)), "");
  assert.equal(await typed(screen("mine", "❯", top)), "mine");
});

test("a grey proposal is offered as one, and our own words drawn grey are a hint, not a copy already typed", async () => {
  const raw = screen(GREY("approved, deploy to staging"));
  const rows = await cells(raw);
  assert.equal(cliSuggestionOf(rows.map((r) => r.text), rows.map((r) => litText(r, CLAUDE_COMPOSER))), "approved, deploy to staging");
  assert.equal(await composerHoldsOnlyHint(fake(raw), "s"), true);
  assert.equal(await composerHoldsOnlyHint(fake(screen("approved, deploy to staging")), "s"), false);
});

test("only claude's composer reads grey as a hint: another TUI's typed words may be grey", async () => {
  assert.equal(composerAnchorsFor(resolveBackend("claude").delivery).greyHint, true);
  const [row] = (await cells(GREY("typed in a grey TUI"))).filter((r) => r.text);
  assert.equal(litText(row, { cursor: /x/, rule: null }), "typed in a grey TUI");
});

test("R-diagnostics-027: a brand-new session that refuses its first prompt is filed once, and one is enough to warn", async () => {
  const filed = [];
  const note = (id, outcome) => filed.push(`${id} ${outcome}`);
  const at = (raw, info) => ({ ...fake(raw), get: () => ({ backend: "claude", ...info }) });
  const hint = screen(GREY('Try "refactor guards.mjs"'));
  await noteFirstComposer(at(hint), "new-ok", null, note);
  for (let i = 0; i < 5; i++) await noteFirstComposer(at(hint), "new-bad", 'Try "x"', note); // the retries
  assert.deepEqual(filed, ["composer.empty good", "composer.empty miss"]);
  // A session that ran a turn may hold a person's draft; a screen with no box proves nothing.
  await noteFirstComposer(at(hint, { lastTurnAt: 5 }), "old", "a draft", note);
  await noteFirstComposer(at("\x1b[H\x1b[2J a menu\r\n"), "no-box", null, note);
  assert.equal(filed.length, 2);

  const h = emptyHealth();
  const sig = observe(h, "composer.empty", "miss", { at: 1000, raw: "the owner's words" });
  assert.equal(signalVerdict(sig, 2000).verdict, "degraded");
  assert.match(healthSentence(sig, 2000), /1 miss in a row/);
  assert.ok(!JSON.stringify(h).includes("owner's words"), "the refused words may be a person's own");
});
