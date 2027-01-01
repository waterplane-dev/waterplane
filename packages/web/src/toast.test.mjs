import test from "node:test";
import assert from "node:assert/strict";

import { showToast, toastMs, toastLog, clearToastLog, onToast, dismissToast, dismissToastIf, phoneHalfFirst, toastLift, TOAST_GAP } from "./toast.ts";

// ── Where the feed puts this phone's messages ─────────────────────────────
//
// Reported: a long toast's full text "must still show in the notifications
// list". It was there — below every desktop alert, off the bottom of the sheet.

test("the phone's half goes first when it holds the newest row", () => {
  const rows = [{ ts: 200, text: "a", n: 1 }];
  assert.equal(phoneHalfFirst(100, rows), true);
  assert.equal(phoneHalfFirst(undefined, rows), true);
  assert.equal(phoneHalfFirst(300, rows), false);
  assert.equal(phoneHalfFirst(100, []), false);
});

// ── How long a sentence stays up ──────────────────────────────────────────
//
// Reported: toasts "disappear too fast to read". Every one of them had the same
// 2200 ms, so "copied" and a three-line explanation of why a send is being held
// were granted the same reading time. The clock is now the length of the words.
//
// The floor and the ceiling are the two ends worth pinning: without a floor a
// one-word toast flashes, and without a ceiling a paragraph pasted into a toast
// covers the screen it is explaining for a minute.

test("a short message still gets the base", () => {
  assert.equal(toastMs(""), 3000);
  assert.ok(toastMs("copied") > 3000);
});

test("a longer message gets longer, monotonically", () => {
  const short = toastMs("queued");
  const long = toastMs("queued — waiting until the session can take it");
  assert.ok(long > short, `${long} should exceed ${short}`);
  assert.ok(long > 3000);
});

test("a pasted paragraph is capped, not a minute long", () => {
  assert.equal(toastMs("x".repeat(10_000)), 12_000);
});

// ── Every toast is also a row ─────────────────────────────────────────────
//
// The other half of the same report: the sentences "don't list in the
// notification list". The host's feed only ever held what crossed the wire.

test("what was said is kept, newest first", () => {
  clearToastLog();
  showToast("first");
  showToast("second");
  const rows = toastLog();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].text, "second");
  assert.equal(rows[1].text, "first");
  assert.equal(rows[0].n, 1);
});

test("the same words again bump a count rather than pushing the list down", () => {
  clearToastLog();
  showToast("queued");
  showToast("queued");
  showToast("queued");
  const rows = toastLog();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].n, 3);
});

test("the log is bounded — an app-lifetime of toasts cannot grow without end", () => {
  clearToastLog();
  for (let i = 0; i < 200; i++) showToast(`message ${i}`);
  const rows = toastLog();
  assert.ok(rows.length <= 80, `kept ${rows.length}`);
  // The cap trims the OLDEST: the newest sentence is the one being re-read.
  assert.equal(rows[0].text, "message 199");
});

// ── Dismissing takes it off screen, not out of the log ────────────────────

test("a tap clears the screen and keeps the row", () => {
  clearToastLog();
  let shown = null;
  const off = onToast((m) => { shown = m; });
  showToast("tap me");
  assert.equal(shown, "tap me");
  dismissToast();
  assert.equal(shown, null);
  assert.equal(toastLog()[0].text, "tap me");
  off();
  clearToastLog();
});

// ── A row that announced a desktop alert can open it ──────────────────────
//
// Reported: the feed's rows "can not be clicked". The host's feed lives in
// memory, so after a restart the toasted copy of "Needs your decision" was the
// only one left — and it named a session without leading to it.

test("a toast that announced an alert keeps it on its row, across a repeat", () => {
  clearToastLog();
  const item = { id: "n1", ts: 1, kind: "prompt", title: "Needs your decision · myrepo", body: "", sessionId: "s1" };
  showToast(item.title, item);
  assert.equal(toastLog()[0].notif?.sessionId, "s1");
  showToast(item.title);
  assert.equal(toastLog()[0].n, 2);
  assert.equal(toastLog()[0].notif?.id, "n1", "a repeat without an alert must not drop the one it had");
  showToast("copied");
  assert.equal(toastLog()[0].notif, undefined);
  clearToastLog();
  dismissToast();
});

test("dismissToastIf retires only the toast that still says those words", () => {
  let now = "x";
  const off = onToast((m) => { now = m; });
  showToast("sending Yes");
  dismissToastIf("sending No");
  assert.equal(now, "sending Yes");
  dismissToastIf("sending Yes");
  assert.equal(now, null);
  showToast("something newer");
  dismissToastIf("sending Yes");
  assert.equal(now, "something newer");
  dismissToast();
  clearToastLog();
  off();
});

// ── A phone row leads somewhere ───────────────────────────────────────────
//
// Reported: "I need to be able to click notifications and land in the
// respective UI" — "2 new images" and "reading the repo to judge these 11"
// were rows with nowhere to go.

test("a toast row keeps where it was said, and an explicit target beats it", async () => {
  const { setToastWhere, toastLeadsTo, cleanGo } = await import("./toast.ts");
  clearToastLog();
  setToastWhere(() => ({ sessionId: "s1" }));
  showToast("queued");
  assert.deepEqual(toastLog()[0].go, { sessionId: "s1" });
  showToast("2 new images", undefined, undefined, { image: { repoId: "r", relPath: "a.png" }, sessionId: "s2" });
  assert.deepEqual(toastLog()[0].go, { image: { repoId: "r", relPath: "a.png" }, sessionId: "s2" });
  showToast("reading the repo");
  toastLeadsTo("reading the repo", { assessRepoId: "r" });
  assert.deepEqual(toastLog()[0].go, { assessRepoId: "r" });
  toastLeadsTo("other words", { sessionId: "x" });
  assert.deepEqual(toastLog()[0].go, { assessRepoId: "r" });
  setToastWhere(() => null);
  showToast("copied");
  assert.equal(toastLog()[0].go, undefined);
  assert.equal(cleanGo({ sessionId: 3, junk: 1 }), undefined);
  setToastWhere(null);
  dismissToast();
});

// ── A toast never lies across a footer's buttons ─────────────────────────

const box = (top, height) => ({ top, height, bottom: top + height });

test("no footer on screen: the usual place", () => {
  assert.equal(toastLift([], 900), null);
  assert.equal(toastLift([box(0, 0)], 900), null, "a footer that is not drawn is no footer");
});

test("a footer lifts the toast clear of its top edge", () => {
  // The assessment's footer: buttons at 770, a sentence under them, 900 high.
  assert.equal(toastLift([box(770, 60)], 900), 130 + TOAST_GAP);
});

test("the higher of two footers wins, a bar in the upper half does not count", () => {
  assert.equal(toastLift([box(820, 60), box(700, 60)], 900), 200 + TOAST_GAP);
  assert.equal(toastLift([box(120, 60)], 900), null);
});
