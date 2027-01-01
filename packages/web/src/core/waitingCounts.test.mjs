// One set of work, read by everything that says a number about it: the start page's head, a repo's chip, the
// composer's key and the list itself. `node --test packages/web/src/core/waitingCounts.test.mjs`
import test from "node:test";
import assert from "node:assert/strict";
import "../../../../scripts/lib-tsload.mjs";

const { DAY, GARDEN, HOUR, MIN, NOW, TRAIL, blocked, build, entry, failed, list, rule, session, sweep, work } = await import("../waiting/waitingHarness.mjs");
const { cutOf, groupOf, openOf } = await import("../waiting/index.ts");
const { composerBadge, nextTimed, notDelivered, onList, openByRepo, repliesBySession, rescuedByRepo, timedChip, timedKeys, putAwayWords, unsentDoor } = await import("./waitingCounts.ts");

const name = (cwd) => cwd.split("/").pop();
const once = (at) => ({ kind: "at", rule: { kind: "once", at, offsetMin: 0 }, graceMin: 120 });
const COPY = `${GARDEN}-copy`;

const world = () => list({
  sessions: [session()],
  intents: [
    failed("the session ended"), failed("no room"), work({ auto: false }), work({ auto: false, rescued: true }),
    blocked("budget"), work(), build(), work({ state: "running", startedAt: NOW - MIN, sessionId: "deploy-1" }),
    work({ trigger: once(NOW + 2 * HOUR), nextAt: NOW + 2 * HOUR }),
    work({ cwd: TRAIL, trigger: once(NOW + 3 * DAY), nextAt: NOW + 3 * DAY }),
    work({ target: { kind: "session", sessionId: "deploy-1" }, trigger: once(NOW + 5 * HOUR), nextAt: NOW + 5 * HOUR }),
    rule(), rule({ cwd: TRAIL }, { paused: true }), ...sweep(["running", "failed"]),
    work({ state: "done", settledAt: NOW - HOUR, result: { at: NOW - HOUR, ok: true } }),
  ],
  outbox: [entry(), entry({ cwd: TRAIL, status: "failed", failState: "expired", reason: "the desktop did not answer" })],
});

test("the repo chip, the composer's key and the list's repo picker say one number, and the chip opens exactly those", () => {
  const { items } = world();
  const chips = openByRepo(items, name, NOW), folders = [...new Set(openOf(items).flatMap((it) => it.repos))];
  assert.ok(openOf(items, GARDEN).length >= 8, `the fixture holds work: ${openOf(items, GARDEN).length}`);
  for (const cwd of folders) {
    const n = openOf(items, cwd).length;
    const chip = chips.get(name(cwd));
    assert.equal(chip.n, n, cwd);
    assert.equal(composerBadge(items, cwd, name(cwd)).open, n, cwd);
    assert.equal(chip.cwd, cwd, "the list on this folder shows the same number");
    const cut = cutOf(items, { keys: chip.keys, label: "" });
    assert.deepEqual([cut.items.length, cut.gone], [n, 0]);
  }
  assert.equal(chips.size, folders.length);
  assert.equal(chips.get(name(GARDEN)).budget, 1);
});

test("a repo whose work lies in two folders: one number, and its tap is a cut of all of it", () => {
  const { items } = list({ intents: [work(), work({ cwd: COPY }), work({ cwd: COPY })] });
  const chip = openByRepo(items, () => "todo-garden", NOW).get("todo-garden");
  assert.deepEqual([chip.n, chip.cwd, chip.keys.length], [3, null, 3]);
});

test("the composer's red number is the group Did not run of that repo, and its title says both in words", () => {
  const { items } = world();
  const b = composerBadge(items, GARDEN, "todo-garden"), bad = groupOf(items, "notrun", GARDEN).length;
  assert.equal(b.notRun, bad);
  assert.ok(bad >= 2);
  assert.equal(b.title, `Backlog: ${b.open} open in todo-garden, ${bad} of them did not run`);
  assert.equal(composerBadge([], GARDEN, "todo-garden").title, "Backlog: nothing open in todo-garden");
});

test("what is not sent yet is a number of its own, never part of open", () => {
  const { items, unsent } = world();
  assert.ok(unsent.length >= 1);
  const open = new Set(openOf(items).map((it) => it.key));
  for (const it of unsent) assert.ok(!open.has(it.key), it.key);
});

test("the timed chip opens exactly the items its words count", () => {
  const { items } = world();
  const chip = timedChip(items, NOW), cut = cutOf(items, { keys: chip.keys, label: chip.label });
  assert.equal(cut.gone, 0);
  assert.equal(cut.items.length, [...chip.words.matchAll(/(?:^|· )(\d+) /g)].reduce((n, m) => n + Number(m[1]), 0), chip.words);
  assert.equal(chip.keys.length + chip.rest, timedKeys(items).length);
  for (const it of cut.items) assert.ok(it.group === "self" || it.group === "repeats", it.group);
  assert.equal(timedChip([], NOW), null);
});

test("R-tabs-031 next: soonest first, repeating ones too, without what is paused or past", () => {
  const { items } = world();
  const next = nextTimed(items, NOW, 9), at = next.map((it) => it.nextAt);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.equal(next.length, 4, "three at a time and the rule that is on");
  assert.equal(nextTimed(items, NOW, 2).length, 2);
});

test("a session's mark is for the prompts that start in it, at the soonest time", () => {
  const by = repliesBySession(world().items);
  assert.deepEqual([...by.keys()], ["deploy-1"]);
  assert.deepEqual([by.get("deploy-1").keys.length, by.get("deploy-1").nextAt], [1, NOW + 5 * HOUR]);
});

test("the red rescued chip counts items that are in the repo's open number, or not sent yet", () => {
  const w = world(), keys = rescuedByRepo(w, name).get("todo-garden");
  assert.equal(keys.length, 1);
  const known = new Set([...openOf(w.items, GARDEN), ...w.unsent].map((it) => it.key));
  for (const k of keys) assert.ok(known.has(k), k);
});

test("the strip over the composer counts only messages the Backlog has", () => {
  const gone = entry({ status: "failed", failState: "expired", ackId: "x1" }), there = entry({ status: "failed", failState: "expired", ackId: "x2" });
  const l = list({ outbox: [there], sessions: [session()] });
  assert.deepEqual(onList(l, [gone, there]).map((e) => e.ackId), ["x2"]);
  assert.equal(notDelivered(l).length, 1);
});

test("a rule the switched-off setting holds is counted by nothing that says when work starts", () => {
  const due = rule({ id: "held", auto: true, nextAt: NOW + HOUR });
  const on = list({ intents: [due], auto: true }).items, off = list({ intents: [due], auto: false }).items;
  assert.deepEqual(timedKeys(on), ["intent:held"]);
  assert.deepEqual([off[0].group, timedKeys(off), timedChip(off, NOW), nextTimed(off, NOW, 9)], ["repeats", [], null, []]);
});

test("\"not sent yet\" opens one message by itself and more as their group, so a corrected one is never cut off", () => {
  const waits = (...ids) => list({ outbox: ids.map((ackId) => entry({ ackId })), sessions: [session()], online: false });
  assert.deepEqual(unsentDoor(waits("a")), { item: waits("a").unsent[0].key });
  assert.deepEqual(unsentDoor(waits("a", "b")), { group: "unsent" });
});

test("\"try all again\" leaves out the messages somebody put away, and nothing else", () => {
  const failed = (ackId) => entry({ ackId, status: "failed", failState: "other", failedAt: NOW - HOUR });
  const l = list({ outbox: [failed("kept"), failed("away")], sessions: [session()], dismissed: new Map([["queue:away", NOW]]) });
  assert.deepEqual([...putAwayWords(l)], ["away"]);
});
