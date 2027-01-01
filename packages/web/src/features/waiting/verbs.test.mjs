/**
 * Every verb of a waiting item, run for real over a fake core: the message it sends, whether it is kept while the
 * desktop is away, and that one tap says one thing.
 *
 *     node --test packages/web/src/features/waiting/verbs.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const none = () => {}, disk = new Map();
globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => { disk.set(k, String(v)); }, removeItem: (k) => { disk.delete(k); }, key: (i) => [...disk.keys()][i] ?? null, get length() { return disk.size; } };
globalThis.window ??= Object.assign(globalThis, { addEventListener: none, removeEventListener: none });
globalThis.document ??= { addEventListener: none, removeEventListener: none, visibilityState: "visible", body: {},
  documentElement: { setAttribute: none, removeAttribute: none, dataset: {}, style: { setProperty: none, removeProperty: none } } };
globalThis.location ??= { hash: "", pathname: "/", search: "" };
globalThis.history ??= { state: null, pushState: none, replaceState: none, back: none, go: none };
// "starting…" stands for seconds; a test run does not wait for it.
const later = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...a) => { const t = later(f, ms, ...a); t.unref?.(); return t; };

const A = await import("./actions.ts");
const { openScreen } = await import("./doorActions.ts");
const { intoBacklog } = await import("./unsentActions.ts");
const D = await import("./data.ts");
const S = await import("./store.ts");
const { bindCore, core } = await import("../../core/api.ts");
const { seedFromIntent } = await import("../../core/send/sendSeeds.ts");
const { peerJobs, setPeerJobsDoor } = await import("../../peersSlot.ts");
const { filed, confirmedDone, pageVerbs } = await import("../../waiting/index.ts");
const H = await import("../../waiting/waitingHarness.mjs");

let world, log, said, online, entries;
/** What a fake link answers: a live message needs it, a kept one does not. */
function bind() {
  bindCore({
    conn: {
      get status() { return online ? "open" : "closed"; },
      liveSend: (f, done, blocked) => { if (!online) { said.push(blocked); return false; } log.push(f); said.push(done); return true; },
      liveSendAll: (fs, done, blocked) => { if (!online) { said.push(blocked); return false; } log.push(...fs); said.push(done); return true; },
    },
    queue: {
      get entries() { return entries; }, blocked: new Map(), goneLanes: () => [], laneLabel: (k) => k, repoIdOf: () => "r1",
      queueOp: (op, lane) => { log.push({ ...op, lane, kept: !online }); return !online; },
      verbs: {
        scheduleQueueRows: (id) => entries.filter((e) => e.op?.t === "schedule.run" && e.op.id === id), dropScheduleQueue: (rows) => { if (rows.length) log.push(`drop ${rows.length}`); },
        sendQueuedNow: (id) => log.push(`sendNow ${id}`), toggleHoldQueued: (id) => log.push(`hold ${id}`), removeQueued: (id) => { log.push(`delete ${id}`); return true; },
      },
    },
    nav: {
      overlay: "waiting", open: (o) => log.push(`open ${o}`), attach: (s) => log.push(`attach ${s.id}`), followFire: (id) => log.push(`follow ${id}`), closeSession: (s) => log.push(`close ${s.id}`),
      openSend: (s) => log.push(`send ${s.edit?.kind ?? "new"}${s.repair ? " repair" : ""} ${s.prompts[0]}`),
      openBuild: (r, o) => log.push(`build ${r.id}${o?.schedule ? ` rule ${o.schedule.id}` : ""}${o?.run ? ` run ${o.run}` : ""}`),
      openScheduleCut: (ids, label) => log.push(`rule ${ids} ${label}`),
    },
    send: {
      seedFromIntent: (i) => ({ prompts: [i.payload.steps[0]], edit: i.state === "failed" ? undefined : { kind: "item" } }),
      seedFromUnsent: (e, o) => (e.mode === "upload" ? null : { prompts: [e.text], repair: o?.repair, edit: { kind: "unsent" } }), targetFor: () => undefined,
    },
    world: {
      get intents() { return world.intents; }, get sessions() { return world.sessions; }, get schedules() { return world.schedules; }, get backlogAuto() { return world.auto; },
      get backlog() { return world.auto ? [] : [{ id: "heard from the desktop" }]; }, repos: [{ id: "r1" }], budget: null, cwdVisible: () => true, repoForCwd: (cwd) => (world.noRepo ? null : { id: "r1", repoName: "app", repo: "app", branch: "main", isPrimary: true, worktreePath: cwd }),
    },
    say: { toast: (t) => said.push(t), track: none },
  });
}
beforeEach(() => {
  world = { intents: [], sessions: [], schedules: [], auto: true }; log = []; said = []; online = true; entries = [];
  filed.set(new Map()); confirmedDone.set(new Map()); peerJobs.set([]); S.pace.set(null); setPeerJobsDoor(null);
  bind();
});
const LIVE = (o) => [o];
const { NOW, HOUR, GARDEN } = H;
const sessions = [H.session()];
const words = (o) => H.said(H.entry(o));
const running = () => H.one(H.work({ id: "w", state: "running", startedAt: NOW - HOUR, sessionId: "deploy-1" }), { sessions });
const made = [{ repoId: "r1", name: "a.apk", relPath: ".claude/outbox/a.apk", size: 1 }, { repoId: "r1", name: "b.aab", relPath: ".claude/outbox/b.aab", size: 1 }];
const T = { kind: "at", rule: { kind: "once", at: NOW + HOUR } };

/** verb → [the item, what goes out, kept while the desktop is away?]. `null` for kept: it sends nothing to the desktop. */
const CASES = {
  start: [() => H.one(H.work({ id: "w", manual: true })), [{ t: "intent.run", id: "w", settledAt: null, lane: "intent:w", kept: false }, "follow w"], true],
  inTurn: [() => H.one(H.work({ id: "w", manual: true })), [{ t: "intent.update", id: "w", patch: { manual: false }, lane: "intent:w", kept: false }], true],
  again: [() => H.one(H.failed("x", { id: "w" })), [{ t: "intent.requeue", id: "w", failedAt: NOW - 3 * HOUR, lane: "intent:w", kept: false }], true],
  redo: [() => H.one(H.work({ id: "w", state: "done", settledAt: NOW })), [{ t: "backlog.fire", id: "w" }, "follow w"], false],
  edit: [() => H.one(H.failed("x", { id: "w" })), ["send new Sort the beds by sowing date"], null],
  retarget: [() => H.one(H.blocked("sessionGone", { id: "w", target: { kind: "session", sessionId: "gone" } })), ["send item Sort the beds by sowing date"], null],
  dropTime: [() => H.one(H.work({ id: "w", trigger: T, nextAt: NOW + HOUR })), LIVE({ t: "intent.update", id: "w", patch: { trigger: { kind: "idle" } } }), false],
  letPast: [() => H.one(H.blocked("budget", { id: "w" })), LIVE({ t: "intent.waive", id: "w", rung: "budget", on: true }), false],
  holdBudget: [() => H.one(H.blocked("budget", { id: "w" })), LIVE({ t: "intent.waive", id: "w", rung: "budget", on: false }), false],
  first: [() => H.one(H.work({ id: "w" })), LIVE({ t: "backlog.reorder", ids: ["w"] }), false],
  check: [() => H.one(H.failed("x", { id: "w" })), LIVE({ t: "backlog.check", id: "w" }), false],
  validate: [() => H.one(H.failed("x", { id: "w" })), LIVE({ t: "backlog.validate", id: "w" }), false],
  continue: [() => H.one(H.work({ id: "w", state: "done", settledAt: NOW })), [{ t: "backlog.continue", id: "w" }, "follow w"], false],
  done: [running, LIVE({ t: "backlog.done", id: "w" }), false],
  stop: [() => H.one(H.build({ id: "w", state: "running", startedAt: NOW })), LIVE({ t: "build.cancel", runId: "w" }), false],
  callOff: [() => H.one(H.launch({ id: "w" })), LIVE({ t: "intent.cancel", id: "w" }), false],
  remove: [() => H.one(H.work({ id: "w" })), LIVE({ t: "backlog.remove", id: "w" }), false],
  putAway: [() => H.one(H.failed("x", { id: "w" })), LIVE({ t: "backlog.archive", id: "w", archived: true }), false],
  bringFirst: [() => { world.intents = [H.work({ id: "first", archived: true }), H.work({ id: "w", trigger: { kind: "after", id: "first", title: "x" } })]; return D.findItem("w"); }, LIVE({ t: "backlog.archive", id: "first", archived: false }), false],
  bringBack: [() => H.one(H.failed("x", { id: "w", archived: true })), LIVE({ t: "backlog.archive", id: "w", archived: false }), false],
  pause: [() => H.one(H.rule({ id: "w" })), LIVE({ t: "schedule.setEnabled", id: "w", enabled: false }), false],
  resume: [() => H.one(H.rule({ id: "w", nextAt: null }, { paused: true })), LIVE({ t: "schedule.setEnabled", id: "w", enabled: true }), false],
  skipNext: [() => H.one(H.rule({ id: "w" })), LIVE({ t: "schedule.skipNext", id: "w" }), false],
  answer: [running, ["open questions"], null],
  signin: [running, ["attach deploy-1"], null],
  open: [running, ["attach deploy-1"], null],
  holder: [() => ({ ...H.one(H.work({ id: "w" })), facts: { holder: { sessionId: "deploy-1", label: "open 'deploy'" } } }), ["attach deploy-1"], null],
  retryNet: [running, LIVE({ t: "session.netRetryNow", id: "deploy-1" }), false],
  download: [() => H.one(H.build({ id: "w", state: "done", settledAt: NOW, result: { at: NOW, ok: true, detail: "", artifacts: made } })), [], null],
  openRule: [() => ({ ...H.one(H.build({ id: "w" })), row: { fromSchedule: { id: "r9", name: "Nightly" } } }), ["rule r9 the schedule “Nightly”"], null],
  openBuild: [() => H.one(H.build({ id: "w", state: "done", settledAt: NOW })), ["build r1"], null],
  followUp: [() => H.one(H.sweep(["running"])), ["open fanout"], null],
  openPace: [() => ({ key: "pace", id: "pace", kind: "pace", row: null, facts: {} }), ["open weekburn"], null],
  openPeer: [() => ({ key: "peer:mini:j", id: "j", kind: "peer", row: null, facts: {}, peer: { peer: "mini", jobId: "j" } }), ["peer j"], null],
  sendNow: [() => words({ ackId: "w" }), ["sendNow w"], null],
  hold: [() => words({ ackId: "w" }), ["hold w"], null],
  fix: [() => words({ ackId: "w" }), ["send unsent repair Ship the sorted list"], null],
  confirmDone: [() => words({ ackId: "w", status: "failed", failState: "unconfirmed", failedAt: NOW - HOUR }), [], null],
  discard: [() => words({ ackId: "w" }), ["delete w"], null],
};

test("every verb there is has a handler and a case here", () => {
  const src = readFileSync(new URL("../../waiting/verbKit.ts", import.meta.url), "utf8");
  const union = /export type WaitingVerbId =([\s\S]*?);/.exec(src)[1];
  const ids = [...union.matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
  assert.ok(ids.length > 30);
  assert.deepEqual([...A.HANDLED].sort(), ids, "a verb nobody handles");
  assert.deepEqual(Object.keys(CASES).sort(), ids, "a verb nobody tests");
});

for (const [id, [make, out, kept]] of Object.entries(CASES)) {
  test(`${id}: what goes out, and one receipt`, () => {
    world.sessions = sessions;
    setPeerJobsDoor({ refresh: none, open: (j) => { log.push(`peer ${j.jobId}`); return true; } });
    assert.equal(A.doVerb(make(), { id }), true);
    assert.deepEqual(log, out);
    assert.ok(said.length <= 1, `one tap, one receipt: ${said.join(" / ")}`);
    const silent = ["edit", "retarget", "answer", "signin", "open", "holder", "openRule", "openBuild", "followUp", "openPace", "openPeer", "sendNow", "fix"];
    assert.equal(said.length, silent.includes(id) ? 0 : 1, "a door shows itself, and the queue speaks for a message; all else says what it did");
    for (const s of said) assert.doesNotMatch(s, /\b(queued?|row|slot|archived?|dismissed|held|clock|gate|intent|fired?|assess)\b/i);
  });
  if (kept === null) continue;
  test(`${id} without the desktop: ${kept ? "kept for later" : "nothing changed, said in words"}`, () => {
    online = false; world.sessions = sessions;
    assert.equal(A.doVerb(make(), { id }), kept);
    assert.equal(said.length, 1);
    if (kept) { assert.equal(log.length, 1); assert.equal(log[0].kept, true); assert.match(said[0], /^Kept on this phone\./); }
    else { assert.deepEqual(log, []); assert.equal(said[0], A.OFFLINE); }
  });
}

test("a rule goes as a rule, with the runs of it that still wait on this phone", () => {
  entries = [H.entry({ mode: "op", op: { t: "schedule.run", id: "r" } })];
  A.doVerb(H.one(H.rule({ id: "r" })), { id: "remove" });
  assert.deepEqual(log, [{ t: "schedule.remove", id: "r" }, "drop 1"]);
  log = []; online = false;
  assert.equal(A.doVerb(H.one(H.rule({ id: "r" })), { id: "remove" }), false);
  assert.deepEqual(log, [], "refused: nothing is dropped here either");
});

test("a rule and a build share the lanes their kind always had, and no session is followed", () => {
  A.doVerb(H.one(H.rule({ id: "r" })), { id: "start" });
  A.doVerb(H.one(H.build({ id: "b", manual: true })), { id: "start" });
  assert.deepEqual(log.map((f) => f.lane), ["fanout", `build:${GARDEN}`]);
  assert.match(said[0], /Its times stay/);
});

test("a build rule opens the Build sheet on itself, and never the Send sheet", () => {
  const it = H.one(H.rule({ id: "r", payload: { kind: "build", cmd: "x", name: "APK" } }));
  A.doVerb(it, { id: "edit" });
  world.schedules = [{ id: "r" }]; A.doVerb(it, { id: "edit" });
  world.noRepo = true; A.doVerb(it, { id: "edit" });
  assert.deepEqual(log, ["build r1 rule r"]);
  assert.equal(said.length, 2);
});

test("words the background link wrote are neither rewritten nor deleted without asking", () => {
  const e = H.entry({ ackId: "w", relayedAt: NOW - HOUR });
  assert.equal(A.doVerb(H.said(e), { id: "edit" }), false);
  assert.deepEqual(log, []);
  assert.equal(said.length, 1);
  const stuck = H.said(H.entry({ ackId: "w", relayedAt: NOW - HOUR, status: "failed", failState: "other", failedAt: NOW - HOUR }));
  assert.equal(A.doVerb(stuck, { id: "discard" }), false, "it asks first");
  assert.deepEqual(log, []);
});

test("brought back: the mark of this phone goes, and the desktop is asked only for what it put away", () => {
  const i = H.failed("x", { id: "w" }), key = H.one(i).key;
  filed.set(new Map([[key, NOW]]));
  const it = H.one(i, { dismissed: filed.get() });
  assert.equal(A.doVerb(it, { id: "bringBack" }), true);
  assert.deepEqual([log, filed.get().size, said.length], [[], 0, 1]);
});

test("start this one first: in front of what waits for the same repo, and of nothing else", () => {
  world.intents = [H.work({ id: "a", order: 1 }), H.work({ id: "b", order: 2 }), H.work({ id: "c", order: 3 }), H.work({ id: "o", cwd: H.TRAIL }), H.work({ id: "t", manual: true }), H.work({ id: "l", trigger: T, nextAt: Date.now() + HOUR })];
  A.doVerb(D.findItem("c"), { id: "first" });
  assert.deepEqual(log, [{ t: "backlog.reorder", ids: ["c", "a", "b"] }]);
});

// ── Opening ─────────────────────────────────────────────────────────

test("what has not run opens as its own draft; everything else on its page", () => {
  const draft = (it) => { log = []; S.place.set({ repo: null, pages: [{ id: 0, at: "list" }] }); A.openItem(it); return log[0] ?? `page ${S.place.get().pages.at(-1).item}`; };
  assert.match(draft(H.one(H.work({ manual: true }))), /^send item/);
  assert.match(draft(H.one(H.work())), /^send item/);
  assert.match(draft(H.one(H.rule())), /^send item/);
  assert.match(draft(words({})), /^send unsent Ship/);
  assert.match(draft(words({ status: "failed", failState: "other", failedAt: NOW - HOUR })), /^send unsent repair/);
  assert.equal(draft({ key: "pace", kind: "pace", row: null }), "open weekburn");
  for (const it of [
    H.one(H.failed("x")), running(), H.one(H.work({ state: "done", settledAt: NOW })), H.one(H.build()), H.one(H.launch()), H.one(H.sweep(["running"])),
    H.one(H.rule({ payload: { kind: "build", cmd: "x", name: "APK" } })),
    words({ status: "failed", failState: "unconfirmed", failedAt: NOW - HOUR }), words({ mode: "upload", upload: { relPath: "x.png", name: "x.png" } }), words({ relayedAt: NOW - HOUR }),
  ]) assert.equal(draft(it), `page ${it.key}`, it.line);
});

// ── Several ─────────────────────────────────────────────────────────

const many = (...is) => H.list({ intents: is }).items;

test("two or more never start at once: they wait for their turn, in the messages that exist", () => {
  const items = many(H.work({ id: "a", manual: true }), H.failed("x", { id: "b" }), H.work({ id: "c", manual: true }), H.build({ id: "d", manual: true }));
  assert.equal(A.startInTurnMany(items), true);
  assert.deepEqual(log.map((f) => `${f.t} ${f.id}`).sort(), ["intent.requeue b", "intent.update a", "intent.update c"]);
  assert.ok(log.every((f) => f.t !== "intent.run"));
  assert.deepEqual(said, ["3 start one after another in each repo. 1 stayed as it was."]);
  said = []; world.auto = false;
  A.startInTurnMany(items);
  assert.match(said[0], /switched off, so they wait/);
  said = []; online = false; world.auto = true;
  A.startInTurnMany(items);
  assert.match(said[0], /^Kept on this phone\. They start one after another/);
});

test("remove, put away, bring back, without a time: one receipt each, and what cannot is counted as left", () => {
  const rule = H.rule({ id: "r" }), a = H.failed("x", { id: "a" }), run = H.work({ id: "n", state: "running", startedAt: NOW });
  entries = [H.entry({ mode: "op", op: { t: "schedule.run", id: "r" } })];
  assert.equal(A.removeMany(many(rule, a, run)), true);
  assert.deepEqual(log.map((f) => f.t ? `${f.t} ${f.id}` : f).sort(), ["backlog.remove a", "drop 1", "schedule.remove r"]);
  assert.deepEqual(said, ["2 removed. 1 stayed as it was."]);
  log = []; said = [];
  A.putAwayMany(many(a, run));
  assert.deepEqual([log, said.length], [[{ t: "backlog.archive", id: "a", archived: true }], 1]);
  log = []; said = [];
  const gone = { ...a, archived: true }, here = H.failed("y", { id: "h" }), key = H.one(here).key;
  filed.set(new Map([[key, NOW]]));
  A.bringBackMany(H.list({ intents: [gone, here], dismissed: filed.get() }).items);
  assert.deepEqual([log, filed.get().size, said], [[{ t: "backlog.archive", id: "a", archived: false }], 0, ["2 back in the list."]]);
  log = []; said = [];
  const missed = H.failed("missed — the desktop was busy", { id: "m", trigger: T });
  const unsure = H.failed("Instruction sent but not confirmed on screen", { id: "u", trigger: T, sessionId: "deploy-1" });
  A.dropTimeMany(many(missed, unsure, a));
  assert.deepEqual(log, [{ t: "intent.update", id: "m", patch: { trigger: { kind: "idle" } } }], "one that may have run is not brought back to life");
  assert.equal(said.length, 1);
  for (const f of [A.removeMany, A.putAwayMany, A.bringBackMany, A.dropTimeMany]) {
    log = []; said = []; online = false;
    assert.equal(f(many(missed, gone)), false);
    assert.deepEqual([log, said], [[], [A.OFFLINE]]);
  }
});

test("removing words in bulk leaves one the background link wrote", () => {
  const list = [words({ ackId: "a" }), words({ ackId: "b", relayedAt: NOW - HOUR })];
  A.removeMany(list);
  assert.deepEqual([log, said], [["delete a"], ["1 removed. 1 stayed as it was."]]);
});

test("a bulk verb is never offered to an item whose page would not", () => {
  const items = many(H.work({ id: "a" }), H.failed("x", { id: "b", target: { kind: "session", sessionId: "gone" } }));
  assert.equal(A.startInTurnMany(items), false);
  assert.ok(!pageVerbs(items[0]).some((v) => v.id === "inTurn"));
  assert.deepEqual(log, []);
});

test("a failed tap goes with the next one on that item, and with the item", () => {
  const no = (id) => H.entry({ ackId: `no-${id}`, mode: "op", op: { t: "intent.run", id }, status: "failed", failState: "refused", reason: "no room", failedAt: NOW });
  const item = (id) => H.list({ intents: [H.work({ id, manual: true })], outbox: entries }).items[0];
  entries = [no("w"), no("other")];
  A.doVerb(item("w"), { id: "start" });
  assert.deepEqual(log.filter((x) => typeof x === "string" && x.startsWith("delete")), ["delete no-w"], "the other item keeps its own");
  log = []; A.doVerb(item("w"), { id: "edit" });
  assert.ok(!log.includes("delete no-w"), "opening it settles nothing");
  log = []; online = false; A.doVerb(item("w"), { id: "remove" });
  assert.deepEqual(log, [], "refused: the last answer stays");
  log = []; online = true; A.removeMany([item("w")]);
  assert.ok(log.includes("delete no-w"));
  log = []; A.startInTurnMany([item("w")]);
  assert.ok(log.includes("delete no-w"));
});

test("a new order is one message about exactly these", () => {
  assert.equal(A.runInOrder(["b", "a"]), true);
  assert.deepEqual([log, said.length], [[{ t: "backlog.reorder", ids: ["b", "a"] }], 1]);
  log = []; said = []; online = false;
  assert.equal(A.runInOrder(["b", "a"]), false);
  assert.deepEqual([log, said], [[], [A.OFFLINE]]);
});

test("without a time while nothing starts by itself: it does not promise a turn", () => {
  const i = H.failed("missed — the desktop was busy", { id: "m", trigger: T });
  A.dropTimeMany(many(i));
  assert.match(said[0], /starts when its turn comes/);
  said = []; world.auto = false; A.dropTimeMany(many(i));
  assert.match(said[0], /waits until you start it/);
});

test("the desktop's no to a run comes as a sentence: only that one ends the wait", () => {
  A.doVerb(H.one(H.work({ id: "w", state: "done", settledAt: NOW })), { id: "redo" });
  assert.doesNotThrow(() => { A.onHostWords("something else"); A.onHostWords("run now: it is already running"); A.onHostWords("run now: again"); });
});

test("a finished item opens as a new one, also where the desktop would still take a change to it", () => {
  const seeds = [];
  core().send.seedFromIntent = (i) => seedFromIntent(i);
  core().nav.openSend = (s) => seeds.push(s);
  A.doVerb(H.one(H.work({ id: "w", archived: true })), { id: "edit" });
  const [s] = seeds;
  assert.deepEqual([s.edit, s.scheduleId, s.when, s.boxKeeps], [undefined, undefined, undefined, true], "looked at and left, its words are the item's own, not a draft to rescue");
  assert.match(s.origin, /^This one is finished\. Sending makes a new item/);
});

test("start says what the tap saw of its end, so a late one never runs a finished item again", () => {
  A.doVerb(H.one(H.build({ id: "b", state: "failed", settledAt: NOW - HOUR, result: { at: NOW - HOUR, ok: false, detail: "exit 1" } })), { id: "start" });
  assert.equal(log[0].settledAt, NOW - HOUR);
});

test("a message put away keeps its words under Finished, and nothing is sent", () => {
  const e = H.entry({ ackId: "w", status: "failed", failState: "other", failedAt: Date.now() - HOUR });
  assert.equal(A.doVerb(H.said(e), { id: "putAway" }), true);
  assert.deepEqual([log, [...filed.get().keys()], said], [[], ["queue:w"], ["Put away with its words. It is under Finished."]]);
  log = []; said = [];
  A.doVerb(H.said(e, { dismissed: filed.get() }), { id: "bringBack" });
  assert.deepEqual([log, filed.get().size], [[], 0]);
});

test("one item that is not here yet opens its own page, from every door that names one", () => {
  for (const aim of [{ item: "soon" }, { repo: GARDEN, keys: ["soon"], label: "A prompt finished" }]) {
    openScreen(aim);
    assert.deepEqual(S.place.get().pages.at(-1).item, "soon", JSON.stringify(aim));
    assert.equal(S.place.get().pages.at(-1).at, "item");
  }
  openScreen({ keys: ["a", "b"], label: "2 items" });
  assert.equal(S.place.get().pages.at(-1).at, "cut");
});

test("what happens when a running one is done is changed without starting anything", () => {
  A.setAtEnd("w", { closeWhenDone: true }); A.setAtEnd("w", { flagWhenDone: false });
  assert.deepEqual(log, [{ t: "backlog.update", id: "w", closeWhenDone: true }, { t: "backlog.update", id: "w", flagWhenDone: false }]);
  assert.equal(said.length, 2);
  online = false; log = [];
  assert.equal(A.setAtEnd("w", { closeWhenDone: true }), false);
  assert.deepEqual(log, []);
});

test("several undelivered messages into the backlog: the words are there before the message leaves, each waits for a tap", () => {
  const e = (ackId, o = {}) => H.entry({ ackId, text: `words ${ackId}`, status: "failed", failState: "other", failedAt: Date.now() - HOUR, ts: Date.now() - HOUR, ...o });
  entries = [e("a"), e("b"), e("c", { text: "names a lost picture" }), e("d", { failState: "unconfirmed" }), e("e", { relayedAt: Date.now() - HOUR })];
  const items = entries.map((x) => D.findItem(x.ackId)).filter(Boolean);
  core().queue.queueBacklog = (o) => { if (/lost/.test(o.text)) return null; log.push(o); return false; };
  core().queue.drop = (id) => { log.push(`drop ${id}`); entries = entries.filter((x) => x.ackId !== id); };
  assert.equal(intoBacklog(items), true);
  assert.deepEqual(log, [
    { text: "words a", repoDir: GARDEN, label: "words a", hold: true }, "drop a", { text: "words b", repoDir: GARDEN, label: "words b", hold: true }, "drop b",
  ], "one that may have run, one the background link wrote, and a refused one all stay");
  assert.deepEqual(entries.map((x) => x.ackId), ["c", "d", "e"]);
  assert.match(said[0], /^2 put in the backlog\. They wait for your tap there\. 3 stayed here\.$/);
  log = [];
  assert.equal(intoBacklog(items.slice(0, 2)), false, "a second tap finds them gone");
  assert.deepEqual(log, []);
});
