// The pad's notes leaving the pad (`shared/src/padmove.ts`), R-queue-030: which words a note is, how
// the asks are cut, and above all what a moved note's tombstone may and may not delete elsewhere.
import test from "node:test";
import assert from "node:assert/strict";
import {
  adoptPad, cleanIntentRow, fromPadWords, mergePad, padHasWords, padHoldsAllOf, padMoveBatches, padOrigin, padOriginAt, padOriginFolder, padWordsHash,
  parsePad, retireMoved, serializePad, unreadablePad, upsertNote, PAD_TOMB_CAP,
} from "../dist/index.js";

const DAY = 86_400_000, NOW = 1_800_000_000_000;
const note = (id, ts, text = `note ${id}`, more = {}) => ({ id, text, ts, ...more });
const doc = (notes = [], tombs = []) => ({ notes, tombs });
const ids = (d) => d.notes.map((n) => n.id).sort();
const filed = (...notes) => notes.map((n) => ({ id: n.id, hash: padWordsHash(n) }));

test("the hash is the words: the chain counts, the repo and the date do not, and a step boundary is not a newline", () => {
  const h = padWordsHash(note("a", 1, "one"));
  assert.equal(padWordsHash({ id: "z", text: "one", ts: 9, cwd: "/r", steps: [] }), h);
  assert.notEqual(padWordsHash({ text: "one " }), h);
  assert.notEqual(padWordsHash({ text: "one", steps: ["two"] }), h);
  assert.notEqual(padWordsHash({ text: "one\ntwo" }), padWordsHash({ text: "one", steps: ["two"] }));
  // The same on both ends of a JSON round trip, for words no encoder likes.
  const odd = { text: "grüße 🙂 \ud800 \u0000", steps: ["\u2028"] };
  assert.equal(padWordsHash(JSON.parse(JSON.stringify(odd))), padWordsHash(odd));
});

test("400 notes become requests of a bounded size, newest first, nothing left out; blank ones are not asked about", () => {
  const notes = Array.from({ length: 400 }, (_, i) => note(`n${i}`, i + 1));
  const b = padMoveBatches([...notes, note("blank", 999, "  \n")]);
  assert.equal(b.flat().length, 400);
  assert.equal(b[0][0].id, "n399");
  assert.ok(b.every((x) => x.length <= 40));
  const fat = padMoveBatches([note("big", 2, "x".repeat(400_000)), note("small", 1)]);
  assert.deepEqual(fat.map((x) => x.map((n) => n.id)), [["big"], ["small"]], "a note bigger than a batch still goes, alone");
  assert.equal(padHasWords({ text: "", steps: [" ", "x"] }), true);
  assert.deepEqual(padMoveBatches([]), []);
  // One note in two versions is two asks: the desktop reads a request as one pad, which holds an id once.
  const twice = padMoveBatches([note("a", 3, "one"), note("b", 2), note("a", 1, "one, reworked")]);
  assert.equal(twice.flat().length, 3);
  assert.ok(twice.every((x) => new Set(x.map((n) => n.id)).size === x.length));
});

test("only a note whose words are the filed ones leaves; an edit during the move stays for the next round", () => {
  const a = note("a", 10), b = note("b", 20);
  const edited = upsertNote(doc([a, b]), note("b", 30, "note b, and more"));
  const next = retireMoved(edited, filed(a, b));
  assert.deepEqual(ids(next), ["b"]);
  assert.equal(next.notes[0].text, "note b, and more");
  assert.deepEqual(next.tombs.map((t) => t.id), ["a"]);
  const same = doc([a]);
  assert.equal(retireMoved(same, [{ id: "a", hash: "other" }, { id: "ghost", hash: "x" }]), same, "nothing named, nothing written");
});

test("an edit another phone made BEFORE the move, and nobody had seen, survives the tombstone", () => {
  const a = note("a", NOW - 5 * DAY);
  const here = retireMoved(doc([a]), filed(a));
  const offline = doc([note("a", NOW - DAY, "note a, reworked on the train")]);
  const merged = mergePad(here, offline);
  assert.deepEqual(merged.notes.map((n) => n.text), ["note a, reworked on the train"]);
  // ...while the copy that was moved is gone everywhere, also from a phone that never moved anything.
  assert.deepEqual(mergePad(doc([a]), here).notes, []);
});

test("a note months older than the rest does not come back from the next stale copy", () => {
  const old = note("old", NOW - 100 * DAY), young = note("young", NOW);
  const stale = doc([old, young]);
  const here = retireMoved(stale, filed(old, young));
  assert.deepEqual(mergePad(stale, here).notes, [], "its tombstone is not already past the TTL");
  assert.equal(serializePad(mergePad(stale, here)), serializePad(mergePad(here, stale)));
});

test("a note stamped by a clock that runs ahead is still covered by its tombstone", () => {
  const ahead = note("a", NOW + 3 * DAY);
  assert.deepEqual(mergePad(doc([ahead]), retireMoved(doc([ahead]), filed(ahead))).notes, []);
});

test("two phones move the same pad at once: both end empty, byte for byte the same", () => {
  const notes = [note("a", 10), note("b", 20), note("c", 30)];
  const one = retireMoved(doc(notes), filed(notes[0], notes[1], notes[2]));
  const two = retireMoved(retireMoved(doc(notes), filed(notes[2])), filed(notes[0], notes[1]));
  const x = serializePad(mergePad(one, two)), y = serializePad(mergePad(two, one));
  assert.equal(x, y);
  assert.deepEqual(parsePad(x).notes, []);
});

test("more deletes than the cap keeps: the notes just moved are the ones whose tombstones stay", () => {
  const tombs = Array.from({ length: PAD_TOMB_CAP }, (_, i) => ({ id: `t${i}`, gone: NOW - DAY + i }));
  const old = note("old", NOW - 9 * DAY);
  const here = retireMoved(doc([old], tombs), filed(old));
  assert.deepEqual(mergePad(doc([old]), here).notes, [], "an open older bundle would hand it back for ever");
});

test("a nearly full list of deletes: an edit made after everything here is known survives the move (R-queue-030)", () => {
  const tombs = Array.from({ length: PAD_TOMB_CAP - 20 }, (_, i) => ({ id: `t${i}`, gone: NOW - DAY + i }));
  const old = Array.from({ length: 40 }, (_, i) => note(`n${i}`, NOW - 9 * DAY + i));
  const here = retireMoved(doc(old, tombs), filed(...old));
  const minuteAgo = note("n3", NOW - 60_000, "n3, reworked a minute before the move");
  assert.deepEqual(mergePad(here, doc([minuteAgo])).notes.map((n) => n.text), [minuteAgo.text]);
  assert.deepEqual(mergePad(here, doc(old)).notes, [], "and what moved stays gone");
});

test("a merge names the words of this phone that it drops, and only those (R-queue-030)", () => {
  const mine = doc([note("same", 5), note("grown", 5, "one"), note("reworked", 5, "one"), note("gone", 5), note("blank", 5, " "), note("newer", 9, "mine")]);
  const theirs = doc([note("same", 5), note("grown", 8, "zero, one, two"), note("reworked", 8, "other words"), note("newer", 5, "old")], [{ id: "gone", gone: 7 }, { id: "blank", gone: 7 }]);
  const a = adoptPad(serializePad(theirs), serializePad(mine), NOW);
  assert.deepEqual(a.dropped.map((n) => n.id).sort(), ["gone", "reworked"]);
  assert.equal(a.value, serializePad(mergePad(mine, theirs)));
  // The case it exists for: an edit 40 days old, swallowed by the tombstone of a move on another phone.
  const was = note("n", NOW - 120 * DAY), edit = note("n", NOW - 40 * DAY, "reworked, offline"), young = note("m", NOW - 10 * DAY);
  const moved = retireMoved(doc([was, young]), filed(was, young));
  assert.deepEqual(adoptPad(serializePad(moved), serializePad(doc([edit, young])), NOW).dropped.map((n) => n.text).sort(), ["note m", "reworked, offline"]);
  assert.deepEqual(adoptPad("[]", null, NOW).dropped, []);
});

test("does this phone's pad already hold everything the desktop's says? (R-queue-030)", () => {
  const here = doc([note("a", 5), note("mine", 9)]);
  assert.equal(padHoldsAllOf(here, doc([note("a", 5)])), true, "ahead of it is fine");
  assert.equal(padHoldsAllOf(here, doc([], [{ id: "a", gone: 7 }])), false, "deleted elsewhere, and still here");
  assert.equal(padHoldsAllOf(here, doc([note("a", 8, "edited elsewhere")])), false);
  assert.equal(padHoldsAllOf(here, doc([note("b", 1)])), false);
  // More deletes than the cap, or older than the TTL: that is this pad's own list, not something it lacks.
  const many = doc([note("a", NOW)], Array.from({ length: PAD_TOMB_CAP + 5 }, (_, i) => ({ id: `t${i}`, gone: i })));
  assert.equal(padHoldsAllOf(many, doc()), true);
});

test("a pad that cannot be read is named, never taken for an empty one (R-queue-030)", () => {
  for (const fine of [null, undefined, "", "[]", "null", serializePad(doc([note("a", 1)], [{ id: "b", gone: 2 }]))]) assert.equal(unreadablePad(fine), null, String(fine));
  assert.equal(unreadablePad('[{"id":"a","text":"cut o'), '[{"id":"a","text":"cut o');
  assert.equal(unreadablePad('{"v":2}'), '{"v":2}');
  const odd = unreadablePad(JSON.stringify([note("a", 1), { text: "no id" }, { id: "x", text: ["not", "a string"] }, null, ""]));
  assert.deepEqual(JSON.parse(odd), [{ text: "no id" }, { id: "x", text: ["not", "a string"] }], "only what the pad would have left out");
});

test("the row's mark carries the note's own date, and says nothing it does not know", () => {
  assert.equal(padOriginAt(padOrigin(NOW)), NOW);
  assert.ok(padOrigin(NOW).length <= 40, "origin is cut at 40");
  assert.equal(padOriginAt(padOrigin(0)), 0);
  assert.equal(padOriginAt("weekburn:123"), null);
  assert.equal(padOriginAt(undefined), null);
  const day = () => "14 Sep 2026";
  assert.equal(fromPadWords(NOW, day), "from the Pad, 14 Sep 2026");
  assert.equal(fromPadWords(0, day), "from the Pad");
  // The folder it was written for, when that is not where the row is: a picture path in the words starts there.
  const from = "/Users/me/dev/gone: 2/" + "deep/".repeat(40);
  const kept = cleanIntentRow({ id: "i", cwd: "/r", payload: { kind: "prompt", steps: ["w"] }, target: { kind: "repo" }, trigger: { kind: "now" }, state: "queued", createdAt: 1, origin: padOrigin(NOW, from) }).origin;
  assert.equal(padOriginFolder(kept), from, "whole, through the store and back");
  assert.equal(padOriginAt(kept), NOW);
  assert.equal(fromPadWords(NOW, day, from), `from the Pad, 14 Sep 2026, written for ${from}`);
  assert.equal(padOriginFolder(padOrigin(NOW)), undefined);
  assert.equal(padOriginFolder("weekburn:1:/x"), undefined);
});
