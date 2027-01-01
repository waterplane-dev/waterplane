/**
 * The one button and the page's verbs. The rule that matters most: words that may have run are never
 * offered to run again.
 *
 *     node --test packages/web/src/waiting/verbs.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { BUSY_ASK, NO_LINK, pageVerbs, rowVerb } from "./verbs.ts";
import { DAY, HOUR, MIN, NOW, at, blocked, build, entry, failed, launch, list, one, rule, said, session, sweep, work } from "./waitingHarness.mjs";

const button = (i, over) => { const v = rowVerb(one(i, over)); return v && `${v.id}:${v.label}`; };
const page = (it) => pageVerbs(it).map((v) => v.id);
const pageOf = (i, over) => page(one(i, over));
const sessions = [session()];
const AGAIN = ["start", "again", "redo", "sendNow"];

test("the button: what moves the item, or nothing", () => {
  assert.equal(button(work({ manual: true })), "start:start");
  assert.equal(button(work({ manual: true, origin: "proposed:find-flaky" })), "start:start");
  assert.equal(button(blocked("gate")), "start:start");
  assert.equal(button(blocked("awaitingAnswer", { blockSessionId: "deploy-1" }), { sessions }), "answer:answer");
  assert.equal(button(blocked("auth", { blockSessionId: "deploy-1" }), { sessions }), "signin:sign in");
  assert.equal(button(blocked("sessionGone")), "retarget:choose a session");
  assert.equal(button(blocked("sessionBudget", { blockSessionId: "deploy-1" }), { sessions }), "open:open");
  assert.equal(button(failed("the session exited before the task finished")), "again:again");
  assert.equal(button(failed("build failed (exit 1)", { payload: { kind: "build", cmd: "x", name: "APK" } })), "start:again");
  assert.equal(button(sweep(["failed", "done"])), null, "a sweep cannot be run again: its page says which repos");
  assert.equal(button(work({ state: "running", startedAt: NOW, sessionId: "deploy-1" }), { sessions: [session({ awaitingInput: true })] }), "answer:answer");
  assert.equal(button(work({ state: "running", startedAt: NOW, sessionId: "deploy-1" }), { sessions }), null);
  for (const quiet of [work(), rule(), work({ state: "done", settledAt: NOW })]) assert.equal(button(quiet), null);
});

test("a failed item aimed at a closed session: no button, and its page says what to do first", () => {
  const f = failed("x", { target: { kind: "session", sessionId: "gone" } });
  assert.equal(button(f, { sessions }), null);
  const verbs = pageVerbs(one(f, { sessions }));
  assert.match(verbs.find((v) => v.id === "again").blocked, /closed/);
  assert.equal(verbs.find((v) => v.id === "retarget").tone, "primary");
});

test("what may have run is opened, never run again", () => {
  const unsure = [
    said(entry({ status: "failed", failState: "unconfirmed", failedAt: NOW - HOUR })),
    said(entry({ status: "failed", failState: "unconfirmed", failedAt: NOW - 5000 })),
    said(entry({ status: "failed", failState: "unconfirmed", failedAt: NOW - HOUR }), { online: false }),
    said(entry({ status: "failed", failState: "unsubmitted", failedAt: NOW - HOUR })),
    one(failed("Instruction sent but not confirmed on screen — a prompt may be capturing input.", { sessionId: "deploy-1" }), { sessions }),
    one(failed("typed but the Return was swallowed — open the session", { sessionId: "deploy-1" }), { sessions }),
    one(failed("Instruction sent but not confirmed on screen", { sessionId: "deploy-1", settledAt: NOW - 9 * DAY }), { sessions }),
  ];
  for (const it of unsure) {
    const ids = [rowVerb(it)?.id, ...page(it)];
    for (const id of AGAIN) assert.ok(!ids.includes(id), `${it.line}: offers ${id}`);
    assert.ok(ids.includes("open"), it.line);
  }
  assert.equal(rowVerb(unsure[0]).id, "open");
  assert.ok(page(unsure[0]).includes("confirmDone"));
});

test("a prompt left in the box of a session that has closed can go again", () => {
  assert.equal(button(failed("typed but the Return was swallowed — open the session", { sessionId: "gone" }), { sessions }), "again:again");
});

test("an opening whose picture never came: again would leave it out, so only the page offers that", () => {
  const it = one(launch({ state: "failed", blockReason: undefined, settledAt: NOW - HOUR, result: { at: NOW, ok: false, detail: "map.png never arrived" } }));
  assert.equal(rowVerb(it), null);
  assert.equal(pageVerbs(it)[0].label, "open it without the files");
});

test("words on this phone", () => {
  const v = (e, over) => { const b = rowVerb(said(entry(e), over)); return b && `${b.id}:${b.label}`; };
  assert.equal(v({}), null);
  assert.equal(v({}, { online: false }), null);
  assert.equal(v({}, { goneLanes: new Set(["deploy-1"]) }), "retarget:choose a session");
  assert.equal(v({ status: "failed", failState: "other", failedAt: NOW - HOUR }), "sendNow:again");
  assert.equal(v({ status: "failed", failState: "refused", reason: "no", failedAt: NOW - HOUR }), "edit:rewrite");
  const ids = page(said(entry()));
  for (const id of ["sendNow", "hold", "retarget", "edit", "discard"]) assert.ok(ids.includes(id), id);
  const off = pageVerbs(said(entry(), { online: false })).find((x) => x.id === "sendNow");
  assert.match(off.blocked, /^No connection yet/);
});

test("offline: a verb the desktop must hear now says so, one that is kept works", () => {
  const verbs = pageVerbs(one(work({ manual: true }), { online: false }));
  const by = Object.fromEntries(verbs.map((v) => [v.id, v]));
  for (const id of ["start", "inTurn", "edit"]) assert.equal(by[id].blocked, undefined, id);
  for (const id of ["remove", "putAway", "done"]) assert.equal(by[id].blocked, NO_LINK, id);
  assert.equal(rowVerb(one(blocked("sessionGone"), { online: false })).blocked, NO_LINK);
  assert.equal(rowVerb(one(failed("x"), { online: false })).blocked, undefined);
});

test("a tap already on its way is not offered twice", () => {
  const w = work({ manual: true }), f = failed("x");
  const op = (o) => ({ outbox: [entry({ mode: "op", sessionId: "x", op: o })] });
  const a = one(w, op({ t: "intent.run", id: w.id }));
  assert.equal(rowVerb(a), null);
  assert.match(pageVerbs(a).find((v) => v.id === "start").blocked, /already/);
  assert.equal(rowVerb(one(f, op({ t: "intent.requeue", id: f.id, failedAt: f.settledAt }))), null);
});

test("a failed build has one next step, and its button says it is a second time", () => {
  const made = { at: NOW, ok: false, detail: "build failed (exit 1)", artifacts: [{ name: "a.apk", relPath: "a.apk", size: 1, mtime: NOW }] };
  const b = one(build({ state: "failed", settledAt: NOW, result: made }));
  assert.equal(rowVerb(b).again, true);
  assert.deepEqual(pageVerbs(b).filter((v) => v.tone === "primary").map((v) => v.label), ["try again"]);
});

test("the page of each kind", () => {
  assert.deepEqual(pageOf(work({ manual: true })), ["start", "inTurn", "edit", "check", "done", "putAway", "remove"]);
  assert.deepEqual(pageOf(work()), ["start", "edit", "first", "check", "done", "putAway", "remove"]);
  const timed = { trigger: { kind: "at", rule: { kind: "once", at: at(10, 17) } }, nextAt: at(10, 17) };
  assert.deepEqual(pageOf(blocked("notYet", timed)), ["start", "edit", "dropTime", "check", "done", "putAway", "remove"]);
  assert.ok(pageOf(blocked("budget")).includes("letPast"));
  assert.ok(pageOf(work({ pastBudget: { at: NOW - MIN, until: NOW + HOUR } })).includes("holdBudget"));
  assert.deepEqual(pageOf(rule()), ["start", "pause", "skipNext", "edit", "remove"]);
  assert.deepEqual(pageOf(rule({ nextAt: null, blockReason: "gate" }, { paused: true })), ["start", "resume", "edit", "remove"]);
  assert.deepEqual(pageOf(build({ state: "running", startedAt: NOW })), ["stop"]);
  const made = { at: NOW, ok: true, detail: "build succeeded", artifacts: [{ name: "a.apk", relPath: "a.apk", size: 1, mtime: NOW }] };
  assert.deepEqual(pageOf(build({ state: "done", settledAt: NOW, result: made })), ["download", "openBuild", "putAway", "remove"]);
  assert.deepEqual(pageOf(launch()), ["start", "callOff"]);
  assert.deepEqual(pageOf(sweep(["failed", "done"], {}, { sessionId: "s1" })), ["followUp", "putAway"], "removing its head would leave its repos behind");
  assert.deepEqual(pageOf(work({ state: "running", startedAt: NOW, sessionId: "deploy-1" }), { sessions }), ["open", "check", "validate", "done"]);
  assert.ok(pageOf(work({ state: "done", settledAt: NOW })).includes("redo"));
  assert.deepEqual(pageOf(work({ state: "done", settledAt: NOW, archived: true })).filter((v) => v.startsWith("put") || v.startsWith("bring")), ["bringBack"]);
});

test("an agent's own withdrawal is not offered again; a person's call-off is", () => {
  const off = (detail, origin) => pageOf(work({ origin, state: "canceled", settledAt: NOW, result: { at: NOW, ok: false, detail } }));
  assert.ok(!off("called off by the agent that posted it", "agent").includes("redo"));
  assert.ok(off("called off from the phone", "agent").includes("redo"));
});

test("peers and the week open what they are", () => {
  const peer = list({ peerJobs: [{ peer: "pc", jobId: "j", state: "running", since: NOW, cwd: "/x", peerSessionId: "p1", peerBase: "http://pc:8770" }] }).items[0];
  assert.equal(rowVerb(peer), null);
  assert.deepEqual(page(peer), ["openPeer"]);
  const pace = list({ pace: { available: true, pickedThisWeek: true, running: [], plan: null, prefs: { repos: [], recurring: true, weekOf: null } } }).items[0];
  assert.deepEqual(page(pace), ["openPace"]);
});

test("at most one main verb, no id twice, and plain words", () => {
  const all = [
    work({ manual: true }), work(), blocked("budget"), blocked("sessionGone"), failed("x"), rule(), build({ state: "done", settledAt: NOW }), launch(),
    work({ state: "done", settledAt: NOW, sessionId: "deploy-1" }), failed("x", { settledAt: NOW - 9 * DAY }), failed("x", { target: { kind: "session", sessionId: "gone" } }),
    blocked("awaitingAnswer", { blockSessionId: "deploy-1" }), work({ state: "running", startedAt: NOW, sessionId: "deploy-1" }),
  ].map((i) => one(i, { sessions: [session({ awaitingInput: true })] }));
  for (const it of [...all, said(entry()), said(entry({ status: "failed", failState: "refused", reason: "no", failedAt: NOW }))]) {
    const verbs = pageVerbs(it);
    assert.ok(verbs.filter((v) => v.tone === "primary").length <= 1, `${it.line}: ${JSON.stringify(verbs)}`);
    assert.equal(new Set(verbs.map((v) => v.id)).size, verbs.length, page(it).join());
    for (const v of verbs) for (const s of [v.label, v.blocked ?? "", v.confirm ?? ""]) {
      assert.doesNotMatch(s, /\b(queued?|rows?|slots?|rungs?|assess\w*|archived?|dismiss\w*|held|clock|gate|intents?|fire[ds]?|host)\b/i);
    }
    for (const v of verbs) if (v.blocked) assert.match(v.blocked, /^[A-Z].*\.$/, "a reason is a sentence");
  }
});

test("a second agent in one checkout is asked about, on the row and on the page", () => {
  const busy = { sessions: [session({ id: "other", cwd: work().cwd, turnActive: true })] };
  const it = one(work({ manual: true }), busy);
  assert.equal(rowVerb(it).confirm, BUSY_ASK);
  assert.equal(pageVerbs(it).find((v) => v.id === "start").confirm, BUSY_ASK);
  assert.equal(rowVerb(one(work({ manual: true }))).confirm, undefined);
});

test("a done item can be edited into a new one; a spent rule too", () => {
  for (const over of [{ state: "done" }, { state: "canceled" }]) assert.ok(pageOf(work({ ...over, settledAt: NOW })).includes("edit"));
  assert.ok(pageOf(rule({ state: "done", settledAt: NOW, trigger: { kind: "at", rule: { kind: "once", at: NOW - HOUR } }, nextAt: null })).includes("edit"));
});

test("what the desktop would refuse every time is not offered", () => {
  const spent = { kind: "at", rule: { kind: "once", at: NOW - HOUR } };
  const files = { kind: "files", needs: ["a.png"], deadlineAt: NOW - HOUR };
  const dead = [
    failed("missed", { origin: "schedule:build", payload: { kind: "build", cmd: "x", name: "APK" }, trigger: spent, nextAt: null }),
    launch({ state: "failed", settledAt: NOW, trigger: files, missing: ["a.png"] }),
    failed("the item it waited for is gone", { trigger: { kind: "after", id: "nobody" } }),
  ];
  for (const i of dead) {
    const ids = [rowVerb(one(i))?.id, ...pageOf(i)];
    for (const id of AGAIN) assert.ok(!ids.includes(id), `${i.result?.detail ?? i.id}: offers ${id}`);
  }
});

test("behind one that was put away: the main verb brings that one back, and it can still be started alone", () => {
  const then = work({ id: "then", trigger: { kind: "after", id: "first", title: "Sort the beds" } });
  const it = (over) => list({ intents: [work({ id: "first", archived: true }), then], ...over }).items.find((x) => x.id === "then");
  assert.deepEqual([rowVerb(it()).id, rowVerb(it()).label], ["bringFirst", "bring it back"]);
  const verbs = pageVerbs(it());
  assert.deepEqual(verbs.filter((v) => v.tone === "primary").map((v) => v.id), ["bringFirst"]);
  assert.ok(verbs.some((v) => v.id === "start"));
  assert.match(pageVerbs(it({ online: false })).find((v) => v.id === "bringFirst").blocked, /not connected/);
});

test("a message that failed or may have run can be put away with its words kept, and brought back", () => {
  const over = { status: "failed", failedAt: NOW - HOUR };
  for (const o of [{ failState: "other" }, { failState: "refused", reason: "no room" }, { failState: "unconfirmed" }, { failState: "unsubmitted" }]) {
    const e = entry({ ...over, ...o }), ids = page(said(e));
    assert.ok(ids.indexOf("putAway") >= 0 && ids.indexOf("putAway") < ids.indexOf("discard"), `${o.failState}: ${ids}`);
    const away = said(e, { dismissed: new Map([[`queue:${e.ackId}`, NOW]]) });
    assert.deepEqual([away.group, away.putAway, page(away)], ["finished", true, ["bringBack", "discard"]], o.failState);
  }
  assert.ok(!page(said(entry())).includes("putAway"), "one that still goes out is not put away");
  const e = entry({ ...over, failState: "other" });
  assert.equal(said(e, { dismissed: new Map([[`queue:${e.ackId}`, NOW - 2 * HOUR]]) }).group, "unsent", "failed again since: it is back");
});
