/**
 * The list as a whole: one item per piece of work, in one group, and the numbers that follow from it.
 *
 *     node --test packages/web/src/waiting/items.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { INTENT_BLOCK_ORDER } from "@waterplane/shared";
import { cutOf, goThroughIds, groupOf, openOf } from "./counts.ts";
import { OPEN_GROUPS } from "./group.ts";
import { pageVerbs, rowVerb } from "./verbs.ts";
import { DAY, GARDEN, HOUR, MIN, NOW, TRAIL, at, blocked, entry, failed, list, rule, session, sweep, work } from "./waitingHarness.mjs";

const upload = (name, over = {}) => entry({ mode: "upload", text: `file · ${name}`, upload: { repoId: "r1", relPath: `.claude/inbox/${name}`, name, size: 9 }, ...over });

test("a picture belongs to the message that names it; one nobody names stands alone", () => {
  const pic = upload("map.png");
  const msg = entry({ text: "Draw the route of .claude/inbox/map.png" });
  const loose = upload("other.png");
  const elsewhere = upload("map.png", { sessionId: "another" });
  const { unsent } = list({ outbox: [pic, msg, loose, elsewhere] });
  assert.deepEqual(unsent.map((i) => i.id).sort(), [msg.ackId, loose.ackId, elsewhere.ackId].sort());
  assert.deepEqual(unsent.find((i) => i.id === msg.ackId).files.map((r) => r.id), [pic.ackId]);
});

test("one piece of work the phone and the desktop both hold is one item, pictures included", () => {
  const l = work({ id: "both", trigger: { kind: "files", needs: [".claude/inbox/map.png"], deadlineAt: NOW + HOUR }, state: "blocked", blockReason: "filesMissing" });
  const create = entry({ ackId: "both", mode: "op", sessionId: "create:/x", text: "Draw .claude/inbox/map.png", op: { t: "session.create", cwd: GARDEN, prompt: "Draw .claude/inbox/map.png" } });
  const pic = upload("map.png", { sessionId: "create:/x" });
  const { items, unsent } = list({ outbox: [create, pic], intents: [l] });
  assert.deepEqual([items.length, unsent.length, items[0].files.length], [1, 0, 1]);
});

test("a tap on an item is told by that item, and only what is nowhere else stands under not sent yet", () => {
  const w = work({ id: "w", manual: true }), gone = { t: "intent.run", id: "elsewhere" };
  const op = (o, over) => entry({ mode: "op", op: o, ...over });
  const no = { status: "failed", failState: "refused", reason: "no room", failedAt: NOW - MIN };
  const at = (outbox, intents = [w], over) => { const l = list({ outbox, intents, ...over }); return [l.unsent.length, l.items.find((i) => i.id === "w")?.facts]; };
  for (const o of [{ t: "intent.run", id: "w" }, { t: "intent.requeue", id: "w" }, { t: "intent.update", id: "w", patch: { manual: false } }]) {
    assert.equal(at([op(o)])[0], 0, o.t);
    assert.equal(at([op(o, no)])[0], 0, `${o.t}, refused`);
    assert.match(at([op(o, no)])[1].refused, /no room/);
  }
  assert.equal(at([op({ t: "intent.run", id: "w" })])[1].asked, "start");
  assert.equal(at([op(gone)])[0], 1, "about something that is not on the list");
  assert.equal(at([op({ t: "intent.update", id: "w", patch: { payload: { kind: "prompt", steps: ["new words"] } } })])[0], 1, "typed words are shown wherever they are");
  const over = work({ id: "w", state: "done", settledAt: NOW });
  assert.deepEqual(at([op({ t: "intent.run", id: "w" }, no)], [over])[0], 1, "finished since: no line there would say it failed");
  assert.equal(at([op({ t: "intent.run", id: "w" })], [over])[0], 0);
  const two = at([op({ t: "intent.run", id: "w" }, no), op({ t: "intent.run", id: "w" })])[1];
  assert.deepEqual([two.asked, two.refused], ["start", null], "the newer tap has the word");
});

test("housekeeping never shows", () => {
  const ops = [{ t: "backlog.name", repoDir: GARDEN, ids: ["a"] }, { t: "signin.continue", ids: ["s"] }];
  assert.equal(list({ outbox: ops.map((op) => entry({ mode: "op", op })) }).unsent.length, 0);
});

test("repos the person hides: left out, and their open items counted once", () => {
  const cwdVisible = (cwd) => cwd !== TRAIL;
  const words = entry({ cwd: TRAIL });
  const { items, unsent, hidden } = list({
    cwdVisible, outbox: [words],
    intents: [work(), work({ cwd: TRAIL }), failed("x", { cwd: TRAIL }), work({ cwd: TRAIL, state: "done", settledAt: NOW })],
    peerJobs: [{ peer: "pc", jobId: "j", state: "running", since: NOW, cwd: TRAIL }],
  });
  assert.deepEqual(items.map((i) => i.repo), [GARDEN]);
  assert.equal(hidden, 3, "the finished one is not open");
  assert.equal(unsent.length, 1, "words that have not left the phone are never out of sight");
  assert.equal(list({ cwdVisible: (c) => c === "/dev/r1", intents: sweep(["failed", "done"]) }).items.length, 1, "a sweep shows while one of its repos does");
});

test("order: what starts next first, with no time in run order; the newest first elsewhere", () => {
  const timed = (h) => blocked("notYet", { id: `t${h}`, trigger: { kind: "at", rule: { kind: "once", at: at(10, h) } }, nextAt: at(10, h) });
  const { items } = list({ intents: [timed(20), timed(16), work({ id: "o2", order: 2 }), work({ id: "o1", order: 1 }), work({ id: "old", manual: true }), work({ id: "new", manual: true, createdAt: NOW - HOUR }), failed("x", { id: "f" })] });
  assert.deepEqual(items.map((i) => i.id), ["f", "new", "old", "o1", "o2", "t16", "t20"]);
});

test("the typed name wins over the words, on one line", () => {
  const w = work({ payload: { kind: "prompt", steps: ["Sort the beds\nby sowing date"] } });
  const item = (b) => list({ intents: [w], ...(b ? { backlog: new Map([[w.id, { id: w.id, text: "Sort the beds\nby sowing date", status: "queued", ...b }]]) } : {}) }).items[0].title;
  assert.equal(item(null), "Sort the beds by sowing date");
  assert.equal(item({ label: "Bed order" }), "Bed order");
  assert.equal(item({ headline: "Order of beds" }), "Order of beds");
});

test("a given name is the title before the backlog was read, a cut-off copy of the words is not", () => {
  const steps = ["Weekly setup review. Read /dev/todo-garden/docs/checklist.md and say what changed since the last one"];
  const named = work({ manual: true, origin: "agent", label: "Weekly setup review: set this to repeat every week", payload: { kind: "prompt", steps } });
  assert.equal(list({ intents: [named] }).items[0].title, "Weekly setup review: set this to repeat every week");
  const cut = work({ manual: true, label: steps[0].slice(0, 40), payload: { kind: "prompt", steps } });
  assert.equal(list({ intents: [cut] }).items[0].title, steps[0]);
});

test("a cut: those items, and how many are gone", () => {
  const a = work({ id: "a" }), b = failed("x", { id: "b" });
  const { items } = list({ intents: [a, b] });
  const c = cutOf(items, { keys: ["intent:a", "b", "intent:zz"], label: "two of them" });
  assert.deepEqual([c.items.map((i) => i.id).sort(), c.gone, c.label], [["a", "b"], 1, "two of them"]);
});

test("the ids Claude is asked to go through: open work not started, and nothing else", () => {
  const rows = [work({ id: "self" }), work({ id: "tap", manual: true }), failed("x", { id: "fresh" }), failed("x", { id: "old", settledAt: NOW - 9 * DAY }),
    work({ id: "run", state: "running", startedAt: NOW }), work({ id: "done", state: "done", settledAt: NOW }), rule({ id: "rule" }), work({ id: "there", cwd: TRAIL })];
  const status = (s) => (s === "running" || s === "done" || s === "failed" ? s : "queued");
  const backlog = new Map(rows.filter((r) => r.id !== "rule").map((r) => [r.id, { id: r.id, text: "x", status: status(r.state) }]));
  const { items } = list({ intents: rows, backlog });
  assert.deepEqual(goThroughIds(items).sort(), ["fresh", "self", "tap", "there"]);
  assert.deepEqual(goThroughIds(items, TRAIL), ["there"]);
});

// ── Many made-up desks ──────────────────────────────────────────────────────

/** A small seeded generator, so a failure is the same one next time. */
function dice(seed) {
  let s = seed;
  const next = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  return { pick: (xs) => xs[Math.floor(next() * xs.length)], yes: (p = 0.5) => next() < p };
}

function desk(seed) {
  const d = dice(seed);
  const intents = [], outbox = [];
  const states = ["queued", "blocked", "starting", "running", "done", "failed", "canceled"];
  const count = 30;
  for (let k = 0; k < count; k++) {
    const state = d.pick(states), settled = ["done", "failed", "canceled"].includes(state);
    const nextAt = d.pick([undefined, null, NOW + HOUR, NOW - HOUR, NOW + 3 * DAY]);
    const over = {
      id: `i${k}`, state, cwd: d.pick([GARDEN, TRAIL, "/dev/c"]), archived: d.yes(0.2) || undefined, manual: d.yes(0.3) || undefined, auto: d.yes(0.7), pinned: d.yes(0.2) || undefined,
      ...(state === "blocked" ? { blockReason: d.pick(INTENT_BLOCK_ORDER) } : {}),
      ...(settled ? { settledAt: NOW - d.pick([MIN, 2 * DAY, 8 * DAY]), result: { at: NOW, ok: state === "done", detail: d.pick(["not confirmed on screen", "Return was swallowed", "other"]) } } : {}),
      ...(d.yes(0.5) ? { sessionId: d.pick(["deploy-1", "gone"]) } : {}),
      target: d.pick([{ kind: "repo", fresh: true }, { kind: "session", sessionId: "deploy-1" }, { kind: "session", sessionId: "gone" }]),
      nextAt,
    };
    const trigger = d.pick([{ kind: "now" }, { kind: "idle" }, { kind: "budget" }, { kind: "after", id: "i0", title: "x" }, { kind: "files", needs: ["a"], deadlineAt: NOW + HOUR },
      { kind: "at", rule: { kind: "once", at: NOW + HOUR } }, { kind: "at", rule: { kind: "weekly", days: [1], hour: 9, minute: 0 }, paused: d.yes(0.3) || undefined }]);
    intents.push(work({ ...over, trigger, ...(d.yes(0.2) ? { payload: { kind: "build", cmd: "make", name: "APK" } } : {}) }));
  }
  intents.push(...sweep([d.pick(states), d.pick(states), d.pick(states)]), ...sweep([d.pick(states), d.pick(states)]).slice(1));
  for (let k = 0; k < 8; k++) {
    outbox.push(entry({
      ackId: d.yes(0.2) ? `i${k}` : `q${k}`, status: d.pick(["queued", "pending", "failed"]), sentAt: NOW - d.pick([1000, 20_000]), failedAt: NOW - d.pick([1000, HOUR, 9 * DAY]),
      failState: d.pick([undefined, "unconfirmed", "unsubmitted", "stale", "refused", "other"]), cwd: d.pick([GARDEN, TRAIL]),
    }));
  }
  return {
    intents, outbox, sessions: [session({ awaitingInput: d.yes(0.3), signedOut: d.yes(0.2) })], online: d.yes(0.8), auto: d.pick([true, false, null]),
    dismissed: new Map([[`intent:i${d.pick([1, 2, 3])}`, NOW], ["queue:q3", NOW]]), confirmedDone: new Map([["queue:q4", NOW]]),
    peerJobs: [{ peer: "pc", jobId: "1", state: d.pick(["queued", "running", "done", "failed", "refused"]), since: NOW - HOUR, cwd: TRAIL }],
  };
}

test("300 made-up desks: no item is in two groups, none is lost, and the parts are the whole", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const input = desk(seed);
    const { items, unsent } = list(input);
    const keys = [...items, ...unsent].map((i) => i.key);
    assert.equal(new Set(keys).size, keys.length, `seed ${seed}: an item twice`);
    const ids = [...items, ...unsent].filter((i) => i.kind !== "peer").map((i) => i.id);
    assert.equal(new Set(ids).size, ids.length, `seed ${seed}: one piece of work twice`);
    for (const i of input.intents) if (!i.groupId) assert.ok(ids.includes(i.id), `seed ${seed}: ${i.id} is lost`);

    const parts = OPEN_GROUPS.map((g) => groupOf(items, g).length);
    assert.equal(parts.reduce((a, b) => a + b, 0), openOf(items).length, `seed ${seed}: the sum`);
    assert.equal(openOf(items).length + groupOf(items, "finished").length, items.length, `seed ${seed}: a group nobody draws`);

    const shown = list({ ...input, cwdVisible: (c) => c !== TRAIL });
    assert.equal(openOf(shown.items).length + shown.hidden, openOf(items).length, `seed ${seed}: hidden`);

    for (const it of [...items, ...unsent]) {
      assert.ok(it.line && !/undefined|NaN|null/.test(it.line), `seed ${seed}: ${it.key} says "${it.line}"`);
      assert.equal(it.outcome != null, it.group === "finished", `seed ${seed}: ${it.key}`);
      const verbs = pageVerbs(it), row = rowVerb(it);
      assert.equal(new Set(verbs.map((v) => v.id)).size, verbs.length, `seed ${seed}: ${it.key} ${verbs.map((v) => v.id)}`);
      if (it.facts.mayHaveRun) for (const v of [row, ...verbs]) assert.ok(!v || !["start", "again", "redo", "sendNow"].includes(v.id), `seed ${seed}: ${it.key} could run twice`);
      if (row && it.group !== "unsent" && it.kind !== "words") assert.ok(verbs.some((v) => v.id === row.id), `seed ${seed}: ${it.key}'s button ${row.id} is not on its page (${verbs.map((v) => v.id)})`);
    }
  }
});

test("R-queue-030: a note moved off the Pad stands at the day it was written, until it starts", () => {
  const written = NOW - 9 * 86_400_000, origin = `pad:${written}:`;
  const at = (over) => list({ intents: [work({ id: "n", origin, ...over })] }).items[0].at;
  assert.equal(at({}), written);
  assert.notEqual(at({ state: "running", startedAt: NOW - 60_000 }), written, "once it ran, it is where its run puts it");
  assert.notEqual(at({ origin: "pad:0:" }), 0, "one that never said its day stands where it was added");
});

test("a hidden repo's items are on no list and in no count, and still there for what names one", () => {
  const got = list({ cwdVisible: (c) => c !== TRAIL, intents: [work({ id: "here" }), work({ id: "away", cwd: TRAIL })] });
  assert.deepEqual([got.items.map((i) => i.id), got.aside.map((i) => i.id), got.hidden], [["here"], ["away"], 1]);
  assert.equal(cutOf([...got.items, ...got.aside], { keys: ["away"], label: "x" }).gone, 0);
});

test("what is left out says why: a repo the person hides, or outside the one repo the start page is set to", () => {
  const repos = { hidden: "/dev/hidden", other: "/dev/other" };
  const l = list({ intents: [work(), work({ cwd: repos.hidden }), work({ cwd: repos.other }), work({ cwd: repos.other }), work({ cwd: repos.other, state: "done", settledAt: NOW })],
    cwdVisible: (cwd) => cwd === GARDEN, cwdHidden: (cwd) => cwd === repos.hidden });
  assert.deepEqual([l.items.length, l.hidden, l.elsewhere], [1, 1, 2]);
});
