/**
 * `noteHookFallback`: a hook that is LATE is not a hook that is missing.
 *
 * On the live host (2.1.358, 2026-12-28) four re-attached sessions each took
 * their first prompt after a restart, the prompt hook landed 1.0 to 4.2 s
 * later, and the delivery had already filed a `hook.pipe` fallback at 0.7 s.
 * The owed hook now gets the spawn grace; only a pipe still silent after it is
 * a miss, and still once per session.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

// Read at module load. Short, so the wait is testable.
const GRACE = 60;
process.env.WATERPLANE_HEALTH_GRACE_MS = String(GRACE);
const { noteHookFallback } = await import("../dist/sessions/turn.js");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const VIA = "silence heuristics";

function harness({ age = 10_000 } = {}) {
  const notes = [];
  const s = { info: { id: "s1", running: true }, spawnedAt: Date.now() - age, hooksActive: false };
  const core = {
    sessions: new Map([["s1", s]]),
    noteFor: (_s, signal, outcome, o) => notes.push([signal, outcome, o?.via]),
  };
  return { s, notes, note: () => noteHookFallback(core, "s1", VIA) };
}

test("a hook that arrives inside the grace leaves no miss", async () => {
  const h = harness();
  h.note();
  await wait(GRACE / 4);
  h.s.hooksActive = true;
  await wait(GRACE * 3);
  assert.deepEqual(h.notes, []);
});

test("a pipe that stays silent is filed, once per session", async () => {
  const h = harness();
  h.note();
  h.note(); // the delivery and the silence timer both take the fallback
  assert.deepEqual(h.notes, [], "not before the owed hook had its time");
  await wait(GRACE * 3);
  h.note();
  await wait(GRACE * 3);
  assert.deepEqual(h.notes, [["hook.pipe", "fallback", VIA]]);
});

test("a session that ends during the wait is no evidence", async () => {
  const h = harness();
  h.note();
  h.s.info.running = false;
  await wait(GRACE * 3);
  assert.deepEqual(h.notes, []);
});

test("a late answer does not spend the once-per-session note", async () => {
  const h = harness();
  h.note();
  h.s.hooksActive = true;
  await wait(GRACE * 3);
  h.s.hooksActive = false; // the channel went down again
  h.note();
  await wait(GRACE * 3);
  assert.deepEqual(h.notes, [["hook.pipe", "fallback", VIA]]);
});
