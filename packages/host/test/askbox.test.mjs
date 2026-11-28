/**
 * Recovering the options a TALL box scrolled off its own top.
 *
 * A box with six options and a description each does not fit a phone's
 * terminal, so the CLI scrolls its top away and the strict pass publishes a run
 * starting at 4. The card then offered three buttons for a six-option question
 * and said "options above 4 are off the screen" — a question you cannot
 * honestly answer from the phone.
 *
 * The log has the whole list, and its order IS the TUI's numbering (measured on
 * claude 2.1.267: the drawn list is `[...the tool's options, "Other",
 * ("Chat about this")]`, numbered from 1). So the recovery is exact — but only
 * where the two lists can be PROVED to line up, because the alternative to
 * absent here is a button that types the wrong digit.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { askMatches, asksFromCall, descFor, pendingAskQuestions, pickAsk, recoverHead } from "../dist/askbox.js";

const ASK = {
  question: "Which mixing strategies should exist?",
  multi: true,
  options: [
    { label: "All three", desc: "Per speaker, blocks of N, and fully random." },
    { label: "Per speaker only", desc: "One language per character for the whole book." },
    { label: "Blocks of N clips", desc: "Alternate every N clips by media index." },
    { label: "Fully random per clip" },
  ],
};

test("the head comes back with the words the tool wrote", () => {
  const scraped = [{ index: 3, label: "Blocks of N clips" }, { index: 4, label: "Fully random per clip" }];
  const head = recoverHead(ASK, scraped);
  assert.deepEqual(head?.map((o) => o.label), ["All three", "Per speaker only"]);
  assert.equal(head?.[0].desc, ASK.options[0].desc, "the description rides with it");
});

test("a label the terminal cut still proves the alignment", () => {
  const head = recoverHead(ASK, [{ index: 3, label: "Blocks of N cl" }]);
  assert.deepEqual(head?.map((o) => o.label), ["All three", "Per speaker only"]);
});

test("a run already starting at 1 has nothing to recover", () => {
  assert.equal(recoverHead(ASK, [{ index: 1, label: "All three" }, { index: 2, label: "Per speaker only" }]), null);
});

test("a disagreeing shared index refuses — absent, never a wrong number", () => {
  const head = recoverHead(ASK, [{ index: 3, label: "Something the tool never sent" }]);
  assert.equal(head, null);
});

test("a run made only of the TUI's own appended rows overlaps nothing", () => {
  // "Other" and "Chat about this" are drawn after the tool's options and are
  // numbered with them, so a badly scrolled screen can show only those. There
  // is then no shared index to check the alignment against.
  const head = recoverHead(ASK, [{ index: 5, label: "Other" }, { index: 6, label: "Chat about this" }]);
  assert.equal(head, null);
});

test("a log that cannot reach up to this run refuses", () => {
  // The visible run starts at 6 but the tool only ever sent four options, so
  // rows 1..5 are not all the log's to speak for.
  assert.equal(recoverHead(ASK, [{ index: 6, label: "Chat about this" }]), null);
});


// ── WHICH logged question is the box on screen ───────────────────────────
// One `AskUserQuestion` may carry several. Taking the first that overlaps gave
// question 1 for a screen showing question 2, and with it question 1's id (so
// the card never changed), its descriptions, and its first options as the
// "recovered" head a digit would select.
const Q1 = { id: "toolu#0", question: "First?", options: [{ label: "Yes" }, { label: "No" }, { label: "Not sure" }] };
const Q2 = { id: "toolu#1", question: "Second?", options: [{ label: "Yes" }, { label: "No" }, { label: "Later" }] };

test("the unique best match wins", () => {
  assert.equal(pickAsk([Q1, Q2], ["Yes", "No", "Later", "Other"])?.id, "toolu#1");
  assert.equal(pickAsk([Q1, Q2], ["Yes", "No", "Not sure", "Other"])?.id, "toolu#0");
});

test("a tie enriches NOTHING — absent, never the first one that overlapped", () => {
  // The screen shows only the two labels both questions have. It does not say
  // which question it is, and neither may we.
  assert.equal(pickAsk([Q1, Q2], ["Yes", "No", "Other", "Chat about this"]), null);
});

test("a call with one question is unaffected", () => {
  assert.equal(pickAsk([Q1], ["Yes", "No"])?.id, "toolu#0");
  assert.equal(pickAsk([], ["Yes", "No"]), null);
  assert.equal(pickAsk([Q1], ["Totally", "Unrelated"]), null);
});

test("the hook's call stands in for the log's, until the log shows it answered", (t) => {
  const cfg = mkdtempSync(join(tmpdir(), "askcall-"));
  const was = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = cfg;
  t.after(() => { if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was; rmSync(cfg, { recursive: true, force: true }); });
  const call = { id: "toolu_9", input: { questions: [{ question: "Pick?", multiSelect: true, options: [{ label: "A", description: "first" }, { label: "B" }] }] } };
  const dir = join(cfg, "projects", "-repo");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "c1.jsonl"), JSON.stringify({ type: "user", message: { content: "hi" } }) + "\n");
  const asks = asksFromCall("/repo", "c1", call);
  assert.deepEqual(asks, [{ id: "toolu_9#0", question: "Pick?", multi: true, options: [{ label: "A", desc: "first" }, { label: "B" }] }]);
  writeFileSync(join(dir, "c1.jsonl"), JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "toolu_9", content: "ok" }] } }) + "\n");
  assert.deepEqual(asksFromCall("/repo", "c1", call), [], "answered: the box on screen is not this call's");
});


// ── The question as the CLI itself wrote it (moved from scripts/e2e-askbox.mjs) ──
// `AskUserQuestion` is a TOOL CALL: its question, every option label and every
// option's full description are written to the conversation jsonl the moment the
// assistant asks, before anyone answers. The screen's copy is lossy (cut at the
// right edge, cut again by the preview pane, scrolled off on a tall box), which
// leaves the phone showing a one-tap button labelled "A + B + C" with the
// paragraph explaining it nowhere on the device. So the scraped box is ENRICHED
// from the log. Rules, each a way to get it silently wrong:
//   • only a PENDING call counts (a tool_result means that box is gone),
//   • matching is by LABEL, never by index — the TUI appends its own rows
//     ("Type something.", "Chat about this") and a truncated box starts above 1,
//   • a label the terminal cut is a PREFIX of the real one, so containment runs
//     in that direction only,
//   • and nothing here may claim a box it does not recognise.
const CWD = "/Users/x/dev/demo";
const SID = "11111111-2222-3333-4444-555555555555";
const askLine = (id, questions) => JSON.stringify({
  type: "assistant",
  message: { role: "assistant", content: [{ type: "tool_use", id, name: "AskUserQuestion", input: { questions } }] },
});
const resultLine = (id) => JSON.stringify({
  type: "user",
  message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "answered" }] },
});
const noise = JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "thinking about AskUserQuestion" }] } });
const SCOPE = [{
  question: "Which scope should I build?",
  header: "Scope",
  multiSelect: false,
  options: [
    { label: "A + B + C (Recommended)", description: "Persist the closed stack, add an Archive sheet reading the on-disk jsonl per repo." },
    { label: "B only — Archive sheet", description: "New host module listing the CLI's own project logs, tap to resume." },
    { label: "A + C only", description: "Cheap: persist recentlyClosed to <state>/closed.json, raise the caps." },
    { label: "Nothing yet — just the answer", description: "You wanted to know the state of play, not a build." },
  ],
}];

/** A fake config dir whose log for SID holds `lines`; returns a writer. */
function fakeLog(t) {
  const cfg = mkdtempSync(join(tmpdir(), "askbox-log-"));
  const was = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = cfg;
  t.after(() => { if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was; rmSync(cfg, { recursive: true, force: true }); });
  const dir = join(cfg, "projects", CWD.replace(/[^a-zA-Z0-9]/g, "-"));
  mkdirSync(dir, { recursive: true });
  return (...lines) => writeFileSync(join(dir, SID + ".jsonl"), lines.join("\n") + "\n");
}

test("a pending call is the box on screen, with the CLI's own words", (t) => {
  const write = fakeLog(t);
  write(noise, askLine("toolu_1", SCOPE));
  const got = pendingAskQuestions(CWD, SID);
  assert.equal(got.length, 1, "the pending AskUserQuestion is found");
  assert.equal(got[0]?.question, "Which scope should I build?", "the question is the CLI's own, not a scrape");
  assert.equal(got[0]?.header, "Scope", "the header rides along");
  assert.equal(got[0]?.options.length, 4, "every option is there");
  assert.ok(got[0]?.options[0].desc?.startsWith("Persist the closed stack"), "...each with the description the terminal truncated");
  // The one handle on a box that a repaint cannot move (`prompt.ts`'s `sameBox`):
  // the CALL's id and WHICH of its questions this is. The `#n` is load-bearing —
  // one AskUserQuestion may carry several questions and the TUI draws them one at
  // a time, so the tool_use id alone would call two different boxes one box.
  assert.equal(got[0]?.id, "toolu_1#0", `a question is named by its call and its place in it (got ${got[0]?.id})`);
  write(noise, askLine("toolu_multi", [SCOPE[0], { question: "And then?", options: [{ label: "Left" }, { label: "Right" }] }]));
  assert.deepEqual(pendingAskQuestions(CWD, SID).map((q) => q.id), ["toolu_multi#0", "toolu_multi#1"], "two questions of one call are two boxes");
});

test("answered means gone", (t) => {
  // Enriching a box that has been answered would put the previous question's
  // words under the CURRENT one's buttons.
  const write = fakeLog(t);
  write(noise, askLine("toolu_1", SCOPE), resultLine("toolu_1"));
  assert.equal(pendingAskQuestions(CWD, SID).length, 0, "an answered call is not pending");
});

test("the newest pending call wins", (t) => {
  // A box re-asked after a refusal leaves the older one stranded in the same window.
  const write = fakeLog(t);
  const OTHER = [{ question: "Delete it?", options: [{ label: "Yes", description: "Gone." }, { label: "No", description: "Kept." }] }];
  write(askLine("toolu_1", OTHER), askLine("toolu_2", SCOPE));
  assert.equal(pendingAskQuestions(CWD, SID)[0]?.question, "Which scope should I build?", "the newest pending call wins");
});

test("no conversation id, or no log, reads nothing rather than guessing", (t) => {
  fakeLog(t);
  assert.equal(pendingAskQuestions(CWD, undefined).length, 0, "no conversation id ⇒ no enrichment, never a guess");
  assert.equal(pendingAskQuestions(CWD, "no-such-session").length, 0, "a missing log is not an error");
});

test("multiSelect rides along", (t) => {
  // A digit TOGGLES there, which the phone must know.
  const write = fakeLog(t);
  write(askLine("toolu_3", [{ question: "Which?", multiSelect: true, options: [{ label: "One" }, { label: "Two" }] }]));
  assert.equal(pendingAskQuestions(CWD, SID)[0]?.multi, true, "multiSelect is carried");
});

test("matching the logged question to the scraped box, by label", (t) => {
  const write = fakeLog(t);
  write(askLine("toolu_1", SCOPE));
  const q = pendingAskQuestions(CWD, SID)[0];
  // The TUI's own rows are appended after the tool's, and the terminal cut the
  // long labels — this is exactly what `prompt.ts` hands over.
  const SCRAPED = ["A + B + C (Recommended)", "B only — Archive sheet", "A + C only", "Nothing yet — just the answer", "Type something.", "Chat about this"];
  assert.ok(askMatches(q, SCRAPED), "the logged question matches the scraped box despite the TUI's extra rows");
  assert.ok(descFor(q, "A + C only")?.startsWith("Cheap:"), "a label finds its own description");
  assert.equal(descFor(q, "Type something."), undefined, "a row the TUI added has none, and invents none");
  // A label the terminal CUT still resolves — containment runs prefix-only, in
  // the direction truncation actually works.
  assert.ok(descFor(q, "Nothing yet — just the ans")?.startsWith("You wanted"), "a label the terminal truncated still finds its description");
  assert.equal(descFor(q, "A + "), undefined, "...but a stub too short to identify anything matches nothing");
  // A different box entirely must not be claimed. One shared label is not
  // enough: two questions in a row can both offer "Yes".
  assert.ok(!askMatches(q, ["Yes", "No"]), "a different box is not claimed");
  const yn = { question: "Delete it?", options: [{ label: "Yes" }, { label: "No" }] };
  assert.ok(!askMatches(yn, ["Yes", "Keep everything", "Cancel"]), "one shared label is not a match");
  assert.ok(askMatches(yn, ["Yes", "No"]), "...both of them is");
});
