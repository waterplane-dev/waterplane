/**
 * Saving an edited item says only what was changed. What this guards: a corrected word started an item that waited
 * for a tap, and wrote over the name somebody had given it.
 *
 *     node --test packages/web/src/core/send/editPlan.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { derivedNames, editOp } from "./editPlan.ts";
import { retimePlan } from "./retimePlan.ts";
import { seedFromIntent } from "./sendSeeds.ts";
import { editBlocker, editLabel, editToast, detailsWords, nameHint, seedAfterRescue, editRefusedToast, retimeReleases, EDIT_GONE, EDIT_OFFLINE, EDIT_OLD_DESKTOP, EDIT_STARTED, EDIT_SWEEP } from "../../sendIntent.ts";

const NOW = Date.now(), once = (at) => ({ kind: "at", rule: { kind: "once", at }, graceMin: 30 });
const item = (over = {}) => ({
  id: "i1", cwd: "/r/app", createdAt: 1, state: "queued", label: "fix the header", title: "fix the header",
  payload: { kind: "prompt", steps: ["fix the header", "then test it"] }, target: { kind: "repo", fresh: true }, trigger: { kind: "idle" }, ...over,
});
const wire = (o) => ({ ...o, gated: true });
/** The one message Save sends for `row` after `change`: the sheet opened on it, one thing changed. */
function save(row, change = () => ({})) {
  const s = seedFromIntent(row);
  const i = { prompts: s.prompts, target: s.target, when: s.when, sequential: false };
  const n = { ...i, ...change(i) };
  return { ...editOp(n, s.edit, wire), i: n, edit: s.edit };
}
const details = (over) => () => ({ details: { name: "fix the header", category: "", estimate: "", value: "", ...over } });

test("R-queue-035 a save with nothing changed sends nothing, whatever the item waits for", () => {
  const all = [{}, { manual: true }, { trigger: { kind: "now" } }, { trigger: once(NOW + 9e6) }, { trigger: { kind: "after", id: "i0", title: "first", onlyIfOk: true } },
    { target: { kind: "session", sessionId: "s1" } }, { label: "Build the charts", category: "feature", estimate: "~$60", value: "medium" },
    { resume: true, closeWhenDone: false, flagWhenDone: true, budget: { maxUsd: 2 }, launch: { model: "opus" } }, { trigger: { kind: "budget", window: "weekly" } }];
  for (const over of all) assert.equal(save(item(over)).op, null, JSON.stringify(over));
});

test("R-queue-035 changed words are the only thing said: no time, no hold, no given name", () => {
  const { op } = save(item({ manual: true, label: "Build the charts" }), () => ({ prompts: ["fix the footer", "then test it"] }));
  assert.deepEqual(op, { t: "intent.update", id: "i1", patch: { payload: { kind: "prompt", steps: ["fix the footer", "then test it"] }, title: "fix the footer" } });
});

test("R-queue-036 only a name the app cut from the old words follows the new ones", () => {
  assert.deepEqual(derivedNames(item(), "fix the footer"), { label: "fix the footer", title: "fix the footer" });
  assert.deepEqual(derivedNames(item({ label: "Build the charts", title: "Charts" }), "fix the footer"), {});
  assert.deepEqual(derivedNames(item({ label: undefined, title: undefined }), "fix the footer"), {});
});

test("R-queue-035 a held item given a time is let go; put on hold, it waits for a tap", () => {
  const patch = (row, when) => save(row, () => ({ when })).op.patch;
  assert.deepEqual(patch(item({ manual: true }), { kind: "idle" }), { trigger: { kind: "idle" }, manual: false, pinned: true });
  assert.deepEqual(patch(item({ manual: true }), { kind: "now" }), { trigger: { kind: "now" }, manual: false, pinned: true });
  assert.deepEqual(patch(item(), { kind: "held" }), { trigger: { kind: "idle" }, manual: true });
  // A time alone does not lift the backlog's own switch: only letting go of a held item, or a session, does.
  assert.deepEqual(patch(item(), once(NOW + 9e6)), { trigger: once(NOW + 9e6), holdForHost: false });
  assert.equal(patch(item({ manual: true }), once(NOW + 9e6)).pinned, true);
  assert.equal(patch(item({ target: { kind: "session", sessionId: "s1" } }), once(NOW + 9e6)).pinned, true);
  // "hold until the desktop is free" is two gates, and the sheet reads both back.
  assert.deepEqual(patch(item(), { ...once(NOW + 9e6), waitUntilFree: true }), { trigger: once(NOW + 9e6), holdForHost: true, serial: true });
  const bulk = retimePlan(["i1", "i2"], { kind: "idle" }, { intents: [item({ manual: true }), item({ id: "i2" })], usage: null, budget: null, repoForCwd: () => null });
  assert.deepEqual(bulk.frames.map((f) => f.patch), [{ trigger: { kind: "idle" }, manual: false, pinned: true }, { trigger: { kind: "idle" } }], "the same for several at once");
  assert.equal(retimeReleases(0, 2), null);
  assert.match(retimeReleases(1, 2), /^1 of these waits for your tap now\. With a new time it starts by itself\.$/, "and it is said before the tap");
  assert.match(retimeReleases(1, 1), /^It waits/);
  assert.match(retimeReleases(2, 2), /^They wait/);
});

test("R-queue-036 the one Name goes where the item is listed and where it is worked on; emptied, the app may name it", () => {
  assert.deepEqual(save(item(), details({ name: "Header" })).op, { t: "intent.update", id: "i1", patch: {}, details: { label: "Header", headline: "Header" } });
  const row = item({ label: "Header", headline: "Header", headlineBy: "hand" });
  assert.deepEqual(save(row, details({ name: " " })).op.details, { label: "", headline: "" });
  assert.deepEqual(save(row, details({ name: "fix the" })).op.details.label, "", "the item's own first words are no name");
  assert.deepEqual(save(item(), details({ name: "", category: "bug", estimate: " ~$3 ", value: "high" })).op.details, { category: "bug", estimate: "~$3", value: "high" });
});

test("R-queue-041 the words, the name, the budget and the time are one message, taken whole or refused whole", () => {
  const { op } = save(item(), (i) => ({ ...details({ name: "Header" })(), prompts: ["new words"], when: { kind: "now" }, target: { ...i.target, budget: { maxUsd: 3 } } }));
  assert.deepEqual(op.details, { label: "Header", headline: "Header", budget: { maxUsd: 3 } });
  assert.deepEqual(op.patch.payload, { kind: "prompt", steps: ["new words"] });
  assert.deepEqual(op.patch.trigger, { kind: "now" });
  assert.equal("label" in op.patch, false, "the first words do not write over the name of the same save");
});

test("R-queue-041 a refused save says why and where the words are", () => {
  assert.equal(editRefusedToast("it is already running.", "kept in app's backlog as rescued"), "Not saved: it is already running. Your words are kept in app's backlog as rescued.");
  assert.equal(editRefusedToast(undefined, null), "Not saved: the desktop refused it.");
});

test("another place is said whole; a session keeps its own budget", () => {
  const moved = save(item({ budget: { maxUsd: 2 } }), () => ({ target: { kind: "session", sessionId: "s1", cwd: "/r/b" } }));
  assert.deepEqual(moved.op, { t: "intent.update", id: "i1", patch: { target: { kind: "session", sessionId: "s1" }, cwd: "/r/b" } });
  const back = save(item({ target: { kind: "session", sessionId: "s1" } }), () => ({ target: { kind: "repo", cwd: "/r/app", launch: { model: "opus" } } }));
  assert.deepEqual(back.op.patch, { target: { kind: "repo" }, cwd: "/r/app", resume: false, closeWhenDone: null, flagWhenDone: null, launch: { model: "opus", gated: true } });
});

test("the button and the receipt say Save, and name a time only when that changed", () => {
  const say = (row, change) => { const s = save(row, change); return [editLabel(s.i, s.edit, null), editToast(s.i, s.edit, s.changes, null)]; };
  assert.deepEqual(say(item({ manual: true }), () => ({ prompts: ["other"] })), ["Save", "Saved. The same item, and it still waits for your tap."]);
  assert.deepEqual(say(item(), () => ({ when: { kind: "now" } })), ["Save and start now", "Saved. The same item, and it starts as soon as the desktop can take it."]);
  assert.deepEqual(say(item(), () => ({ when: { kind: "held" } }))[0], "Save and wait for my tap");
  assert.match(say(item(), () => ({ when: once(NOW + 9e6) }))[0], /^Save for /);
  assert.deepEqual(say(item()), ["Save", "Nothing was changed."]);
});

test("R-queue-037 a save that can't land says why on the button's place", () => {
  const s = save(item()), why = (over, live = item(), online = true) => editBlocker({ ...s.i, ...over }, s.edit, live, null, { online, edits: true });
  assert.equal(why({}), null);
  assert.equal(editBlocker(s.i, s.edit, item(), null, { online: true, edits: false }), EDIT_OLD_DESKTOP, "a desktop that would drop half of it");
  assert.equal(why({}, item(), false), EDIT_OFFLINE);
  assert.equal(why({}, item({ state: "running" })), EDIT_STARTED);
  assert.equal(why({}, item({ state: "done" })), EDIT_GONE);
  assert.equal(why({}, null), EDIT_GONE);
  assert.equal(why({ target: { kind: "repos", dirs: ["/a"] } }), EDIT_SWEEP);
  assert.ok(why({ prompts: [" "] }));
  assert.ok(why({ when: { kind: "after", id: "" } }));
});

test("the Details row says what is set, and whose the name is", () => {
  assert.equal(detailsWords({ name: "Build the new charts", category: "", estimate: "~$60", value: "medium" }), "Build the new charts · ~$60 · medium value");
  assert.match(detailsWords({ name: "", category: "", estimate: "", value: "" }), /^no name/);
  const suggested = item({ headline: "Header repair", headlineBy: "name" });
  assert.match(nameHint(suggested, "Header repair"), /suggested/);
  assert.match(nameHint(suggested, "Mine"), /^Your name stays/);
  assert.match(nameHint(suggested, ""), /first words/);
});

test("an older draft that could not be moved is never saved over the item", () => {
  const out = seedAfterRescue(seedFromIntent(item({ manual: true })), "refused");
  assert.deepEqual([out.edit, out.scheduleId, out.when], [undefined, undefined, undefined]);
});
