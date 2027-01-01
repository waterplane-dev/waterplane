/**
 * What a screen may claim about a synced write.
 *
 * Pure and DOM-free, so `node --test` runs it straight over the TypeScript the
 * way `activityRows.test.mjs` does. Every rule here is one a person reads off a
 * screen and acts on, and every one of them fails silently: a `synced` printed
 * on a phone that has been off the tunnel for a day is worse than no line at
 * all, which is the whole reason this store exists.
 *
 *     node --test packages/web/src/syncState.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { noteLocalWrite, noteSuperseded, noteSynced, outstandingSync, resetSyncState, setSyncOnline, syncSentence, syncStateOf, worstSync } from "./syncState.ts";

const K = "myapp.pad";
const T0 = 1_700_000_000_000;

test("a key nobody has written or heard about says NOTHING", () => {
  resetSyncState();
  // The cold-start window. A confident answer here is the one thing that must
  // not happen — `settings.all` lands on hello and closes it off the source.
  assert.equal(syncStateOf(K).phase, "unknown");
  assert.equal(syncSentence(syncStateOf(K)), null);
});

test("a local write with a live link is `pending`, and says it is only on this device", () => {
  resetSyncState();
  setSyncOnline(true);
  noteLocalWrite(K, T0);
  assert.equal(syncStateOf(K).phase, "pending");
  assert.match(syncSentence(syncStateOf(K), "your notes"), /only on this device/);
});

test("the same write with NO link is `offline` — a different fact, and a different sentence", () => {
  resetSyncState();
  setSyncOnline(false);
  noteLocalWrite(K, T0);
  // Collapsing these two is how a push that is genuinely stuck reads as a bad
  // tunnel for a week. `useRemoteResource` splits error from offline for the
  // same reason.
  assert.equal(syncStateOf(K).phase, "offline");
  assert.match(syncSentence(syncStateOf(K)), /no connection/);
});

test("the host's echo is the receipt — it turns pending into synced", () => {
  resetSyncState();
  setSyncOnline(true);
  noteLocalWrite(K, T0);
  noteSynced(K, T0);
  assert.equal(syncStateOf(K).phase, "synced");
  assert.match(syncSentence(syncStateOf(K), "your notes"), /on more than this device/);
});

test("an echo OLDER than our write does not confirm it", () => {
  resetSyncState();
  setSyncOnline(true);
  noteSynced(K, T0);          // the desktop's copy, from before
  noteLocalWrite(K, T0 + 500); // …and then we wrote again
  assert.equal(syncStateOf(K).phase, "pending");
});

test("a write after a confirmation goes back to pending — the receipt is per write, not per key", () => {
  resetSyncState();
  setSyncOnline(true);
  noteLocalWrite(K, T0);
  noteSynced(K, T0);
  noteLocalWrite(K, T0 + 1000);
  assert.equal(syncStateOf(K).phase, "pending");
});

test("hearing the host's value for a key we never wrote is `synced` — nothing of ours is outstanding", () => {
  resetSyncState();
  setSyncOnline(true);
  noteSynced(K, T0);
  assert.equal(syncStateOf(K).phase, "synced");
});

test("another device's newer value is `superseded`, and the sentence refuses to call it a loss", () => {
  resetSyncState();
  setSyncOnline(true);
  noteLocalWrite(K, T0);
  noteSuperseded(K, T0 + 10);
  assert.equal(syncStateOf(K).phase, "superseded");
  const said = syncSentence(syncStateOf(K), "your notes");
  assert.match(said, /another device/);
  // The host is last-write-wins on the whole value, and the pad merges per note
  // on adopt (`shared/pad.ts`), so nothing of this device's was dropped. Saying
  // "deleted" here would be false AND would send a person hunting for a rescue.
  assert.match(said, /nothing of yours was deleted/);
});

test("a later local write clears `superseded` — this phone has the newest word again", () => {
  resetSyncState();
  setSyncOnline(true);
  noteSuperseded(K, T0);
  noteLocalWrite(K, T0 + 1);
  assert.equal(syncStateOf(K).phase, "pending");
});

test("a sheet reports the WORST of the keys it edits, ranked by what a person must know", () => {
  resetSyncState();
  setSyncOnline(true);
  noteSynced("a", T0);
  noteLocalWrite("b", T0);            // pending
  noteLocalWrite("c", T0); noteSuperseded("c", T0 + 5); // superseded
  assert.equal(worstSync(["a", "b", "c"]).phase, "superseded");
  assert.equal(worstSync(["a", "b"]).phase, "pending");
  assert.equal(worstSync(["a"]).phase, "synced");
});

test("one unheard-of key never silences a real answer about the others", () => {
  resetSyncState();
  setSyncOnline(true);
  noteSynced("a", T0);
  assert.equal(worstSync(["a", "never-written"]).phase, "synced");
  // …and wins only when it is all there is.
  assert.equal(worstSync(["never-written"]).phase, "unknown");
});

test("going offline re-words a pending write without forgetting it", () => {
  resetSyncState();
  setSyncOnline(true);
  noteLocalWrite(K, T0);
  assert.equal(syncStateOf(K).phase, "pending");
  setSyncOnline(false);
  assert.equal(syncStateOf(K).phase, "offline");
  assert.equal(syncStateOf(K).wroteAt, T0);
  setSyncOnline(true);
  assert.equal(syncStateOf(K).phase, "pending");
});

test("a confirmed key stays confirmed when the link drops — the desktop still has it", () => {
  resetSyncState();
  setSyncOnline(true);
  noteLocalWrite(K, T0);
  noteSynced(K, T0);
  setSyncOnline(false);
  // The link being down says nothing about what the desktop already holds, and
  // re-wording this as "offline" would retract a true statement.
  assert.equal(syncStateOf(K).phase, "synced");
});

// ── queueSync: the things that ride the send queue, not the settings merge ──

// ── A list that says the good case ONCE, at its head ─────────────────────────

test("the chip sentence agrees in number with its caller", () => {
  assert.match(syncSentence({ phase: "synced" }, "your notes", true), /your notes are on more than this device/);
  assert.match(syncSentence({ phase: "synced" }, "this schedule", false), /this schedule is on more than this device/);
});

// ── outstandingSync: how much this phone is still holding alone ─────────────

test("outstandingSync counts only what is genuinely still here", () => {
  resetSyncState();
  setSyncOnline(true);
  noteLocalWrite("a", T0);              // pending
  noteLocalWrite("b", T0);
  noteSynced("b", T0);                  // synced — nothing outstanding
  noteLocalWrite("c", T0);
  noteSuperseded("c", T0 + 1);          // replaced: nothing of OURS is waiting
  assert.equal(outstandingSync(["a", "b", "c", "never-written"]), 1);
  setSyncOnline(false);
  // Offline is still outstanding — the desktop does not have it either way.
  assert.equal(outstandingSync(["a", "b", "c"]), 1);
});

test("outstandingSync is zero when this phone has written nothing", () => {
  resetSyncState();
  assert.equal(outstandingSync(["a", "b"]), 0);
});
