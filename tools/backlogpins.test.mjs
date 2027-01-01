/**
 * What the Backlog owes what came before it (docs/notes/backlog-architecture.md): the rules shared with the host's
 * verdicts keep one home, the words left in the old add field stay readable, and starting is one tap.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(new URL("..", import.meta.url).pathname, "packages", "web", "src");
const text = (rel) => readFileSync(join(SRC, rel), "utf8");

test("backlogFilter.ts exports exactly these rules", async () => {
  assert.deepEqual(Object.keys(await import(join(SRC, "backlogFilter.ts"))).sort(), [
    "BL_OFFLINE", "RUN_AGAIN_LABEL", "assessableInCut", "holderOffer", "isFailedRow", "queuedChipHeld", "realLabel",
    "refireOffered", "retimeEligible", "retimeOffClockNote", "retimeQueuedToast", "retimeToast", "runAgainState", "scheduleRuleLabel",
  ]);
});

test("words left in the old add field are offered once more, and go only by a tap", () => {
  assert.match(text("storage/keysView.ts"), /backlogDraft: lsKey\("backlogDraft"\)/, "spelled as it always was");
  const band = text("features/waiting/Bands.tsx");
  assert.match(band, /lsGet\(LS\.backlogDraft\)/);
  assert.match(band, /newItem\(repo, words\); gone\(\);/, "the Send sheet holds them before they are dropped here");
  assert.match(text("features/waiting/listActions.ts"), /lsDel\(LS\.backlogDraft\)/);
});

// It was a confirm into a busy checkout, which disarms on a timer: the owner's tap only ever armed it.
test("starting is one tap, never asked", () => {
  const verbs = text("waiting/verbs.ts");
  for (const id of ["start", "redo", "again"]) assert.doesNotMatch(verbs, new RegExp(`id: "${id}"[^}\\n]*confirm`), id);
});
