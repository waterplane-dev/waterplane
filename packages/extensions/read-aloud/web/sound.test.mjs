/** A clip as something a browser plays: the mu-law decoder against G.711's own numbers, and the WAV around it. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { clipBlob, createSoundOut, ulawSamples, wavBytes } from "./sound.ts";

test("mu-law bytes decode to the values of G.711", () => {
  // The ends, both zeros, the smallest step, and one value of each of a few segments (the table every codec carries).
  const known = [[0x00, -32124], [0x80, 32124], [0xff, 0], [0x7f, 0], [0xfe, 8], [0x7e, -8], [0x01, -31100], [0x0f, -16764],
    [0x10, -15996], [0x8f, 16764], [0xf0, 120], [0xef, 132], [0x70, -120], [0xce, 988], [0xdf, 396]];
  const got = [...ulawSamples(Uint8Array.from(known.map(([b]) => b)))];
  assert.deepEqual(got, known.map(([, v]) => v));
});

test("every mu-law byte pair is one value and its negative, louder as the byte falls", () => {
  const all = ulawSamples(Uint8Array.from({ length: 256 }, (_, i) => i));
  for (let i = 0; i < 128; i++) assert.equal(all[i], all[i + 128] === 0 ? 0 : -all[i + 128]);
  for (let i = 129; i < 256; i++) assert.ok(all[i] < all[i - 1], `byte ${i}`);
});

test("a WAV names its own length, rate and format", () => {
  const w = wavBytes(Int16Array.from([1, -2, 300]), 12_000), v = new DataView(w.buffer);
  const word = (at) => String.fromCharCode(...w.subarray(at, at + 4));
  assert.deepEqual([word(0), word(8), word(12), word(36)], ["RIFF", "WAVE", "fmt ", "data"]);
  assert.equal(w.length, 50);
  assert.equal(v.getUint32(4, true), 42);
  assert.deepEqual([v.getUint16(20, true), v.getUint16(22, true), v.getUint32(24, true), v.getUint32(28, true), v.getUint16(34, true)], [1, 1, 12_000, 24_000, 16]);
  assert.equal(v.getUint32(40, true), 6);
  assert.deepEqual([44, 46, 48].map((at) => v.getInt16(at, true)), [1, -2, 300]);
});

test("a clip: AAC goes through untouched, mu-law becomes a WAV at its own rate", async () => {
  const b64 = Buffer.from([0x00, 0xff, 0x80]).toString("base64");
  const m4a = clipBlob({ codec: "m4a", rate: 24_000, ms: 1, b64 });
  assert.equal(m4a.type, "audio/mp4");
  assert.deepEqual([...new Uint8Array(await m4a.arrayBuffer())], [0x00, 0xff, 0x80]);
  const wav = clipBlob({ codec: "ulaw", rate: 12_000, ms: 1, b64 });
  assert.equal(wav.type, "audio/wav");
  const v = new DataView(await wav.arrayBuffer());
  assert.equal(v.getUint32(24, true), 12_000);
  assert.deepEqual([44, 46, 48].map((at) => v.getInt16(at, true)), [-32124, 0, 32124]);
});

/** An `<audio>` element as far as the module uses one: `play()` stays open until the test answers it. */
function fakeAudio() {
  return { paused: true, src: "", currentTime: 0, plays: 0, refuse: null,
    play() { this.plays++; this.paused = false; return this.refuse ? Promise.reject(Object.assign(new Error("no"), { name: this.refuse })) : Promise.resolve(); },
    pause() { this.paused = true; } };
}
const CLIP = { codec: "ulaw", rate: 8000, ms: 1, b64: Buffer.from([0xff]).toString("base64") };
const tick = () => new Promise((r) => setTimeout(r, 0));

test("only the sound that is on can end, fail or be resumed", async () => {
  const a = fakeAudio(), out = createSoundOut(() => a), heard = [];
  const on = (n) => ({ ended: () => heard.push(`end ${n}`), failed: (why) => heard.push(`${why} ${n}`), paused: () => heard.push(`paused ${n}`) });
  const one = out.start("blob:1", 1.5, on(1)), endOne = a.onended;
  assert.deepEqual([a.playbackRate, a.defaultPlaybackRate, a.preservesPitch], [1.5, 1.5, true]);
  const two = out.start("blob:2", 1, on(2));
  endOne();
  assert.deepEqual(heard, []);
  out.pause(one);
  assert.equal(a.paused, false, "a pause for the sound before is not one for this");
  a.currentTime = 1.2;
  assert.deepEqual([out.atMs(one), out.atMs(two)], [0, 1200]);
  out.pause(two);
  assert.equal(out.resume(one, () => {}), false);
  assert.equal(out.resume(two, () => {}), true);
  a.onended();
  assert.deepEqual(heard, ["end 2"]);
});

test("a browser that wants a tap first is told apart from a clip that does not play, and our own abort is neither", async () => {
  const a = fakeAudio(), out = createSoundOut(() => a), heard = [];
  for (const name of ["NotAllowedError", "NotSupportedError", "AbortError"]) {
    a.refuse = name;
    out.start("blob:x", 1, { ended() {}, failed: (why) => heard.push(why) });
    await tick();
  }
  assert.deepEqual(heard, ["blocked", "broken"]);
});

test("one clip on its own pauses the reading first, and lets go when something else plays or it is ended early", async () => {
  const a = fakeAudio(), out = createSoundOut(() => a);
  let paused = 0;
  out.onTakeover(() => paused++);
  const first = out.once(CLIP);
  assert.equal(paused, 1);
  out.start("blob:reading", 1, { ended() {}, failed() {} });
  assert.equal(await first, null);
  const second = out.once(CLIP);
  out.stopOnce();
  assert.equal(await second, null);
  assert.equal(a.paused, true);
  a.paused = false; a.onplay(); // a headset's play key, as a browser answers it
  assert.equal(a.paused, true, "a sample that was stopped is not heard again");
  const third = out.once(CLIP);
  a.onended();
  assert.equal(await third, null);
});

test("one clip on its own that does not sound says why", async () => {
  const a = fakeAudio(), out = createSoundOut(() => a);
  a.refuse = "NotAllowedError";
  assert.equal(await out.once(CLIP), "blocked");
  a.refuse = null;
  const cut = out.once(CLIP);
  a.onerror();
  assert.equal(await cut, "broken");
});

test("unlocking leaves something that sounds alone", () => {
  const a = fakeAudio(), out = createSoundOut(() => a);
  out.unlock();
  const silent = a.src;
  assert.equal(a.plays, 1);
  out.unlock();
  assert.deepEqual([a.plays, a.src], [1, silent]);
});

test("a pause nobody here asked for is told; our own, and the one that comes with the end, are not", async () => {
  const a = fakeAudio(), out = createSoundOut(() => a);
  let told = 0;
  const on = { ended() {}, failed() {}, paused: () => told++ };
  const one = out.start("blob:1", 1, on), pausedOne = a.onpause;
  a.pause(); a.onpause(); // a call came in
  assert.equal(told, 1);
  out.resume(one, () => {});
  a.onpause(); // told late, when it plays again
  out.pause(one); a.onpause(); // our own
  out.resume(one, () => {});
  a.pause(); a.ended = true; a.onpause(); // it ran to its end
  a.ended = false;
  out.start("blob:2", 1, on);
  a.pause(); pausedOne(); // about the sound before
  assert.equal(told, 1);
  const sample = out.once(CLIP);
  a.pause(); a.onpause();
  assert.equal(await sample, null, "a sample that was cut off is over");
});

test("a play nobody here asked for is stopped again and told: after our pause, another's, and the end of the sound", async () => {
  const a = fakeAudio(), out = createSoundOut(() => a);
  let told = 0;
  const on = { ended() {}, failed() {}, paused() {}, resumed: () => told++ };
  const one = out.start("blob:1", 1, on);
  const key = () => { a.paused = false; a.onplay(); }; // a headset's play key, as a browser answers it
  a.onplay(); // our own, told late
  assert.deepEqual([told, a.paused], [0, false]);
  for (const [n, quieten] of [() => out.pause(one), () => { a.pause(); a.onpause(); }, () => { a.paused = true; a.onended(); }].entries()) {
    quieten();
    key();
    assert.deepEqual([told, a.paused], [n + 1, true]);
    out.resume(one, () => {});
    a.onplay();
    assert.deepEqual([told, a.paused], [n + 1, false], "our own again");
  }
  const sample = out.once(CLIP);
  a.paused = true; a.onended();
  await sample;
  key();
  assert.equal(a.paused, true, "a sample that is over stays quiet");
});
