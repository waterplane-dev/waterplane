/**
 * **Editing an item that waits: the hold and the name are the person's.**
 *
 * The send sheet opened on a waiting item saves through `intent.update` (and,
 * for a standing rule, `schedule.save`). Two things went missing on that road:
 *
 *  - The HOLD (`Intent.manual`). The patch had no word for it, so a held item
 *    given another "when" answered "re-timed" and went on waiting for a tap:
 *    the ladder asks `manual` before it asks the trigger.
 *  - The NAME. `upsert()` rebuilds a row from the draft, and no sheet states
 *    `label`, so re-saving a rule took a typed name off it.
 *
 *  - The TIME. An edit silent about it was read as a new time, so an item that
 *    was due and waiting its turn moved to next week, or ended as missed.
 *
 * R-queue-035, R-queue-036, R-queue-040.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isPendingProposal, queuesBacklogItem } from "@waterplane/shared";

const { IntentManager } = await import("../dist/intents/manager.js");
const { scheduleToIntent } = await import("../dist/intents/adapters.js");
const { workRoutes } = await import("../dist/routes/work.js");

const REPO = "/tmp/waterplane-intentedit-repo";
const HOUR = 3_600_000;

function makeStore() {
  const root = mkdtempSync(join(tmpdir(), "waterplane-intentedit-"));
  const ran = [];
  const exec = () => async (i) => { ran.push(i.id); return { ok: true, detail: "delivered" }; };
  const store = new IntentManager({
    root,
    sessions: () => [],
    sessionAlive: () => false,
    repoSession: () => null,
    repoAnySession: () => false,
    autoSlotsFree: () => 3,
    autoSlotsDetail: () => undefined,
    revivedSessionFor: () => null,
    diedAtLimit: () => false,
    stopCount: () => 0,
    isHooked: () => false,
    sessionIdleMs: () => 99_000,
    sessionHasPrompt: () => false,
    idleWindowMs: () => 1000,
    groupConcurrency: () => 6,
    knownDirs: async () => new Set([REPO]),
    budgetBlocked: () => false,
    // The switch for automatic work is OFF: a tap on Save is a person aiming this
    // item, so releasing it must not depend on that switch.
    autoFire: () => false,
    logVerdict: () => "unknown",
    executors: { freshSession: exec(), sweep: exec(), deliver: exec(), workItem: exec(), build: exec(), assess: exec() },
    onChange: () => {},
  });
  return { store, ran, done: () => { store.stop(); rmSync(root, { recursive: true, force: true }); } };
}

const ctx = (store) => ({ intents: store, send: () => {}, containRepoDir: async (d) => d });
const patch = (store, id, p, details) => workRoutes["intent.update"].run({ msg: { t: "intent.update", id, patch: p, details }, ws: {}, c: ctx(store) });
const held = (id, over = {}) => ({
  id, cwd: REPO, payload: { kind: "prompt", steps: ["draw the charts"] }, target: { kind: "repo", fresh: true },
  trigger: { kind: "idle" }, serial: true, auto: true, manual: true, label: "Build the new charts", ...over,
});
/** Let the tick have a go, twice: a kick that lands while a pass is awaiting is dropped. The first call reconciles,
 *  without which no pass runs at all and "nothing started" would prove nothing. */
const settle = async (store) => {
  await store.reconcile();
  for (let i = 0; i < 2; i++) { store.kick(); await new Promise((r) => setTimeout(r, 40)); }
};

test("a held item given another when, with the hold taken off, really starts (R-queue-035)", async () => {
  const { store, ran, done } = makeStore();
  try {
    assert.equal(store.post(held("h1")).ok, true);
    await settle(store);
    assert.deepEqual(ran, [], "held: nothing starts it by itself");
    // The trigger alone was the bug: it reads as re-timed and stays held.
    assert.equal((await patch(store, "h1", { trigger: { kind: "idle" } })).ok, true);
    await settle(store);
    assert.equal(store.get("h1").manual, true, "a new when does not lift the hold by itself");
    assert.deepEqual(ran, []);
    assert.equal((await patch(store, "h1", { trigger: { kind: "idle" }, manual: false, pinned: true })).ok, true);
    await settle(store);
    assert.equal(store.get("h1").manual, undefined);
    assert.deepEqual(ran, ["h1"], "released, and it started");
  } finally { done(); }
});

test("an edit of the words leaves the hold, the when and the name alone (R-queue-035)", async () => {
  const { store, ran, done } = makeStore();
  try {
    store.post(held("h2"));
    assert.equal((await patch(store, "h2", { payload: { kind: "prompt", steps: ["draw the charts, in blue"] } })).ok, true);
    await settle(store);
    const row = store.get("h2");
    assert.equal(row.manual, true);
    assert.deepEqual(row.trigger, { kind: "idle" });
    assert.equal(row.label, "Build the new charts");
    assert.equal(row.payload.steps[0], "draw the charts, in blue");
    assert.deepEqual(ran, []);
  } finally { done(); }
});

test("a waiting item can be put on hold, and its clock comes off", async () => {
  const { store, ran, done } = makeStore();
  try {
    const at = Date.now() + HOUR;
    store.post(held("h3", { manual: undefined, trigger: { kind: "at", rule: { kind: "once", at }, graceMin: 120 } }));
    assert.equal(store.get("h3").nextAt, at);
    assert.equal((await patch(store, "h3", { trigger: { kind: "idle" }, manual: true })).ok, true);
    await settle(store);
    const row = store.get("h3");
    assert.equal(row.manual, true);
    assert.equal(row.nextAt, undefined, "no armed instant under a hold");
    assert.deepEqual(ran, []);
  } finally { done(); }
});

test("only a boolean lifts the hold: a garbled value says nothing", async () => {
  const { store, ran, done } = makeStore();
  try {
    store.post(held("h4"));
    for (const manual of [null, "false", 0, "", {}, "no"]) {
      assert.equal((await patch(store, "h4", { trigger: { kind: "idle" }, manual })).ok, true);
      assert.equal(store.get("h4").manual, true, `${JSON.stringify(manual)} is not a release`);
    }
    await settle(store);
    assert.deepEqual(ran, []);
  } finally { done(); }
});

test("a proposal that is given a when stops being a pending proposal; one whose words changed stays one", async () => {
  const { store, done } = makeStore();
  try {
    store.post(held("p1", { origin: "proposed:nightly" }));
    assert.equal(isPendingProposal(store.get("p1")), true);
    await patch(store, "p1", { payload: { kind: "prompt", steps: ["draw the charts, smaller"] } });
    assert.equal(isPendingProposal(store.get("p1")), true, "still waiting for the person");
    const at = Date.now() + HOUR;
    await patch(store, "p1", { trigger: { kind: "at", rule: { kind: "once", at }, graceMin: 120 }, manual: false, pinned: true });
    const row = store.get("p1");
    assert.equal(isPendingProposal(row), false);
    assert.equal(row.manual, undefined);
    assert.equal(row.nextAt, at, "armed for the time that was picked");
    assert.equal(row.origin, "proposed:nightly", "who proposed it is still on the item");
  } finally { done(); }
});

test("schedule.save keeps a given name, the estimate, the value and the kind; a slice of the old words is not a name (R-queue-036)", () => {
  const { store, done } = makeStore();
  try {
    const WEEKLY = { kind: "weekly", days: [], hour: 4, minute: 0, tz: "UTC", offsetMin: 0 };
    const rule = (over) => ({
      id: "r1", name: "the rule", enabled: true, rule: WEEKLY, createdAt: Date.now() - HOUR, nextAt: Date.now() + HOUR, graceMin: 120,
      action: { kind: "backlog", repoDir: REPO, text: "groom the notes in this repo and file what is left", autoFire: true, ...over },
    });
    const save = (over) => store.upsert(scheduleToIntent(rule(over), Date.now()));
    save({});
    assert.equal(store.edit("r1", { label: "Notes, every night", estimate: "~$3", value: "medium", category: "chore" }).ok, true);
    const kept = save({ text: "groom the notes in this repo, then stop" });
    assert.equal(kept.label, "Notes, every night");
    assert.equal(kept.estimate, "~$3");
    assert.equal(kept.value, "medium");
    assert.equal(kept.category, "chore");
    // The app's own slice goes with the words it was cut from.
    store.edit("r1", { label: "groom the notes in this repo, then stop".slice(0, 40) });
    assert.equal(save({ text: "sweep the logs" }).label, undefined);
  } finally { done(); }
});

test("correcting a word of an item that is due and waits its turn leaves its time alone (R-queue-040)", async () => {
  const { store, ran, done } = makeStore();
  try {
    const at = Date.now() + 150;
    store.post(held("w1", { manual: undefined, pinned: true, trigger: { kind: "at", rule: { kind: "once", at }, graceMin: 120 } }));
    const row = store.get("w1");
    // Due ten minutes ago, let through by the clock, held by something below it.
    Object.assign(row, { nextAt: at - 10 * 60_000, clearedOccurrence: at - 10 * 60_000 });
    assert.equal((await patch(store, "w1", { payload: { kind: "prompt", steps: ["draw the charts, in blue"] } })).ok, true);
    const after = store.get("w1");
    assert.equal(after.nextAt, at - 10 * 60_000, "still due, not armed for another time");
    assert.equal(after.clearedOccurrence, at - 10 * 60_000, "and still let through");
    await settle(store);
    assert.deepEqual(ran, ["w1"]);
  } finally { done(); }
});

test("an item past its grace that waits its turn is not ended by an edit of its words or its place (R-queue-040)", async () => {
  const { store, done } = makeStore();
  try {
    const at = Date.now() - 5 * HOUR;
    store.post(held("w2", { manual: undefined, trigger: { kind: "at", rule: { kind: "once", at: Date.now() + HOUR }, graceMin: 120 } }));
    const row = store.get("w2");
    row.trigger = { kind: "at", rule: { kind: "once", at, offsetMin: 0 }, graceMin: 120 };
    Object.assign(row, { nextAt: at, clearedOccurrence: at });
    for (const p of [{ payload: { kind: "prompt", steps: ["draw them in red"] } }, { cwd: "/tmp/waterplane-intentedit-other" }]) {
      assert.equal((await patch(store, "w2", p)).ok, true);
      assert.equal(store.get("w2").nextAt, at);
      assert.equal(store.get("w2").clearedOccurrence, at);
    }
    await settle(store);
    assert.notEqual(store.get("w2").state, "failed");
  } finally { done(); }
});

test("one frame: words, name, estimate, value and cap land together, or none of them (R-queue-041)", async () => {
  const { store, done } = makeStore();
  try {
    store.post(held("d1", { label: undefined }));
    const old = "draw the charts";
    // Its OLD opening words are a real name once the words are others.
    assert.equal((await patch(store, "d1", { payload: { kind: "prompt", steps: ["colour every bar by repo"] } },
      { label: old, headline: old, estimate: "~$3", value: "high", category: "feature", budget: { unit: "usd", max: 3, interrupt: true } })).ok, true);
    const row = store.get("d1");
    assert.equal(row.payload.steps[0], "colour every bar by repo");
    assert.equal(row.headline, old);
    assert.equal(row.headlineBy, "hand");
    assert.equal(row.estimate, "~$3");
    assert.equal(row.value, "high");
    row.state = "running";
    const refused = await patch(store, "d1", { payload: { kind: "prompt", steps: ["something else"] } }, { label: "other", estimate: "~$9" });
    assert.equal(refused.ok, false);
    assert.match(refused.reason, /already running/);
    assert.equal(store.get("d1").label, old, "a refused edit changes nothing at all");
    assert.equal(store.get("d1").estimate, "~$3");
  } finally { done(); }
});

test("an item that missed its time takes a new time and a cap in one save (R-queue-041)", async () => {
  const { store, done } = makeStore();
  try {
    store.post(held("d2", { manual: undefined, trigger: { kind: "at", rule: { kind: "once", at: Date.now() + HOUR }, graceMin: 120 } }));
    Object.assign(store.get("d2"), { state: "failed", nextAt: null, settledAt: Date.now() });
    const at = Date.now() + 2 * HOUR;
    await patch(store, "d2", { trigger: { kind: "at", rule: { kind: "once", at }, graceMin: 120 } }, { budget: { unit: "usd", max: 3, interrupt: true } });
    const row = store.get("d2");
    assert.equal(row.state, "queued");
    assert.equal(row.nextAt, at);
    assert.equal(row.budget?.max, 3, "the cap is on the item that runs again");
  } finally { done(); }
});

test("an item given a rule that repeats is a schedule like any other: each run files an item", async () => {
  const { store, done } = makeStore();
  try {
    store.post(held("m1", { manual: undefined }));
    await patch(store, "m1", { trigger: { kind: "at", rule: { kind: "weekly", days: [1], hour: 9, minute: 0, tz: "UTC", offsetMin: 0 }, graceMin: 120 } });
    assert.equal(queuesBacklogItem(store.get("m1")), true);
  } finally { done(); }
});

test("an item moved from a session to a repo waits its turn there; moved into a session it does not", async () => {
  const { store, done } = makeStore();
  try {
    store.post(held("s1", { manual: undefined, serial: undefined, target: { kind: "session", sessionId: "gone" } }));
    await patch(store, "s1", { target: { kind: "repo", fresh: true } });
    assert.equal(store.get("s1").serial, true);
    await patch(store, "s1", { target: { kind: "session", sessionId: "gone" } });
    assert.equal(store.get("s1").serial, undefined);
    store.retarget("s1", { kind: "repo", fresh: true });
    assert.equal(store.get("s1").serial, true, "the recovery verb too");
  } finally { done(); }
});

test("a new time keeps \"keep it after its run\", and a rule renamed in its editor shows the new name", async () => {
  const { store, done } = makeStore();
  try {
    const rule = { kind: "once", at: Date.now() + HOUR };
    store.post(held("k1", { manual: undefined, trigger: { kind: "at", rule, graceMin: 120, keepAfterRun: true } }));
    await patch(store, "k1", { trigger: { kind: "at", rule: { kind: "once", at: rule.at + HOUR }, graceMin: 120 } });
    assert.equal(store.get("k1").trigger.keepAfterRun, true);

    const WEEKLY = { kind: "weekly", days: [], hour: 4, minute: 0, tz: "UTC", offsetMin: 0 };
    const save = (name) => store.upsert(scheduleToIntent({
      id: "r2", name, enabled: true, rule: WEEKLY, createdAt: Date.now() - HOUR, nextAt: Date.now() + HOUR, graceMin: 120,
      action: { kind: "backlog", repoDir: REPO, text: "groom the notes in this repo", autoFire: true },
    }, Date.now()));
    save("the rule");
    store.edit("r2", { label: "Notes, every night" });
    assert.equal(save("the rule").label, "Notes, every night", "saved under the name it had: the given label stays");
    const renamed = save("Notes, weekly");
    assert.equal(renamed.label, undefined);
    assert.equal(renamed.title, "Notes, weekly");
  } finally { done(); }
});
