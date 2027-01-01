/**
 * **The send sheet's *model* row reaches every path a new session is opened
 * by** — pinned on the source, `createOp.test.mjs`'s posture: these are wiring
 * facts inside a hook that closes over twenty refs, and the failure each one
 * guards is silent (a model somebody picked, dropped on the way to the desktop,
 * and the session starts on the defaults looking perfectly normal).
 *
 *     node --test packages/web/src/core/send/sendlaunch.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
const useSend = read("./useSend.tsx");
// The pure halves `useSend` builds its frames and seeds with — the drafts, the
// re-decide patch and the edit seeds moved there unchanged, so the pins read them too.
const dispatchPlan = read("./dispatchPlan.ts");
const sendSeeds = read("./sendSeeds.ts");

test("a sheet send is never routed through the launch ask: its launch goes over as the override", () => {
  assert.match(read("../../send/useSendSheet.ts"), /onSend\(\{ prompts: final, target, when, sequential, details, launchChosen: true \}\)/,
    "the sheet's button no longer says its *model* row is the launch question");
  // `startSessionWithPrompt`'s 5th argument is the override — `shouldAskLaunch`
  // skips the ask for one, and the hosted gate still runs on it.
  assert.match(useSend, /const chosen = i\.target\.launch \?\? \(i\.launchChosen \? launch : undefined\);/);
  assert.match(useSend, /startSessionWithPrompt\(cwd, [^\n]*, steps, i\.sequential, chosen, i\.target\.resume,/);
});

test("every LATER new session carries the picked launch, gated by wireLaunch", () => {
  // when it's free (a backlog item), a one-off/recurring clock (the schedule's
  // backlog action), a chain (`intent.post`), one-at-a-time sweeps, a re-decided row.
  // The item and the rule are built in `sendDurable.ts` (the set-up page posts them too): `wire` there is
  // this `wireLaunch`, handed over.
  const durable = read("../../sendIntent/sendDurable.ts");
  assert.match(useSend, /repoItemOpts\(i\.target, i\.when, steps, wireLaunch\)/);
  assert.match(useSend, /scheduleEntryOf\(i\.target, i\.when, steps, \{[\s\S]{0,300}?wire: wireLaunch/);
  const wired = [...(useSend.match(/wireLaunch\(i\.target\.launch\)/g) ?? []),
    ...(dispatchPlan.match(/wireLaunch\(i\.target\.launch\)/g) ?? []),
    ...(durable.match(/launch: (?:o\.)?wire\((?:target|t)\.launch\)/g) ?? [])];
  assert.ok(wired.length >= 6, `expected every deferred arm to carry the launch through wireLaunch, found ${wired.length}`);
  assert.match(useSend, /chainDraftOf\(i, w, steps, label, [^\n]*, wireLaunch\)/, "the chain's draft is no longer handed the gate");
  assert.match(dispatchPlan, /\(i\.target\.kind === "repos" \|\| i\.target\.kind === "repo"\) && i\.target\.launch \? \{ launch: wireLaunch/,
    "a chain into a new session drops the model");
  assert.match(useSend, /editPatchOf\(i, steps, editing, wireLaunch\)/, "the re-decide patch is no longer handed the gate");
  assert.match(dispatchPlan, /launch: i\.target\.kind === "repo" \? \(i\.target\.launch \? wireLaunch\(i\.target\.launch\) : null\) : undefined,/,
    "re-deciding a waiting row must send its model absolutely — null is the defaults");
});

test("a row opened for an edit comes back with the launch it has", () => {
  assert.match(sendSeeds, /\.\.\.\(i\.budget \? \{ budget: i\.budget \} : \{\}\), \.\.\.\(i\.launch \? \{ launch: i\.launch \} : \{\}\) \}/,
    "seedFromIntent drops the row's model, so the next save clears it");
  assert.match(sendSeeds, /a\.kind === "backlog" && a\.launch \? \{ launch: a\.launch \}/, "seedFromSchedule drops the rule's model");
});

test("the picker is the launch ask's own, never a fork of it", () => {
  const row = read("../../send/LaunchRow.tsx");
  assert.match(row, /import \{ LaunchPicker, launchOf \} from "\.\.\/LaunchPicker"/);
  assert.doesNotMatch(row, /disabled/, "a control that cannot act says why in text");
});

test("a sheet that another app opened does not send on a tap that was on its way: its first moment is deaf, every other sheet's is not", async () => {
  const { SETTLE_MS, noteShown, settling } = await import("./settle.ts"), theirs = { prompts: ["x"], settle: true }, own = { prompts: ["x"] };
  noteShown(theirs, 1000); noteShown(own, 1000); noteShown(theirs, 5000);
  assert.deepEqual([settling(theirs, 1000), settling(theirs, 999 + SETTLE_MS), settling(theirs, 1000 + SETTLE_MS), settling(own, 1000), settling({ ...theirs }, 1000)], [true, true, false, false, false]);
  const { sameSheet, sheetKeyOf } = await import("./sheetKey.ts"), drawn = { prompts: ["x"], settle: true };
  sheetKeyOf(drawn); assert.equal(settling(drawn), true, "from the moment it is drawn"); assert.equal(settling(sameSheet(drawn, { ...drawn })), false, "what is left after a part went is the person's own");
  assert.match(read("./SendSheetEntry.tsx"), /onSend=\{\(intent\) => \{\n {8}if \(settling\(sendSeed\)\) return false;/, "before anything of a send, and the words stay");
});

test("a seed that comes while the sheet is open starts the sheet over: its own words would go back over the seed's", async () => {
  const { sameSheet, sheetKeyOf } = await import("./sheetKey.ts"), a = { prompts: ["one"] }, b = { prompts: ["one"] };
  assert.equal(sheetKeyOf(a), sheetKeyOf(a)); assert.notEqual(sheetKeyOf(a), sheetKeyOf(b));
  assert.equal(sheetKeyOf(sameSheet(a, { prompts: ["the rest"] })), sheetKeyOf(a), "a send that was cut leaves the sheet as it is");
  const entry = read("./SendSheetEntry.tsx");
  assert.match(entry, /<SendSheet key=\{sheetKeyOf\(sendSeed\)\}/); assert.match(entry, /setSendSeed\(sameSheet\(sendSeed, seedAfterCut\(/);
});
