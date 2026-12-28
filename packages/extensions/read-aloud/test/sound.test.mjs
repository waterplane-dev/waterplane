// Read aloud, the sound itself: a WAV read as it is and not as its header claims, silence cut at the ends only,
// and a clip that always fits one reply, with an encoder and without.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { load, pcm16, scratch, silence, tone, wav } from "./lib.mjs";

const { readWav, trimEdges, writeWav, soundMs, isSilent, NotSound, EDGE_MS } = await load("host/wav");
const { createEncoder, findEncoder, toUlaw, ulawByte, CLIP_B64_MAX } = await load("host/encode");
const { Programs } = await load("host/proc");
const { SAY_MAX_CHARS } = await load("shared/wire");

const chunk = (id, bytes) => { const h = Buffer.alloc(8); h.write(id, 0); h.writeUInt32LE(bytes.length, 4); return Buffer.concat([h, bytes, Buffer.alloc(bytes.length & 1)]); };
const same = (s, values) => assert.deepEqual([...s.samples], values);

test("a plain WAV comes back as its samples and rate", () => {
  const s = readWav(wav({ data: pcm16([1, -2, 32767, -32768]) }));
  same(s, [1, -2, 32767, -32768]);
  assert.equal(s.rate, 24000);
  assert.equal(soundMs({ samples: new Int16Array(36000), rate: 24000 }), 1500);
});

test("a header written before the length was known: size 0, 0xFFFFFFFF or too big reads to the end", () => {
  for (const size of [0, 0xffffffff, 5_000_000]) same(readWav(wav({ data: pcm16([5, 6, 7]), size, riff: size === 0 ? 0 : 0xffffffff })), [5, 6, 7]);
  same(readWav(wav({ data: Buffer.alloc(0) })), []);
  assert.equal(readWav(wav({ data: Buffer.alloc(0), after: chunk("LIST", Buffer.from("made by")) })).samples.length, 0, "an honest header that says empty is believed");
});

test("other chunks before the data are skipped, odd ones with their padding; what follows the data is not sound", () => {
  const before = Buffer.concat([chunk("LIST", Buffer.from("INFOxyz")), chunk("fact", Buffer.alloc(4))]);
  same(readWav(wav({ data: pcm16([9, 8]), before, after: chunk("LIST", Buffer.from("tail")) })), [9, 8]);
});

test("24-bit, float and stereo are folded to 16-bit mono; other kinds and other bytes are refused in words", () => {
  const b24 = Buffer.alloc(6); b24.writeIntLE(1000 * 256, 0, 3); b24.writeIntLE(-1000 * 256, 3, 3);
  same(readWav(wav({ data: b24, bits: 24 })), [1000, -1000]);
  const f = Buffer.alloc(16); [0.5, -0.5, 2, NaN].forEach((v, i) => f.writeFloatLE(v, i * 4));
  same(readWav(wav({ data: f, kind: 3, bits: 32 })), [16384, -16383, 32767, 0]);
  same(readWav(wav({ data: pcm16([100, 200, -100, -300]), channels: 2 })), [150, -200]);
  assert.throws(() => readWav(wav({ data: Buffer.alloc(8), bits: 8 })), (e) => e instanceof NotSound && /16-bit, 24-bit and float/.test(e.message));
  for (const b of [Buffer.alloc(0), Buffer.from("hello, this is a page"), Buffer.from("RIFF\0\0\0\0WAVEfmt "), wav({ data: pcm16([1]) }).subarray(0, 30)]) assert.throws(() => readWav(b), NotSound);
});

test("silence is cut at both ends to about 60 ms, and nowhere else", () => {
  const rate = 24000, middle = [...tone(200), ...silence(900), ...tone(200)];
  const s = trimEdges({ samples: Int16Array.from([...silence(700), ...middle, ...silence(1200)]), rate });
  assert.ok(Math.abs(soundMs(s) - (1300 + 2 * EDGE_MS)) <= 20, `${soundMs(s)} ms`);
  const short = { samples: Int16Array.from([...silence(40), ...tone(100), ...silence(30)]), rate };
  assert.equal(trimEdges(short).samples.length, short.samples.length, "a short silence stays");
  const nothing = { samples: Int16Array.from(silence(500)), rate };
  assert.equal(trimEdges(nothing).samples.length, nothing.samples.length); assert.equal(isSilent(nothing), true); assert.equal(isSilent(s), false);
  assert.equal(trimEdges({ samples: new Int16Array(0), rate }).samples.length, 0);
});

test("writeWav is what readWav reads", () => same(readWav(writeWav({ samples: Int16Array.from([3, -4, 5]), rate: 24000 })), [3, -4, 5]));

test("mu-law: the values of G.711", () => {
  assert.deepEqual([0, -1, 32767, -32768, 1000, -1000].map(ulawByte), [0xff, 0x7f, 0x80, 0x00, 0xce, 0x4e]);
});

test("without an encoder, SAY_MAX_CHARS read slowly still fits one reply; a minute is refused in words", async (t) => {
  const programs = new Programs(), encoder = createEncoder({ programs, tmp: scratch(t), find: async () => null, log: () => {} });
  const of = (seconds) => ({ samples: Int16Array.from(tone(seconds * 1000)), rate: 24000 });
  const short = await encoder.encode(of(5));
  assert.deepEqual([short.codec, short.rate, short.ms, Buffer.from(short.b64, "base64").length], ["ulaw", 24000, 5000, 120_000]);
  // 9 characters a second is slower than any of the voices; prose is read at about 15.
  const slow = await encoder.encode(of(SAY_MAX_CHARS / 9));
  assert.equal(slow.rate, 12000); assert.equal(slow.ms, Math.round((SAY_MAX_CHARS / 9) * 1000));
  assert.ok(JSON.stringify(slow).length < 512 * 1024, `${slow.b64.length}`);
  assert.ok(slow.b64.length <= CLIP_B64_MAX);
  await assert.rejects(encoder.encode(of(60)), /60 seconds of sound, too long/);
});

test("half the rate keeps the voice and loses what it could not hold", () => {
  const loudness = (s) => Math.sqrt(s.reduce((a, v) => a + v * v, 0) / s.length);
  const at = (hz) => Int16Array.from({ length: 24000 }, (_, i) => Math.round(9000 * Math.sin((2 * Math.PI * hz * i) / 24000)));
  const back = (b) => [...b].map((u) => { const x = ~u & 0xff, m = (((x & 15) << 3) + 0x84 << ((x >> 4) & 7)) - 0x84; return x & 0x80 ? -m : m; });
  const low = back(toUlaw({ samples: at(1000), rate: 24000 }, 20_000).bytes), high = back(toUlaw({ samples: at(9000), rate: 24000 }, 20_000).bytes);
  assert.ok(Math.abs(loudness(low) - loudness(at(1000))) < 300, `${loudness(low)}`);
  assert.ok(loudness(high) < 60, `9 kHz would come back as a tone at 3 kHz: ${loudness(high)}`);
});

/** A little encoder of our own: `script` runs under sh with $1 the WAV and $2 the target. */
const shEncoder = (dir, script) => async () => { const f = join(dir, "enc.sh"); writeFileSync(f, script); return { bin: "/bin/sh", args: (a, b) => [f, a, b] }; };

test("an encoder's m4a is taken when it is one; its temp files are gone either way", async (t) => {
  const dir = scratch(t), tmp = join(dir, "tmp"), logs = [], s = { samples: Int16Array.from(tone(400)), rate: 24000 };
  const run = async (script) => createEncoder({ programs: new Programs(), tmp, find: shEncoder(dir, script), log: (m) => logs.push(m) }).encode(s);
  const good = await run(`[ -s "$1" ] || exit 9; printf '\\0\\0\\0\\040ftypM4A rest' > "$2"`);
  assert.equal(good.codec, "m4a"); assert.equal(good.ms, 400);
  assert.equal(logs.length, 0);
  for (const bad of ["exit 1", `printf 'not a sound' > "$2"`, "true"]) assert.equal((await run(bad)).codec, "ulaw", bad);
  assert.equal(logs.length, 3);
  assert.deepEqual(readdirSync(tmp), []);
});

test("an encoder that keeps failing is left alone after three clips", async (t) => {
  const dir = scratch(t), count = join(dir, "count");
  const e = createEncoder({ programs: new Programs(), tmp: join(dir, "tmp"), find: shEncoder(dir, `printf x >> "${count}"; exit 1`), log: () => {} });
  for (let i = 0; i < 5; i++) assert.equal((await e.encode({ samples: Int16Array.from(tone(50)), rate: 24000 })).codec, "ulaw");
  const { readFileSync } = await import("node:fs");
  assert.equal(readFileSync(count, "utf8"), "xxx");
});

test("R-voice-008: a rate too low for AAC, and a disk problem, are no strikes against the encoder; a success clears them", async (t) => {
  const dir = scratch(t), count = join(dir, "count"), works = join(dir, "works"), tmp = join(dir, "tmp");
  const e = createEncoder({ programs: new Programs(), tmp, find: shEncoder(dir, `printf x >> "${count}"; [ -e "${works}" ] || exit 1; printf '\\0\\0\\0\\040ftypM4A rest' > "$2"`), log: () => {} });
  const { readFileSync, rmSync } = await import("node:fs");
  const codec = async (rate = 24000) => (await e.encode({ samples: Int16Array.from(tone(50)), rate })).codec;
  const tries = () => readFileSync(count, "utf8").length;
  writeFileSync(works, "");
  for (const rate of [8000, 11025, 8000, 11025]) assert.equal(await codec(rate), "ulaw");
  assert.equal(await codec(16000), "m4a"); assert.equal(tries(), 1, "the low rates never reached it");
  rmSync(tmp, { recursive: true }); writeFileSync(tmp, "a file where the folder should be");
  for (let i = 0; i < 4; i++) assert.equal(await codec(), "ulaw");
  rmSync(tmp); assert.equal(await codec(), "m4a", "the disk is well again");
  for (let round = 0; round < 2; round++) {
    rmSync(works); await codec(); await codec();
    writeFileSync(works, ""); assert.equal(await codec(), "m4a", "two failures, then a success: the count starts over");
  }
});

test("ffmpeg is looked for on the PATH, in absolute folders only, and never run to find out", async (t) => {
  const dir = scratch(t), bin = join(dir, "ffmpeg");
  assert.equal(await findEncoder("linux", dir), null);
  writeFileSync(bin, "not even a program", { mode: 0o644 });
  assert.equal(await findEncoder("linux", dir), null, "not executable");
  const { chmodSync } = await import("node:fs"); chmodSync(bin, 0o755);
  assert.equal((await findEncoder("linux", `relative:${dir}`))?.bin, bin);
});

test("this Mac's own encoder makes an m4a near 48 kbit/s", { skip: !existsSync("/usr/bin/afconvert") && "no afconvert here" }, async (t) => {
  const e = createEncoder({ programs: new Programs(), tmp: scratch(t), log: () => {} });
  const c = await e.encode({ samples: Int16Array.from(tone(20_000)), rate: 24000 });
  assert.equal(c.codec, "m4a");
  assert.ok(c.b64.length < 260 * 1024, `20 s is ${c.b64.length} characters`);
});
