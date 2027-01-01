/**
 * One posted piece of work, one row (`activityRows.ts`): what this phone holds and what the desktop holds. What a
 * mistake here costs: words that run twice, a button that is off and does not say why, a picture that is not shown.
 *
 *     node --test packages/web/src/activityRows.test.mjs
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { activityRows, intentTitle, onlyUploadsFailed, restorableFailed } from "./activityRows.ts";

const NOW = 1_700_000_000_000;
const deps = {
  isEditableEntry: (e) => e.status === "queued" && e.mode !== "upload" && !e.answer,
  isCreateOp: (e) => e.mode === "op" && e.op?.t === "session.create",
  repoName: (cwd) => cwd.split("/").pop(),
};
const rowsOf = (over = {}) => activityRows({ now: NOW, online: true, deps, ...over });
const only = (over) => { const rows = rowsOf(over); assert.equal(rows.length, 1); return rows[0]; };
/** The row of one queue entry. */
const sent = (e = {}, over = {}) => only({ outbox: [entry(e)], ...over });
/** The row of one intent. */
const held = (i) => only({ intents: [i] });
const action = (r, id) => r.actions.find((a) => a.id === id);

const intent = (over = {}) => ({
  id: "i1", cwd: "/dev/myapp",
  payload: { kind: "prompt", steps: ["add the export button"] },
  target: { kind: "repo" }, trigger: { kind: "idle" },
  state: "queued", createdAt: NOW, ...over,
});

/** A parked `session.create`: the only thing that waits on files. */
const launch = (over = {}) => intent({
  id: "L1", trigger: { kind: "files", needs: ["a.jpg"], deadlineAt: NOW + 3600e3 },
  payload: { kind: "prompt", steps: ["use shot.jpg"] },
  missing: ["a.jpg"], state: "blocked", blockReason: "filesMissing",
  blockDetail: "waiting for a.jpg", createdAt: NOW - 1000, ...over,
});

/** A standing rule on the wall clock. */
const schedule = (over = {}) => intent({
  id: "s1", label: "weekly sweep",
  trigger: { kind: "at", rule: { kind: "weekly" }, graceMin: 30 },
  target: { kind: "repos", dirs: ["/a", "/b"] },
  payload: { kind: "prompt", steps: ["audit"] },
  nextAt: NOW + 7200e3, state: "blocked", blockReason: "notYet", ...over,
});

/** A shell command, no agent. */
const buildRun = (over = {}) => intent({
  id: "r1", target: { kind: "shell" }, trigger: { kind: "now" },
  payload: { kind: "build", buildId: "b", name: "Release APK", cmd: "gradle", cwd: "/dev/myapp" },
  state: "done", settledAt: NOW,
  result: { at: NOW, ok: true, detail: "finished", exitCode: 0, artifacts: [] }, ...over,
});

/** A sweep: the parent, plus one child per repo sharing its `groupId`. */
const sweep = (targets, over = {}) => [
  intent({ id: "f1", groupId: "f1", origin: "fanout:run", target: { kind: "repos", dirs: targets.map((t) => t.cwd) },
    payload: { kind: "prompt", steps: ["bump deps"] }, createdAt: NOW - 60_000, ...over }),
  ...targets.map((t, n) => intent({
    id: `f1-${n}`, groupId: "f1", origin: "fanout", cwd: t.cwd, title: t.title,
    payload: { kind: "prompt", steps: ["bump deps"] }, target: { kind: "repo", fresh: true },
    createdAt: NOW - 60_000 + n, order: n,
    state: t.state, sessionId: t.sessionId,
    result: t.error ? { at: NOW, ok: false, detail: t.error } : undefined,
    settledAt: t.state === "done" || t.state === "failed" ? NOW : undefined,
  })),
];
const entry = (over = {}) => ({ ackId: "a1", sessionId: "s1", cwd: "/dev/myapp", text: "fix the failing test", ts: NOW - 60_000, status: "queued", ...over });


// ── Words on this phone ─────────────────────────────────────────────────────

test("without a connection it waits for that, whatever else would hold it", () => {
  for (const why of ["gate", "serial", "held", "backoff"]) {
    const r = sent({}, { online: false, queueBlocked: new Map([["a1", why]]), goneLanes: new Set(["s1"]) });
    assert.deepEqual([r.state, r.blockReason], ["blocked", "offline"], why);
  }
});

test("what the queue says holds it, in the shared words; a pause between two tries is none of them", () => {
  const want = { gate: "gate", budget: "budget", serial: "serial", held: "sessionBusy", lane: "sessionBusy", inflight: "sessionBusy", pendingCreate: "sessionBusy", uploadFailed: "filesMissing", backoff: null };
  for (const [why, reason] of Object.entries(want)) {
    const r = sent({}, { queueBlocked: new Map([["a1", why]]) });
    assert.deepEqual([r.state, r.blockReason], ["blocked", reason], why);
  }
  assert.equal(sent().state, "queued", "nothing holds it");
});

test("only words are stranded by a session that is gone: a file is an HTTP POST", () => {
  const goneLanes = new Set(["s1"]);
  assert.equal(sent({}, { goneLanes }).blockReason, "sessionGone");
  assert.equal(action(sent({}, { goneLanes }), "open").disabledReason, "that session is gone");
  assert.equal(sent({ mode: "upload" }, { goneLanes }).state, "queued");
});

const session = (over) => [{ id: "s1", cwd: "/dev/myapp", title: "myapp · main", running: true, createdAt: NOW, ...over }];
const held1 = { queueBlocked: new Map([["a1", "held"]]) };

test("held by a question: answering it comes first, since sending into the box would answer it", () => {
  const r = sent({ holdUntilIdle: true }, { ...held1, sessions: session({ prompt: { kind: "select", question: "overwrite the branch?", options: [] } }) });
  assert.equal(r.blockReason, "awaitingAnswer");
  assert.equal(r.actions[0].id, "answer");
  const trust = sent({ holdUntilIdle: true }, { ...held1, sessions: session({ prompt: { kind: "trust", question: "trust this folder?", options: [] } }) });
  assert.equal(trust.blockReason, "sessionBusy", "delivery accepts that one by itself");
});

test("held by a usage limit is not a busy turn", () => {
  const limit = { blocked: true, blockedSince: NOW, resetAt: null, nextAttemptAt: null, attempts: 0, weekly: false, autoContinue: true, autoContinueOverride: null };
  assert.equal(sent({}, { ...held1, sessions: session({ limit }) }).blockReason, "limit");
});

test("on the wire is `starting`: the bytes went, the turn has not begun", () => {
  const r = sent({ status: "pending", sentAt: NOW });
  assert.equal(r.state, "starting");
  for (const a of r.actions.filter((x) => !["open", "fix"].includes(x.id))) assert.equal(a.disabledReason, "already on its way", a.id);
});

// The same ackId again is answered with the verdict the desktop recorded, and types nothing. `unconfirmed` is dated
// old on purpose: a fresh one is still being asked about, below.
for (const [failState, want, age] of [["unconfirmed", /may have run/, 10 * 60_000], ["unsubmitted", /composer/, 0], ["stale", /same no/, 0], ["refused", /refused again/, 0]]) {
  test(`"try again" is refused with its reason after ${failState}, and a rewrite is open`, () => {
    const r = sent({ status: "failed", failState, failedAt: NOW - age });
    assert.equal(r.state, "failed");
    assert.match(action(r, "sendNow").disabledReason, want);
    assert.equal(action(r, "edit").disabledReason, undefined, "it posts a fresh ackId");
  });
}

test("a failure nobody recorded may be tried again, also with the link down", () => {
  for (const online of [true, false]) {
    const r = sent({ status: "failed", failState: "other", failedAt: NOW }, { online });
    assert.equal(action(r, "sendNow").disabledReason, undefined);
  }
  assert.match(action(sent({}, { online: false }), "sendNow").disabledReason, /no connection/);
});

test("what the desktop is STILL confirming is no failure, and trying again is off", () => {
  const fresh = { status: "failed", failState: "unconfirmed", failedAt: NOW - 7_000 };
  const r = sent(fresh);
  assert.equal(r.state, "running");
  assert.match(action(r, "sendNow").disabledReason, /still confirming/);
  const settled = sent({ ...fresh, hostSettled: true });
  assert.equal(settled.state, "failed");
  assert.match(action(settled, "sendNow").disabledReason, /may have run/);
});

test("`save as done` is offered only where the desktop could not tell", () => {
  const on = (failState) => !!action(sent({ status: "failed", failState, failedAt: NOW - 5000 }), "confirmDone");
  assert.deepEqual(["unconfirmed", "refused", "unsubmitted", "stale"].map(on), [true, false, false, false]);
});

test("every action that is off says why", () => {
  const rows = rowsOf({ online: false, outbox: [
    entry({ mode: "upload" }), entry({ ackId: "a2", answer: { fingerprint: "f", question: "q?", label: "yes" } }),
    entry({ ackId: "a3", status: "pending" }), entry({ ackId: "a4", mode: "op", op: { t: "build.run" } }), entry({ ackId: "a5", status: "failed", failState: "stale" }),
  ] });
  for (const r of rows) for (const a of r.actions) if ("disabledReason" in a) assert.ok(a.disabledReason?.length > 0, `${r.key}/${a.id}`);
});

// ── Words and files ─────────────────────────────────────────────────────────

test("the title is a head, the words are kept whole", () => {
  const text = "a long prompt ".repeat(60).trim();
  const r = sent({ text });
  assert.equal(r.fullText, text);
  assert.ok(r.title.length < 300 && r.title.endsWith("…"));
});

test("an upload is its file, never its label", () => {
  const relPath = ".claude/inbox/1000074690-mtmw2965bdb334.jpg";
  const r = sent({ mode: "upload", text: "file · 1000074690-mtmw2965bdb334.jpg", upload: { repoId: "r", name: "x.jpg", relPath, size: 10, type: "image/jpeg" } });
  assert.deepEqual([r.fullText, r.attachText], [null, relPath]);
  assert.match(action(r, "edit").disabledReason, /no words to rewrite/);
});

test("words name their own files: typed, inside an opening, or held by the desktop", () => {
  const text = "look at .claude/inbox/combined-3-screens.png and fix the strip";
  assert.equal(sent({ text }).attachText, text);
  assert.equal(sent({ mode: "op", text: "open a session", op: { t: "session.create", prompt: text } }).attachText, text);
  assert.equal(held(launch({ payload: { kind: "prompt", steps: [text] } })).attachText, text);
  assert.equal(held(intent({ payload: { kind: "prompt", steps: [text] } })).attachText, text);
});

test("an answer and a build name no files at all", () => {
  assert.equal(sent({ text: "2\r", answer: { fingerprint: "f", question: "q?", label: "yes" } }).attachText, null);
  assert.equal(held(buildRun()).attachText, null);
});

// ── What the desktop holds ──────────────────────────────────────────────────

test("its state and its reason are the desktop's own", () => {
  const r = held(intent({ state: "blocked", blockReason: "budget" }));
  assert.deepEqual([r.state, r.blockReason, r.actions], ["blocked", "budget", []]);
});

test("a create in the send queue AND on the desktop is one row, the desktop's, until that one settled", () => {
  const outbox = [entry({ ackId: "L1", mode: "op", op: { t: "session.create", ackId: "L1" }, text: "open a session" })];
  assert.equal(only({ outbox, intents: [launch()] }).subject.source, "intent");
  assert.equal(rowsOf({ outbox, intents: [launch({ state: "done", settledAt: NOW })] }).length, 2);
});

test("a sweep is one row: its repos and its follow-ups are folded into it", () => {
  const intents = [
    ...sweep([{ cwd: "/a", title: "a", state: "done", sessionId: "sa" }, { cwd: "/b", title: "b", state: "done", sessionId: "sb" }], { state: "done", settledAt: NOW }),
    intent({ id: "f1-fu", groupId: "f1", origin: "fanout:fu:batch1", cwd: "/a", target: { kind: "sessions", sessionIds: ["sa"] }, state: "done", settledAt: NOW }),
  ];
  assert.equal(only({ intents }).id, "f1");
});

test("work is called by its words, a rule and a build by their name", () => {
  const words = ["look at this screenshot and fix the overlap"];
  const minted = "file · 1000074690-mtmw2965bdb334.jpg"; // what the send queue puts in `label` for an upload
  assert.equal(held(intent({ label: minted, payload: { kind: "prompt", steps: words } })).title, words[0]);
  assert.equal(held(intent({ label: minted, headline: "the overlap", payload: { kind: "prompt", steps: words } })).title, "the overlap");
  assert.equal(held(schedule()).title, "weekly sweep");
  assert.equal(held(buildRun()).title, "Release APK");
  // The desktop fills a rule's `title` with the start of its prompt, and that is no name.
  const steps = [`${"tidy the card and stop it cutting the prompt twice ".repeat(4)}then run the tests`];
  const named = (title) => held(schedule({ label: undefined, title, payload: { kind: "prompt", steps } })).title;
  assert.match(named(steps[0].slice(0, 120)), /then run the tests/);
  assert.equal(named("weekly usage sweep"), "weekly usage sweep");
});

test("the chain picker names an item as its row does, un-clipped: what it stores can never be made whole again", () => {
  for (const i of [intent(), schedule(), buildRun()]) assert.equal(intentTitle(i), held(i).title);
  assert.equal(intentTitle(intent({ payload: { kind: "prompt", steps: ["x".repeat(400)] } })).length, 400);
});

// ── What a person said about it ─────────────────────────────────────────────

test("put away is a mark: the words and the buttons stay", () => {
  const e = { status: "failed", failState: "other", failedAt: NOW };
  const r = sent(e, { dismissed: new Map([["queue:a1", NOW]]) });
  assert.equal(r.dismissedAt, NOW);
  assert.deepEqual([r.fullText, r.actions], [sent(e).fullText, sent(e).actions]);
});

test("`it did run` is the person's word, so the row is done", () => {
  const r = sent({ status: "failed", failState: "unconfirmed", failedAt: NOW - 5000 }, { confirmedDone: new Map([["queue:a1", NOW - 1000]]) });
  assert.deepEqual([r.state, r.confirmedDoneAt], ["done", NOW - 1000]);
});

// ── Restore ─────────────────────────────────────────────────────────────────

test("Restore never offers an upload's label as a message", () => {
  const rows = [
    { ackId: "u1", status: "failed", mode: "upload", text: "file · 1000074239-mtepifb76e8d47.jpg" },
    { ackId: "p1", status: "failed", mode: "input", text: "what do you make of this .claude/inbox/1000074239-mtepifb76e8d47.jpg" },
  ];
  assert.equal(restorableFailed(rows).ackId, "p1", "the words, not the filename");
  assert.equal(onlyUploadsFailed(rows), false);
});

test("with only a dead upload, Restore has nothing to put in a box", () => {
  // The prompt got through and the picture did not — so there is no text to
  // restore, and the honest next step is the attachment's own re-attach button.
  const rows = [{ ackId: "u1", status: "failed", mode: "upload", text: "file · x.jpg" }];
  assert.equal(restorableFailed(rows), null);
  assert.equal(onlyUploadsFailed(rows), true);
});

test("ops stay excluded, and an op beside an upload is still nothing to restore", () => {
  const rows = [
    { ackId: "o1", status: "failed", mode: "op", text: "open myapp · main" },
    { ackId: "u1", status: "failed", mode: "upload", text: "file · x.jpg" },
  ];
  assert.equal(restorableFailed(rows), null);
  assert.equal(onlyUploadsFailed(rows), false, "an op is not a file — the message must not claim it is");
});

test("the NEWEST prose row is the one offered", () => {
  const rows = [
    { ackId: "p1", status: "failed", mode: "input", text: "older" },
    { ackId: "u1", status: "failed", mode: "upload", text: "file · x.jpg" },
    { ackId: "p2", status: "failed", mode: "input", text: "newer" },
    { ackId: "p3", status: "queued", mode: "input", text: "not failed" },
  ];
  assert.equal(restorableFailed(rows).ackId, "p2");
});
