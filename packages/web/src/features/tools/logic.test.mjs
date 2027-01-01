import test from "node:test";
import assert from "node:assert/strict";

import {
  ACTION_IDS, NOTE_DELAY_MS, OVERLAY_IDS, archiveBackendHint, bootReachNote, outageWhen, sinceWhen, readingsLine, archiveBackends, archiveStartRepo, knownFeatureIds, liveConversationIds,
  callerName, callerWhen, callerWhere, callersAsRead, callersLine, placeOf,
} from "./logic.ts";

const desc = (id, label, caps = {}, extra = {}) => ({ id, label, caps, ...extra });

test("archive backends: no frame, or an empty one, is claude alone (no chip row)", () => {
  assert.deepEqual(archiveBackends(null), [{ id: "claude", label: "Claude Code" }]);
  assert.deepEqual(archiveBackends([]), [{ id: "claude", label: "Claude Code" }]);
});

test("archive backends: claude first, then only backends whose facts include conversations, in frame order", () => {
  const frame = [
    desc("bravo", "Bravo"), // fact absent: never a tab
    desc("acme", "Acme", { conversations: true }),
    desc("shell", "Shell", { conversations: true }, { kind: "shell" }),
    desc("claude", "Claude Code (desk)", { conversations: true }),
    desc("delta", "Delta", { conversations: false }),
  ];
  assert.deepEqual(archiveBackends(frame), [
    { id: "claude", label: "Claude Code (desk)" },
    { id: "acme", label: "Acme" },
  ]);
});

test("the non-claude hint names the backend's own label and says what is not offered", () => {
  const h = archiveBackendHint("Acme");
  assert.match(h, /one Acme wrote; resuming one starts Acme\./);
  assert.match(h, /forking and bookmarks are not offered for Acme yet/);
});

test("live conversation ids include a plugin session's backendSessionId", () => {
  const s = liveConversationIds([{ claudeSessionId: "c1" }, { backendSessionId: "p1" }, {}]);
  assert.deepEqual([...s].sort(), ["c1", "p1"]);
});

test("a session with neither id contributes nothing", () => {
  assert.equal(liveConversationIds([{}, { claudeSessionId: undefined, backendSessionId: undefined }]).size, 0);
});

test("the catalog prefixes every id the way track() records it, toolbar ids first", () => {
  const ids = knownFeatureIds(["diff", "model"]);
  assert.deepEqual(ids.slice(0, 2), ["toolbar:diff", "toolbar:model"]);
  assert.ok(ids.includes("overlay:storage"));
  assert.ok(ids.includes("action:speedtest.run"));
  assert.equal(ids.length, 2 + OVERLAY_IDS.length + ACTION_IDS.length);
});

test("every overlay this feature owns is in the catalog, so it can read zero uses", () => {
  for (const o of ["speedtest", "secret", "features", "storage", "nethealth", "localrt", "archive", "context", "fanout", "toolbar", "hdrcmd", "snippets"]) {
    assert.ok(OVERLAY_IDS.includes(o), o);
  }
});

test("the assessment's generated ids are in the catalog", () => {
  assert.ok(ACTION_IDS.includes("assess.run"));
  assert.ok(ACTION_IDS.some((a) => a.startsWith("assess.bulk.")));
});

test("live conversation ids skip sessions with no conversation id", () => {
  const s = liveConversationIds([{ claudeSessionId: "a" }, {}, { claudeSessionId: "b" }, { claudeSessionId: "a" }]);
  assert.deepEqual([...s].sort(), ["a", "b"]);
});

test("the archive opens on the repo in context, else the first listed, else nothing", () => {
  assert.equal(archiveStartRepo("r2", ["r1", "r2"]), "r2");
  assert.equal(archiveStartRepo(null, ["r1", "r2"]), "r1");
  assert.equal(archiveStartRepo(undefined, []), "");
});

// ── The reach guard (R-connection-046) ───────────────────────────────────

test("an outage row's when-words: one day, or across midnight", () => {
  const now = new Date(2026, 11, 13, 15, 0).getTime();
  assert.equal(outageWhen(new Date(2026, 11, 12, 19, 20).getTime(), new Date(2026, 11, 12, 20, 1).getTime(), now), "yesterday 19:20–20:01");
  assert.equal(outageWhen(new Date(2026, 11, 12, 23, 50).getTime(), new Date(2026, 11, 13, 0, 20).getTime(), now), "yesterday 23:50–today 00:20");
});

test("the readings line names only what the guard kept", () => {
  assert.equal(readingsLine({ pressure: "critical", swapUsedGb: 31.4, swapFreeGb: 0.6 }), "memory pressure critical · swap 0.6 GB free of 32.0");
  assert.equal(readingsLine({ internet: "down", dns: "failing", mystery: 3 }), "internet down · DNS failing");
  assert.equal(readingsLine({}), "");
});

/** A fake link and clock for the note. */
function rig(report) {
  let online = true, now = 1_000_000, seen = null;
  const subs = new Set(), timers = [], toasts = [];
  let reads = 0;
  const d = {
    online: () => online, subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
    read: async () => { reads += 1; return report; }, seen: () => seen, markSeen: (id) => { seen = id; },
    toast: (t) => toasts.push(t), now: () => now,
    setTimer: (fn, ms) => { const t = { fn, at: now + ms, live: true }; timers.push(t); return () => { t.live = false; }; },
  };
  const tick = async (ms) => { now += ms; for (const t of timers) if (t.live && t.at <= now) { t.live = false; t.fn(); } await new Promise((r) => setImmediate(r)); };
  const link = (v) => { online = v; for (const f of subs) f(); };
  return { d, tick, link, toasts, reads: () => reads, at: () => now };
}

test("R-connection-046 after a reconnect the cause of the gap just ended is named once", async () => {
  const report = { ok: true, supported: true, beatAt: 0, version: 1, ongoing: null, outages: [] };
  const r = rig(report);
  bootReachNote(r.d);
  await r.tick(NOTE_DELAY_MS); // the app-open read: nothing yet
  r.link(false);
  const downAt = r.at();
  await r.tick(10 * 60_000);
  report.outages = [{ id: "memory-1", start: downAt, end: r.at(), cause: "memory", readings: {}, action: "unloaded qwen3:32b" }];
  r.link(true);
  await r.tick(NOTE_DELAY_MS - 1);
  assert.equal(r.toasts.length, 0, "waits for the guard's next run to have written the gap");
  await r.tick(1);
  assert.equal(r.toasts.length, 1);
  assert.match(r.toasts[0], /out of reach for 10 min: memory ran out/);
  r.link(false); await r.tick(5 * 60_000); r.link(true); await r.tick(NOTE_DELAY_MS);
  assert.equal(r.toasts.length, 1, "the same outage is never named twice");
});

test("a short drop reads nothing; an unsupported desktop says nothing", async () => {
  const r = rig({ ok: true, supported: false, beatAt: null, version: null, ongoing: null, outages: [] });
  bootReachNote(r.d);
  await r.tick(NOTE_DELAY_MS);
  const after = r.reads();
  r.link(false); await r.tick(20_000); r.link(true); await r.tick(NOTE_DELAY_MS);
  assert.equal(r.reads(), after, "under a minute down is the link's own business");
  assert.equal(r.toasts.length, 0);
});

// ── Who used a local model (R-local-models-007) ──

const session = { kind: "session", key: "s", title: "bench the models", models: { a: 60_000 }, live: true, program: "python bench.py" };
const program = { kind: "program", key: "p", program: "python -m hablaya", models: { a: 60_000 } };

test("the card counts its rows, and says when none of them is a session", () => {
  assert.equal(callersLine([]), "nobody seen using it yet");
  assert.equal(callersLine([session, session]), "2 sessions");
  assert.equal(callersLine([session, program]), "1 session + 1 other program");
  assert.equal(callersLine([program]), "no session, 1 program");
});

test("a row says when and how; connected is never worded as used", () => {
  assert.equal(callerWhen(session, "a", 240_000), "last used it 3m ago");
  assert.equal(callerWhen({ ...session, models: {}, now: { model: "a" } }, "a", 0), "connected now");
  assert.equal(callerWhen({ ...session, models: {}, runsOn: "a" }, "a", 0), "runs on it");
  assert.equal(callerWhen(session, undefined, 240_000), "a · last used it 3m ago");
  assert.equal(callerWhen({ ...session, models: {}, unknownAt: 60_000 }, undefined, 240_000), "used a local model 3m ago, not known which");
});

test("the second line says where, and that a program belongs to no session", () => {
  assert.equal(callerWhere(session, "app"), "app · through python bench.py");
  assert.equal(callerWhere({ ...session, live: undefined, program: undefined }, "app"), "app · ended");
  assert.equal(callerWhere(program, "spanish-teacher"), "a program in spanish-teacher, started by no session");
  assert.equal(callerName(program), "python -m hablaya");
});

test("a folder inside a repo is that repo, the deepest one, by the name a person gave it", () => {
  const repos = [{ worktreePath: "/d/app", repoName: "app" }, { worktreePath: "/d/app/wt", repoName: "app", displayName: "App two" }];
  assert.equal(placeOf("/d/app/server", repos), "app");
  assert.equal(placeOf("/d/app/wt/x", repos), "App two");
  assert.equal(placeOf("/d/apple", repos), "apple");
  assert.equal(placeOf(undefined, repos), null);
});

test("a kept copy never says connected now, and drops who was only connected", () => {
  const rows = [{ ...session, now: { model: "a" } }, { ...session, key: "only", models: {}, now: { model: "a" } }, { ...session, key: "runs", models: {}, runsOn: "a" }];
  assert.deepEqual(callersAsRead(rows, true), rows);
  const kept = callersAsRead(rows, false);
  assert.deepEqual(kept.map((c) => c.key), ["s", "runs"]);
  assert.ok(kept.every((c) => c.now === undefined));
});

test("R-connection-050 an outage still going names its day when that was not today", () => {
  const now = new Date(2026, 11, 29, 15, 0).getTime();
  assert.doesNotMatch(sinceWhen(new Date(2026, 11, 29, 14, 21).getTime(), now), /Dec|yesterday|today/);
  assert.match(sinceWhen(new Date(2026, 11, 25, 14, 21).getTime(), now), /Dec/);
});
