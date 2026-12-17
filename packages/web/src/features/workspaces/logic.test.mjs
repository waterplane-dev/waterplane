import test from "node:test";
import assert from "node:assert/strict";
import { cutWords, nameRefusal, promoteDone, promoteMissing, promoteSteps, startWords, topicSub, topicVerdict, topicsIn } from "./logic.ts";

const T = [
  { name: "taxes-2026", mtime: 3000, outboxCount: 2 },
  { name: "trip-lisbon", mtime: 2000, outboxCount: 0 },
  { name: "recipes", mtime: 1000, outboxCount: 1 },
];

test("R-workspaces-004: an exact existing topic is reused, other words make a new folder, blank says nothing", () => {
  assert.deepEqual(topicVerdict("  ", T), { kind: "empty" });
  assert.deepEqual(topicVerdict("trip-lisbon", T), { kind: "reuse", name: "trip-lisbon" });
  assert.deepEqual(topicVerdict("Trip to Porto", T), { kind: "new", typed: "Trip to Porto" });
  assert.match(startWords({ kind: "new", typed: "x" }), /new folder/);
  assert.match(startWords({ kind: "reuse", name: "x" }), /Continues/);
});

test("a count is a filter: the 'new files' cut keeps exactly the topics the chip counted", () => {
  const cut = topicsIn(T, "new");
  assert.deepEqual(cut.map((t) => t.name), ["taxes-2026", "recipes"]);
  assert.equal(topicsIn(T, null).length, 3);
  assert.equal(cutWords(cut.length, T.length), "2 of 3 topics");
  assert.equal(cutWords(3, 3), null);
});

test("a topic row says its new files with their noun", () => {
  assert.match(topicSub(T[0], 4000), /2 new files/);
  assert.match(topicSub(T[2], 4000), /1 new file$/);
  assert.doesNotMatch(topicSub(T[1], 4000), /new file/);
});

import { newWorkspaceMissing, workspacePath } from "./logic.ts";

test("R-workspaces-001: a new workspace is a named folder under the first code folder; a bad name is said, not greyed", () => {
  assert.equal(workspacePath("/home/me/dev, /other", "Research "), "/home/me/dev/Research");
  assert.equal(newWorkspaceMissing("", "/d"), "name the workspace first");
  assert.match(newWorkspaceMissing("a/b", "/d"), /slashes/);
  assert.equal(newWorkspaceMissing("Research", "/d"), "");
  assert.match(newWorkspaceMissing("Research", ""), /has not said/);
});

test("R-workspaces-005: the repo name is one folder name, said not greyed; the steps and receipt tell the truth", () => {
  assert.equal(promoteMissing("garden-app"), "");
  assert.match(promoteMissing("  "), /needs a name/);
  for (const bad of ["a/b", "..", "x..y", "c:d", "a\0b"]) assert.match(promoteMissing(bad), /folder name/, bad);
  assert.match(promoteMissing(".hidden"), /dot/);
  // One rule, both ends: the phone says what the host (`folderNameRefusal`) would refuse.
  assert.equal(promoteMissing("x".repeat(81)), "that name is too long");
  const steps = promoteSteps("garden", "garden-app", true).join(" ");
  assert.match(steps, /garden-app/); assert.match(steps, /no remote/); assert.match(steps, /keeps its saved history/);
  assert.match(promoteSteps("garden", " ", false).join(" "), /no history/);
  assert.match(promoteDone("garden-app", "/r/garden-app"), /at \/r\/garden-app.*git remote add.*nothing was pushed/);
  assert.match(promoteDone("x", ""), /beside the workspace/);
});

test("R-workspaces-005: a refusal about the repo's name keeps the name field, one about the topic does not", () => {
  const taken = "There is already a folder called budget beside the workspace. Pick another name.";
  assert.equal(nameRefusal(taken, "budget"), true);
  assert.equal(nameRefusal("A repo name is a folder name, not a path.", "a/b"), true);
  assert.equal(nameRefusal("A session is still open in budget. Close it first, then make it a repo.", "budget"), false);
  assert.equal(nameRefusal("That is not a workspace.", "budget"), false);
});
