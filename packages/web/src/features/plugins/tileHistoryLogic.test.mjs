import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";
const {
  HISTORY_CACHE_MAX, LIST_FRESH_MS, SCRUB_REST_MS, canScrub, cleanHistory, createLru, entriesFor, entryAt, historyEmptyWords, historyWhenWords, listStale, livePos,
  lookBackWords, neighbourIds, pictureLoading, posOf, secClock, stepPos,
} = await import("./tileHistoryLogic.ts");
const { shouldPoll } = await import("./tileLogic.ts");

const ago = (t, now) => `${Math.round((now - t) / 60000)}m ago`;
const e = (id, capturedAt, lastSeenAt = capturedAt, more = {}) => ({ id, mime: "image/png", bytes: 10, capturedAt, lastSeenAt, ...more });
// Newest first, as the desktop lists them.
const list = [e("c", 3000), e("b", 2000), e("a", 1000)];

test("R-plugins-068 the slider runs oldest → now: position n is live, p < n is entries[n-1-p]", () => {
  assert.equal(livePos(list), 3);
  assert.equal(entryAt(list, 0).id, "a");
  assert.equal(entryAt(list, 2).id, "c");
  assert.equal(entryAt(list, 3), null);
  assert.equal(entryAt(list, -1), null);
  assert.equal(entryAt(list, 1.5), null);
  assert.equal(posOf(list, "a"), 0);
  assert.equal(posOf(list, "c"), 2);
  assert.equal(posOf(list, null), 3);
  assert.equal(posOf(list, "gone"), 3);
  // A newer entry added at the front leaves an older one's position where it was.
  assert.equal(posOf([e("d", 4000), ...list], "b"), posOf(list, "b"));
});

test("R-plugins-068 steps stay inside oldest..now; neighbours are fetched ahead, never 'now'", () => {
  assert.equal(stepPos(0, -1, 3), 0);
  assert.equal(stepPos(3, 1, 3), 3);
  assert.equal(stepPos(3, -1, 3), 2);
  assert.deepEqual(neighbourIds(list, 1), ["a", "c"]);
  assert.deepEqual(neighbourIds(list, 2), ["b"]);
  assert.deepEqual(neighbourIds(list, 0), ["b"]);
  assert.equal(SCRUB_REST_MS, 120);
});

test("R-plugins-073 a past picture's line names its app and device, each once", () => {
  const ago = () => "3m ago", t = new Date(2026, 11, 5, 11, 12, 4).getTime();
  const one = (more) => ({ id: "a", mime: "image/png", bytes: 1, capturedAt: t, lastSeenAt: t, ...more });
  assert.equal(historyWhenWords(one({ label: "my-app", about: { app: "my-app", device: "fenix 8" } }), t, ago), "11:12:04 · 3m ago · my-app · fenix 8");
  assert.equal(historyWhenWords(one({ shows: "Pixel_9", about: { device: "Pixel_9 · sdk_gphone64" } }), t, ago), "11:12:04 · 3m ago · Pixel_9 · sdk_gphone64");
  const cleaned = cleanHistory({ ok: true, entries: [one({ about: { app: 7, device: " fenix 8 " } })], recording: null });
  assert.deepEqual(cleaned.entries[0].about, { device: "fenix 8" });
});

test("R-plugins-072 loading: while another picture than the one asked for is drawn, until it lands or fails", () => {
  assert.equal(pictureLoading("b", "a", null), true);
  assert.equal(pictureLoading("b", null, null), true);
  assert.equal(pictureLoading("b", "b", null), false);
  assert.equal(pictureLoading("b", "a", "the desktop did not answer."), false);
  assert.equal(pictureLoading(null, "a", null), false, "now is the live picture");
});

test("R-plugins-068 when a past picture was on screen, in the phone's time, with label and shows", () => {
  const t = new Date(2026, 11, 5, 11, 12, 4).getTime();
  assert.equal(secClock(t), "11:12:04");
  assert.equal(historyWhenWords(e("x", t), t + 180_000, ago), "11:12:04 · 3m ago");
  const span = e("y", t - 122_000, t, { label: "step 3: settings", shows: "fenix7" });
  assert.equal(historyWhenWords(span, t + 180_000, ago), "shown 11:10:02–11:12:04 · 3m ago · step 3: settings · fenix7");
  assert.equal(historyWhenWords(e("z", t, t + 400, { label: "  " }), t, ago), "11:12:04 · 0m ago");
  // Past 20 h the clock alone is ambiguous: the weekday goes first.
  const day = new Date(t).toLocaleDateString([], { weekday: "short" });
  assert.equal(historyWhenWords(e("w", t), t + 21 * 3600e3, (x, n) => `${Math.round((n - x) / 3600e3)}h ago`), `${day} 11:12:04 · 21h ago`);
});

test("R-plugins-068 looking back pauses the 2 s loop, and the line says so only when it was on", () => {
  assert.equal(shouldPoll({ auto: true, visible: true, mounted: 1, lookingBack: true }), false);
  assert.equal(shouldPoll({ auto: true, visible: true, mounted: 1, lookingBack: false }), true);
  assert.match(lookBackWords(true), /paused/);
  assert.equal(lookBackWords(false), null);
});

test("R-plugins-068 no scrub control without a past; the 'not recorded' line only when empty AND not recording", () => {
  assert.equal(canScrub(null), false);
  assert.equal(canScrub({ entries: [] }), false);
  assert.equal(canScrub({ entries: list }), true);
  assert.equal(historyEmptyWords(null), null);
  assert.equal(historyEmptyWords({ entries: [], recording: { everyMs: 10_000 } }), null);
  assert.equal(historyEmptyWords({ entries: list, recording: null }), null);
  assert.match(historyEmptyWords({ entries: [], recording: null }), /records this tile only while it is on for a repo/);
});

test("R-plugins-068 a malformed entry or recording is dropped, never drawn; a refusal passes through", () => {
  const raw = { ok: true, entries: [e("ok", 1), { id: "", mime: "image/png", capturedAt: 1, lastSeenAt: 1 }, e("gif", 1, 1, { mime: "image/gif" }), null, { id: "n", mime: "image/png", capturedAt: "1", lastSeenAt: 1 }], recording: { everyMs: "x" } };
  const c = cleanHistory(raw);
  assert.equal(c.ok, true);
  assert.deepEqual(c.entries.map((x) => x.id), ["ok"]);
  assert.equal(c.recording, null);
  assert.deepEqual(cleanHistory({ ok: true, entries: [], recording: { everyMs: 10_000 } }).recording, { everyMs: 10_000 });
  assert.deepEqual(cleanHistory({ ok: false, error: "no such tile" }), { ok: false, error: "no such tile" });
});

test("R-plugins-068 the picture cache keeps the most recently used, and says what it drops (to revoke it)", () => {
  assert.equal(HISTORY_CACHE_MAX, 40);
  const dropped = [];
  const c = createLru(2, (v) => dropped.push(v));
  c.set("a", "A"); c.set("b", "B");
  assert.equal(c.get("a"), "A"); // a is now the newest
  c.set("c", "C");
  assert.deepEqual(dropped, ["B"]);
  assert.equal(c.has("b"), false);
  assert.equal(c.size, 2);
  c.set("a", "A2");
  assert.deepEqual(dropped, ["B", "A"]);
  c.clear();
  assert.deepEqual(dropped.sort(), ["A", "A2", "B", "C"].sort());
  assert.equal(c.size, 0);
});

test("R-plugins-068 the list is asked for again only when the live picture changed (or it aged 10 s), never on every 2 s reading", () => {
  assert.equal(listStale(null, "p1", 0), true, "never loaded");
  const loaded = { key: "p1", at: 1000 };
  assert.equal(listStale(loaded, "p1", 3000), false, "same picture 2 s later: nothing new can be in the list");
  assert.equal(listStale(loaded, "p1", 1000 + LIST_FRESH_MS - 1), false);
  assert.equal(listStale(loaded, "p2", 3000), true, "a new picture");
  assert.equal(listStale(loaded, null, 3000), true, "the picture went away");
  assert.equal(listStale(loaded, "p1", 1000 + LIST_FRESH_MS), true, "the desktop files its own frames too: never older than 10 s");
  assert.equal(listStale({ key: null, at: 1000 }, null, 3000), false, "no picture before and now: unchanged");
});

test("R-plugins-070 cleanHistory keeps change and novel in 0..1 and drops any other, never the entry", () => {
  const a = cleanHistory({ ok: true, recording: null, entries: [e("c", 3, 3, { change: 0.4, novel: 0.1 }), e("b", 2, 2, { change: 7, novel: 0.2 }), e("a", 1, 1, { change: "x", novel: -1 })] });
  assert.deepEqual(a.entries.map((x) => x.change), [0.4, undefined, undefined]);
  assert.deepEqual(a.entries.map((x) => x.novel), [0.1, 0.2, undefined]);
  assert.equal(a.entries.length, 3);
});

test("R-plugins-070 each simulator is its own timeline; an entry with no choice named stays on all", () => {
  const l = [e("d", 4, 4, { shows: "Watch" }), e("c", 3, 3, { shows: "iPhone" }), e("b", 2), e("a", 1, 1, { shows: "iPhone" })];
  assert.deepEqual(entriesFor(l, "iPhone").map((x) => x.id), ["c", "b", "a"]);
  assert.deepEqual(entriesFor(l, "Watch").map((x) => x.id), ["d", "b"]);
  assert.deepEqual(entriesFor(l, null).map((x) => x.id), ["d", "c", "b", "a"]);
});
