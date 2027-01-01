// **A bulk verb never skips the queue.**
//
// `intent.run` and `backlog.fire` both reach the host's `runNow`, which skips
// the WHOLE ladder — the budget, one at a time per repo, wait
// until free. That is right for one row a person tapped, and it is how the
// re-time sheet's *run all 4 now, past the budget* once started four agents in
// one worktree at the same second: it sent `intent.run` in a loop. The bulk
// release is `intent.waive` now, which lifts the budget and nothing below it.
//
// This reads the web tree's SOURCE, because the thing it guards is a call
// site — a new loop over `intent.run` is one line in a 16k-line file, and
// review does not see it. The whole tree (not App.tsx alone), so a verb that
// moves into a feature or a core module is still counted, and a copy is two.
// A new single-row caller is a decision: raise the count here in the same
// change and say which tap it is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const src = readdirSync(here, { recursive: true })
  .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.d\.ts$/.test(f))
  .sort()
  .map((f) => readFileSync(new URL(f, new URL(".", import.meta.url)), "utf8"))
  .join("\n");
const count = (needle) => src.split(needle).length - 1;

test("intent.run is sent from one function, and one single-row tap calls it: the Backlog page's", () => {
  assert.equal(count('t: "intent.run"'), 1);
  const at = src.indexOf('t: "intent.run"');
  assert.match(src.slice(Math.max(0, at - 900), at), /export function startIntent\(i: Intent,/, "one item, never a list of them");
  // Its own head and the tap. `features/waiting/verbs.test.mjs` holds that its bulk forms send no `intent.run`.
  assert.equal(count("startIntent("), 2);
});

test("backlog.fire is sent from exactly two single-row taps: the compose strip, and a finished item's do it once more", () => {
  assert.equal(count('t: "backlog.fire"'), 2);
});

test("the re-time sheet's bulk release waives the budget and never fires", () => {
  assert.match(src, /onPastBudget=\{\(h\) => \{\s*if \(liveSendAll\(h\.map\(\(id\) => \(\{ t: "intent\.waive", id, rung: "budget", on: true \}\)\)/);
  assert.doesNotMatch(src, /onRunPastBudget/, "the old verb is gone");
});

// The two other messages that reach `runNow`. This phone sends neither: a rule and an opening start with `intent.run`.
test("schedule.run and launch.run are sent from nowhere", () => {
  assert.equal(count('{ t: "schedule.run"') + count('{ t: "launch.run"'), 0);
});
