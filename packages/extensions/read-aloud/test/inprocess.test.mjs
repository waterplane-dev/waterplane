// `render` and `prepare`, the two methods for another extension on this desktop, over the fake program: the lines
// joined with their pauses, where the file may go, a person's clip getting in between, and what a turn becomes.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { catalogue, fakeApi, fileServer, load, PHONE, scratch, until, wait } from "./lib.mjs";

const { createReadAloud } = await load("host/readaloud");
const { readWav, soundMs } = await load("host/wav");
const CORE = { kind: "unknown", deviceId: null, deviceName: null };
const SECRET = "swordfish";

async function desk(t, { options = {}, reply } = {}) {
  const dir = scratch(t), srv = await fileServer(t), cat = catalogue(dir, srv);
  const plugins = join(dir, "plugins"), folder = join(plugins, "other");
  mkdirSync(folder, { recursive: true });
  const api = fakeApi(join(plugins, "read-aloud"), reply);
  const it = createReadAloud(api, { ...cat.options, pushEveryMs: 50, runsAt: async () => undefined, ...options });
  t.after(() => it.stop());
  await it.begin();
  const m = it.methods;
  await m.setup({}, PHONE);
  await until("the set-up ends", async () => (await m.status({}, PHONE)).setup.state !== "running");
  const proofs = cat.runs().length;
  const out = join(folder, "a.m4a");
  return { dir, plugins, folder, out, cat, api, it, m, runs: () => cat.runs().slice(proofs), render: (lines, to = out) => m.render({ lines, out: to }, CORE) };
}
const wavOf = (path) => readWav(readFileSync(path));
/** Is it silent from `ms` for `len`? */
const quiet = (s, ms, len) => s.samples.slice(Math.round((ms * s.rate) / 1000), Math.round(((ms + len) * s.rate) / 1000)).every((v) => v === 0);

test("render: one run a piece, joined with the pauses asked for, starts where each line begins, a WAV without an encoder", async (t) => {
  const d = await desk(t);
  const one = await d.render([{ text: "Hello there." }]);
  const piece = one.ms;
  assert.ok(piece > 550 && piece < 700, `the edges are trimmed: ${piece}`);
  const r = await d.render([{ text: "The first line.", gapMs: 1000 }, { text: "—", gapMs: 200 }, { text: "The second line." }, { text: "# A heading\n\nAnd its text.", voice: "alba" }]);
  assert.equal(r.mime, "audio/wav");
  const s = wavOf(d.out);
  assert.equal(r.bytes, readFileSync(d.out).length);
  assert.equal(r.ms, soundMs(s));
  // After the first line: 400 (its paragraph) + 1000, and 200 of the empty one; after the third 400 + 250; a heading 500; nothing at the end.
  const at = [0, piece + 1600, piece + 1600, 2 * piece + 2250];
  r.starts.forEach((v, i) => assert.ok(Math.abs(v - at[i]) <= 3, `line ${i}: ${v} for ${at[i]}`));
  assert.ok(Math.abs(r.ms - (at[3] + 2 * piece + 500)) <= 5, String(r.ms));
  assert.ok(quiet(s, piece + 5, 1550), "the pause is silence");
  assert.equal(d.runs().length, 5);
  assert.deepEqual(readdirSync(d.folder), ["a.m4a"]);
});

test("render: a first line with nothing to say is a silence before the first word", async (t) => {
  const d = await desk(t), r = await d.render([{ text: "", gapMs: 1500 }, { text: "Hello there." }]);
  assert.deepEqual(r.starts, [1500, 1500]); assert.ok(quiet(wavOf(d.out), 0, 1495)); assert.ok(r.ms > 2000 && r.ms < 2250, String(r.ms));
});

test("render: AAC where there is an encoder, encoded once", async (t) => {
  let calls = 0;
  const d = await desk(t, { options: { findEncoder: async () => ({ bin: "/bin/sh", args: (from, to) => { calls++; return ["-c", 'printf "0000ftypM4A " > "$1"', "sh", to]; } }) } });
  const r = await d.render([{ text: "One." }, { text: "Two." }]);
  assert.deepEqual({ mime: r.mime, bytes: r.bytes, calls }, { mime: "audio/mp4", bytes: 12, calls: 1 });
  assert.deepEqual(readdirSync(d.folder), ["a.m4a"]);
});

test("render and prepare are refused to anybody with a device or a route, before a program runs", async (t) => {
  const d = await desk(t);
  for (const caller of [PHONE, { kind: "loopback", deviceId: null, deviceName: null }, { ...CORE, deviceName: "x" }, { ...CORE, deviceId: "d" }]) {
    await assert.rejects(d.m.render({ lines: [{ text: "Hi." }], out: d.out }, caller), /Only another extension on this desktop/);
    await assert.rejects(d.m.prepare({ turn: { id: "t", blocks: [] }, mode: "full", sessionId: "s", told: [] }, caller), /Only another extension/);
  }
  assert.equal(d.runs().length, 0);
});

test("render: the file may only go into another folder under the plugins folder, and never through a link", async (t) => {
  const d = await desk(t);
  const away = join(d.dir, "away");
  mkdirSync(away);
  symlinkSync(away, join(d.folder, "door"));
  writeFileSync(join(away, "there.m4a"), "old");
  symlinkSync(join(away, "there.m4a"), join(d.folder, "link.m4a"));
  symlinkSync(join(d.plugins, "read-aloud"), join(d.folder, "own"));
  const refused = [join(away, "a.m4a"), join(d.folder, "door", "a.m4a"), join(d.folder, "link.m4a"), join(d.plugins, "read-aloud", "a.m4a"),
    join(d.folder, "own", "a.m4a"), join(d.plugins, "read-aloud", "tmp", "a.m4a"), `${d.folder}/../../away/a.m4a`, "a.m4a", d.folder, join(d.folder, "no", "a.m4a")];
  for (const out of refused) await assert.rejects(d.render([{ text: "Hi." }], out), /plugins folder|link or a folder|does not exist/, out);
  assert.equal(d.runs().length, 0);
  assert.equal(readFileSync(join(away, "there.m4a"), "utf8"), "old");
  assert.deepEqual(readdirSync(away), ["there.m4a"]);
});

test("render: too much, an unknown voice and one that is not on the disk are sentences", async (t) => {
  const d = await desk(t);
  await assert.rejects(d.render([]), /no lines/);
  await assert.rejects(d.render(Array.from({ length: 401 }, () => ({ text: "a." }))), /at most 400 lines/);
  await assert.rejects(d.render([{ text: "a".repeat(60_001) }]), /at most 60,000 characters/);
  await assert.rejects(d.render([{ text: "Hi.", voice: "nobody" }]), /voice "nobody"/);
  await assert.rejects(d.render([{ text: "Hi.", voice: "anna" }]), /Anna's voice is not on this desktop/);
  await assert.rejects(d.render([{ text: "..." }]), /nothing to say/);
  assert.equal(d.runs().length, 0);
});

test("a person's clip waits for one piece of a render at most, and a short render does not wait for a long one", async (t) => {
  const d = await desk(t);
  const held = { text: "GATE piece of the file." };
  const first = d.render([held, held, held]);
  await until("the first piece runs", () => d.runs().length === 1);
  const second = d.render([{ text: "Then the other file." }], join(d.folder, "b.m4a"));
  const clip = d.m.say({ text: "Me first.", reading: "r1" }, PHONE);
  await wait(500); // it looks for its files before it stands in the queue
  assert.equal(d.runs().length, 1, "one piece at a time");
  await assert.rejects(d.m.remove({}, PHONE), /speaking right now/);
  d.cat.open();
  await clip;
  assert.deepEqual(d.runs().map((r) => r.chars).slice(1, 2), ["Me first.".length]);
  await Promise.all([first, second]);
  assert.ok(d.runs().findIndex((r) => r.chars === "Then the other file.".length) < 4, "the short file did not wait for the long one");
  assert.equal(d.runs().length, 5);
});

/** A piece that is spoken until somebody stops it. */
const HELD = { text: "HANG on." };

test("switching off in the middle of a render ends it with a sentence and leaves no file", async (t) => {
  const d = await desk(t);
  const running = d.render([{ text: "A quick one." }, HELD, { text: "Never said." }]);
  const ends = assert.rejects(running, /switched off/);
  await until("the second piece runs", () => d.runs().length === 2);
  const both = Promise.all([ends, assert.rejects(d.render([{ text: "Still waiting." }], join(d.folder, "b.m4a")), /switched off/)]);
  await wait(500); // the second render looks for its files before it stands in the queue
  assert.equal(d.runs().length, 2);
  d.it.stop();
  await both;
  assert.deepEqual(readdirSync(d.folder), []);
  assert.equal(existsSync(d.out), false);
});

const text = (t) => ({ type: "text", text: t });
const LONG = `${`The lamp is on the table, ${SECRET}. `.repeat(20)}\n\nShould I push it?`;
const prepare = (d, blocks, more = {}) => d.m.prepare({ turn: { id: "t1", blocks }, mode: "short", sessionId: "s1", told: [], ...more }, CORE);

test("prepare: a short answer as written, full never calls a model, a long one is told of first and then summarised", async (t) => {
  const d = await desk(t, { reply: { ok: true, text: "The lamp is fine.", ms: 5 } });
  assert.deepEqual(await prepare(d, [text("Narration before a tool."), { type: "other" }, text("## Done\n\nAll is well. Should I push it?")]),
    { lines: ["Done.", "All is well. Should I push it?"], question: "Should I push it?", by: null });
  const full = await prepare(d, [text(LONG)], { mode: "full" });
  assert.equal(full.by, null);
  assert.ok(full.lines.join(" ").includes(SECRET) && full.question === "Should I push it?");
  assert.equal(d.api.asked.length, 0);
  const { tell } = await prepare(d, [text(LONG)]);
  assert.deepEqual(tell, { by: "claude", model: "haiku" });
  assert.equal(d.api.asked.length, 0);
  assert.deepEqual(await prepare(d, [text(LONG)], { told: ["claude haiku"] }), { lines: ["The lamp is fine."], question: "Should I push it?", by: tell });
  assert.equal(d.api.asked.length, 1);
  assert.deepEqual(await prepare(d, [{ type: "other" }]), { lines: [], question: null, by: null });
  await assert.rejects(prepare(d, [], { mode: "long" }), /short or in full/);
});

test("render: a signal aborted before, during or after: no run, the run ended and no file, the file kept", async (t) => {
  const d = await desk(t);
  const render = (lines, signal) => d.m.render({ lines, out: d.out, signal }, CORE);
  const before = new AbortController();
  before.abort();
  await assert.rejects(render([{ text: "Hi." }], before.signal), /stopped before it was finished\./);
  assert.equal(d.runs().length, 0);
  const during = new AbortController();
  const held = assert.rejects(render([{ text: "One." }, HELD, { text: "Never said." }], during.signal), /stopped before it was finished\./);
  await until("the second piece runs", () => d.runs().length >= 2);
  during.abort();
  await held;
  assert.deepEqual(readdirSync(d.folder), []);
  // The voice is free again, and the stopped render's last line was never asked for.
  const after = new AbortController();
  await render([{ text: "Hi." }], after.signal);
  after.abort();
  assert.equal(d.runs().length, 3);
  assert.deepEqual(readdirSync(d.folder), ["a.m4a"]);
});

test("render: two take turns and both files are whole, a fifth is refused", async (t) => {
  const d = await desk(t);
  const lines = (word) => [1, 2, 3].map(() => ({ text: `${word}.` }));
  const to = (name) => join(d.folder, name);
  const a = d.render(lines("A"), to("a.m4a")), b = d.render(lines("Bbbbbbbbbb"), to("b.m4a"));
  const [x, y] = await Promise.all([a, b]);
  const long = d.runs().map((r) => r.chars > 5);
  assert.ok(long.length === 6 && long.every((v, i) => !i || v !== long[i - 1]), `they take turns: ${long}`);
  assert.equal(x.starts.length, 3);
  assert.equal(soundMs(wavOf(to("a.m4a"))), x.ms);
  assert.equal(soundMs(wavOf(to("b.m4a"))), y.ms);

  const stop = new AbortController();
  const four = [1, 2, 3, 4].map((n) => assert.rejects(d.m.render({ lines: [HELD], out: to(`${n}.m4a`), signal: stop.signal }, CORE), /stopped before/));
  await assert.rejects(d.render([{ text: "Hi." }], to("5.m4a")), /already making 4 sound files/);
  stop.abort();
  await Promise.all(four);
  await d.render([{ text: "Hi." }], to("5.m4a"));
  assert.deepEqual(readdirSync(d.folder).sort(), ["5.m4a", "a.m4a", "b.m4a"]);
});
