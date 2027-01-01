import test from "node:test";
import assert from "node:assert/strict";
import { installMediaKeys, showNowPlaying } from "./nowPlaying.ts";

const calls = [];
const shell = { ShellMedia: { show: async (o) => { calls.push(o); }, clear: async () => { calls.push("clear"); } } };
const take = () => calls.splice(0);

test("R-voice-033: in the app the phone is told once what plays, again when it changed or jumped, and its keys reach the player", () => {
  globalThis.Capacitor = { Plugins: shell };
  installMediaKeys();
  const pressed = [], keys = { play: () => pressed.push("play"), pause: () => pressed.push("pause"), next: () => pressed.push("next") };
  const now = (o = {}) => ({ title: "One", artist: "harbour", playing: true, ms: 0, durationMs: 60_000, rate: 1, keys, ...o });
  showNowPlaying("podcast", now());
  showNowPlaying("podcast", now({ ms: 300 }));
  assert.deepEqual(take(), [{ title: "One", artist: "harbour", album: "", playing: true, durationMs: 60_000, rate: 1, previous: false, next: true, back: false, ms: 0 }]);
  showNowPlaying("podcast", now({ ms: 30_000 }));
  assert.equal(take()[0].ms, 30_000, "a jump");
  window_("play"); window_("next"); window_("previous"); window_("constructor");
  assert.deepEqual(pressed, ["play", "next"], "a key that is not offered, or is none, does nothing");
  showNowPlaying("podcast", now({ playing: false, ms: 30_000 }));
  assert.equal(take()[0].playing, false);
});
const window_ = (key) => globalThis.shellMediaKey(key);

test("R-voice-033: the keys stay with what played last: another player that is paused or closed does not take them", () => {
  const pressed = [], of = (name, playing) => ({ title: name, playing, keys: { play: () => pressed.push(name) } });
  showNowPlaying("read-aloud", of("answer", true));
  showNowPlaying("podcast", of("chapter", false));
  showNowPlaying("podcast", null);
  window_("play");
  assert.deepEqual(pressed, ["answer"]);
  assert.equal(take().length, 1);
  showNowPlaying("read-aloud", null); showNowPlaying("read-aloud", null);
  assert.deepEqual(take(), ["clear"]);
  window_("play");
  assert.deepEqual(pressed, ["answer"]);
});

test("without the shell, and in one too old for it, the browser's own media session has them", () => {
  delete globalThis.Capacitor;
  const handlers = {}, media = { setActionHandler: (a, f) => { if (a === "seekbackward") throw new TypeError("no such key"); handlers[a] = f; }, setPositionState: (p) => { media.position = p; } };
  Object.defineProperty(globalThis, "navigator", { value: { mediaSession: media }, configurable: true });
  globalThis.MediaMetadata = class { constructor(o) { Object.assign(this, o); } };
  let paused = 0;
  showNowPlaying("podcast", { title: "One", playing: true, ms: 5000, durationMs: 60_000, keys: { pause: () => { paused++; }, back: () => {} } });
  assert.deepEqual([media.metadata.title, media.playbackState, media.position.duration, media.position.position], ["One", "playing", 60, 5]);
  handlers.pause();
  assert.deepEqual([paused, handlers.nexttrack], [1, null]);
  showNowPlaying("podcast", null);
  assert.deepEqual([media.metadata, media.playbackState, handlers.pause], [null, "none", null]);
});
