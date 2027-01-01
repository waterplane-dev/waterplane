/**
 * The footer of a sheet opened ON something that waits: a feature's verbs while nothing was changed, cancel and Save
 * from the first change, and the verbs again once it is undone. It fails as a tap on "run now" that drops typed words.
 *
 *     node --test packages/web/src/send/editFoot.test.mjs
 */
import "../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { footVerbs } from "../itemSlot.ts";
import { seedFromIntent, seedFromSchedule } from "../core/send/sendSeeds.ts";
import { resendable, seedFromUnsent } from "../core/send/unsentEdit.ts";
import { editChanges, editTouched } from "../sendIntent.ts";

const verb = (id, tone = "plain") => ({ id, label: id, icon: () => null, tone, run() {} });
const weekly = { kind: "weekly", hour: 9, minute: 0, days: [1], offsetMin: 0 };
const item = { id: "i1", cwd: "/r/app", createdAt: 1, state: "queued", label: "Header", payload: { kind: "prompt", steps: ["fix the header"] }, target: { kind: "repo" }, trigger: { kind: "idle" } };
const seeds = {
  item: seedFromIntent(item),
  rule: seedFromSchedule({ id: "s1", rule: weekly, graceMin: 30, name: "nightly", action: { kind: "backlog", repoDir: "/r/app", text: "run the tests" } }),
  unsent: seedFromUnsent({ ackId: "a1", sessionId: "s9", cwd: "/r/app", text: "and the footer", ts: 1, status: "queued", mode: "input" }, [{ id: "s9", cwd: "/r/app", running: true }], true),
};
const asked = [];
const parts = { Top: () => null, More: () => null, moreWords: () => null, foot: (ref) => { asked.push(ref); return [verb("hold"), verb("delete", "danger"), verb("run", "main"), verb("fourth")]; } };
/** The footer after `change`, asked the way `useEdit.ts` asks. */
const foot = (kind, change = {}, busy = false, slot = parts) => {
  const s = seeds[kind], e = s.edit, i = { prompts: s.prompts, target: s.target, when: s.when, sequential: !!s.sequential, ...change };
  return footVerbs(slot, { kind: e.kind, id: e.kind === "item" ? e.row.id : e.id }, editTouched(editChanges(i, e)), busy).map((v) => v.id);
};

test("unchanged, every kind shows the verbs it was given, three at most, asked by its own key", () => {
  for (const kind of Object.keys(seeds)) assert.deepEqual(foot(kind), ["hold", "delete", "run"], kind);
  assert.deepEqual(asked, [{ kind: "item", id: "i1" }, { kind: "rule", id: "s1" }, { kind: "unsent", id: "a1" }]);
});

test("the first change brings back cancel and Save, whatever it was; undone, the verbs stand there again", () => {
  const details = { name: "Header", category: "", estimate: "", value: "" };
  assert.deepEqual(foot("item", { details }), ["hold", "delete", "run"]);
  assert.deepEqual(foot("item", { details: { ...details, value: "high" } }), []);
  for (const kind of Object.keys(seeds)) {
    const s = seeds[kind];
    assert.deepEqual(foot(kind, { prompts: [`${s.prompts[0]} .claude/inbox/shot.jpg`] }), [], `${kind}: a picture is a change of the words`);
    assert.deepEqual(foot(kind, { prompts: [...s.prompts, "then test it"] }), [], `${kind}: another turn`);
    assert.deepEqual(foot(kind, { target: { kind: "repo", cwd: "/r/other" } }), [], `${kind}: To`);
    assert.deepEqual(foot(kind, { when: { kind: "after", id: "i0" } }), [], `${kind}: When`);
    assert.deepEqual(foot(kind, { prompts: [` ${s.prompts[0]} `, ""] }), ["hold", "delete", "run"], `${kind}: typed and taken back`);
  }
  assert.deepEqual(foot("rule", { when: { ...seeds.rule.when, name: "morning" } }), [], "a rule's own name");
});

test("no feature, no verbs of its own, or a file on its way: cancel and Save", () => {
  assert.deepEqual(foot("item", {}, false, null), []);
  assert.deepEqual(foot("item", {}, false, { ...parts, foot: () => [] }), []);
  assert.deepEqual(foot("item", {}, true), []);
});

test("a refused message may be sent again unchanged; one that may have run may not", () => {
  const msg = (over) => ({ ackId: "a1", sessionId: "s9", cwd: "/r/app", text: "and the footer", ts: 1, status: "failed", mode: "input", ...over });
  const may = (e) => resendable(seedFromUnsent(e, [{ id: "s9", cwd: "/r/app", running: true }], true).edit, [e], 10_000_000);
  assert.equal(may(msg({ failState: "refused", failedAt: 2 })), true);
  assert.equal(may(msg({ mode: "op", op: { t: "session.create", cwd: "/r/app", prompt: "go", ackId: "a1" }, failState: "refused", failedAt: 2 })), true);
  assert.equal(may(msg({ failState: "unconfirmed", failedAt: 2 })), false);
  assert.equal(may(msg({ failState: "unsubmitted", failedAt: 2 })), false);
  assert.equal(may(msg({ status: "queued" })), false, "it still goes by itself");
});
