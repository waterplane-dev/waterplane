import test from "node:test";
import assert from "node:assert/strict";
import {
  AUTO_WARNING, TILE_AUTO_MS, ageWords, errorWords, failRead, landAnswer, needsFirstRead, parseAuto, shouldPoll, shownAt, startRead, toneClass, withAuto,
} from "./tileLogic.ts";

const ago = (t, now) => `${Math.round((now - t) / 1000)}s ago`;
const good = { ok: true, at: 1000, lines: [{ text: "Running", tone: "ok" }], frame: { mime: "image/png", data: "QUJD", bytes: 3, capturedAt: 900 } };

test("R-plugins-048 polls only with the switch on, the page visible and a tile mounted", () => {
  assert.equal(TILE_AUTO_MS, 2000);
  assert.equal(shouldPoll({ auto: true, visible: true, mounted: 1 }), true);
  assert.equal(shouldPoll({ auto: false, visible: true, mounted: 1 }), false);
  assert.equal(shouldPoll({ auto: true, visible: false, mounted: 1 }), false);
  assert.equal(shouldPoll({ auto: true, visible: true, mounted: 0 }), false);
});

test("R-plugins-048 auto is off by default and an off switch leaves no key", () => {
  assert.deepEqual(parseAuto(undefined), {});
  assert.deepEqual(parseAuto([true]), {});
  assert.deepEqual(parseAuto({ a: true, b: "yes", c: false }), { a: true });
  const on = withAuto({}, "x", true);
  assert.deepEqual(on, { x: true });
  assert.deepEqual(withAuto(on, "x", false), {});
  assert.match(AUTO_WARNING, /mobile data/);
  assert.match(AUTO_WARNING, /battery/);
  assert.match(AUTO_WARNING, /CPU/);
});

test("first showing reads once per run and never over a read in flight", () => {
  assert.equal(needsFirstRead(false, undefined), true);
  assert.equal(needsFirstRead(true, undefined), false);
  assert.equal(needsFirstRead(false, startRead(undefined)), false);
});

test("R-plugins-050 an answer keeps only the latest picture, as an in-memory data URL", () => {
  const a = landAnswer(startRead(undefined), good);
  assert.equal(a.inflight, false);
  assert.equal(a.src, "data:image/png;base64,QUJD");
  assert.equal(shownAt(a), 900);
  const b = landAnswer(a, { ok: true, at: 2000, lines: [], frame: null, note: "No emulator is running" });
  assert.equal(b.src, null);
  assert.equal(b.note, "No emulator is running");
  assert.equal(shownAt(b), 2000);
});

test("a failed refresh keeps the picture and lines, says the error and the age of what stays", () => {
  const a = landAnswer(undefined, good);
  const f = failRead(startRead(a), "no emulator.");
  assert.equal(f.src, a.src);
  assert.deepEqual(f.lines, a.lines);
  assert.equal(f.inflight, false);
  assert.equal(errorWords(f, 15_000, ago), "Could not refresh: no emulator. Showing the picture from 14s ago.");
  assert.equal(errorWords(a, 15_000, ago), null);
  assert.match(errorWords(failRead(undefined, "x"), 1, ago), /^Could not read it: x/);
  assert.equal(ageWords(a, 12_900, ago), "12s ago");
  assert.equal(ageWords(failRead(undefined, "x"), 1, ago), "not read yet");
});

test("tone classes use the existing tones", () => {
  assert.equal(toneClass(undefined), "tile-line");
  assert.equal(toneClass("warn"), "tile-line tile-warn");
});
