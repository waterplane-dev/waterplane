/** The tile history on disk (plugin API 2.18): the store, the background recorder, `history()` frames, the registry's wiring. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { createServer } = await import("node:http");
const { handleApi } = await import("../dist/api.js");
const { TileHistory } = await import("../dist/plugins/tilehistory.js");
const { TileRecorder, tileRecordEvery } = await import("../dist/plugins/tilerecorder.js");
const { cleanTileHistoryFrames, tileShows } = await import("../dist/plugins/plugintile.js");
const { PluginRegistry } = await import("../dist/plugins/pluginregistry.js");
const {
  PLUGIN_API_VERSION, PLUGIN_TILE_HISTORY_BATCH_MAX, PLUGIN_TILE_HISTORY_LABEL_MAX, PLUGIN_TILE_HISTORY_MAX_AGE_MS,
  PLUGIN_TILE_HISTORY_MAX_BYTES, PLUGIN_TILE_HISTORY_MAX_ENTRIES, PLUGIN_TILE_RECORD_DEFAULT_MS, PLUGIN_TILE_RECORD_IDLE_MS, PLUGIN_TILE_RECORD_MIN_MS,
} = await import("@waterplane/shared");

const T0 = 1_765_000_000_000;
const png = (n, size = 16) => { const b = new Uint8Array(size); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); b[8] = n & 255; b[9] = (n >> 8) & 255; return b; };
const tmp = (p) => { const d = mkdtempSync(join(tmpdir(), p)); after(() => rmSync(d, { recursive: true, force: true })); return d; };
function store(limits = {}) {
  const root = tmp("waterplane-tilehist-");
  let now = T0;
  const h = new TileHistory(root, () => now, limits);
  return { h, root, dir: join(root, "sim"), at: (t) => { now = t; } };
}
const frames = (dir) => readdirSync(dir).filter((n) => /\.(png|jpg)$/.test(n));

test("R-plugins-064: a repeated picture only moves lastSeenAt; one that comes back after another is a new entry sharing the file", () => {
  const { h, dir, at } = store();
  assert.equal(h.record("sim", { mime: "image/png", bytes: png(1), capturedAt: T0, seenAt: T0 }), true);
  at(T0 + 10_000);
  assert.equal(h.record("sim", { mime: "image/png", bytes: png(1), capturedAt: T0, seenAt: T0 + 10_000 }), true);
  let l = h.list("sim");
  assert.equal(l.length, 1);
  assert.equal(l[0].lastSeenAt, T0 + 10_000);
  assert.equal(l[0].capturedAt, T0);
  assert.match(l[0].id, /^\d{13}-[0-9a-f]{12}$/);
  assert.equal("hash" in l[0], false, "no hash on the wire");
  h.record("sim", { mime: "image/png", bytes: png(2), capturedAt: T0 + 20_000, seenAt: T0 + 20_000 });
  h.record("sim", { mime: "image/png", bytes: png(1), capturedAt: T0 + 30_000, seenAt: T0 + 30_000 });
  l = h.list("sim");
  assert.deepEqual(l.map((e) => e.capturedAt), [T0 + 30_000, T0 + 20_000, T0], "newest first");
  assert.equal(frames(dir).length, 2, "the repeat shares its file");
  // Same picture, another emulator shown: a new entry.
  h.record("sim", { mime: "image/png", bytes: png(1), capturedAt: T0 + 40_000, seenAt: T0 + 40_000, shows: "Pixel 7" });
  assert.equal(h.list("sim")[0].shows, "Pixel 7");
  assert.equal(h.list("sim").length, 4);
  const f = h.frame("sim", l[0].id);
  assert.equal(f.mime, "image/png");
  assert.deepEqual(new Uint8Array(f.bytes), png(1));
  assert.equal(statSync(join(dir, frames(dir)[0])).mode & 0o777, 0o600);
  assert.equal(statSync(join(dir, "index.json")).mode & 0o777, 0o600);
});

test("R-plugins-073: the app and the device are kept with a picture, survive a restart, and the first ones said of it stay", () => {
  const { h, root } = store();
  const pic = (n, t, about) => ({ mime: "image/png", bytes: png(n), capturedAt: T0 + t, seenAt: T0 + t, ...(about ? { about } : {}) });
  h.record("sim", pic(1, 0));
  assert.equal(h.record("sim", pic(1, 0, { device: "fenix 8" })), true, "said later of the same picture: filled in");
  h.record("sim", pic(1, 1000, { app: "my-app", device: "venu 3" }));
  assert.deepEqual(h.list("sim")[0].about, { app: "my-app", device: "fenix 8" });
  h.record("sim", pic(2, 2000, { app: "other-app" }));
  const again = new TileHistory(root, () => T0 + 3000).list("sim");
  assert.deepEqual(again.map((e) => e.about), [{ app: "other-app" }, { app: "my-app", device: "fenix 8" }]);
});

test("R-plugins-064: GC by count, by distinct bytes and by age, oldest out first; unreferenced files go", () => {
  const a = store({ maxEntries: 3 });
  for (let i = 0; i < 5; i++) a.h.record("sim", { mime: "image/png", bytes: png(i), capturedAt: T0 + i * 1000, seenAt: T0 + i * 1000 });
  assert.deepEqual(a.h.list("sim").map((e) => e.capturedAt), [T0 + 4000, T0 + 3000, T0 + 2000]);
  assert.equal(frames(a.dir).length, 3);

  const b = store({ maxBytes: 100 });
  for (let i = 0; i < 4; i++) b.h.record("sim", { mime: "image/png", bytes: png(i, 40), capturedAt: T0 + i, seenAt: T0 + i });
  assert.deepEqual(b.h.list("sim").map((e) => e.capturedAt), [T0 + 3, T0 + 2], "80 bytes of distinct files kept, 120 would not fit");
  // A shared file counts once.
  const c = store({ maxBytes: 100 });
  for (let i = 0; i < 4; i++) c.h.record("sim", { mime: "image/png", bytes: png(i % 2, 40), capturedAt: T0 + i, seenAt: T0 + i });
  assert.equal(c.h.list("sim").length, 4);

  const d = store();
  d.h.record("sim", { mime: "image/png", bytes: png(1), capturedAt: T0, seenAt: T0 });
  d.h.record("sim", { mime: "image/png", bytes: png(2), capturedAt: T0 + 1000, seenAt: T0 + 1000 });
  d.at(T0 + 500 + PLUGIN_TILE_HISTORY_MAX_AGE_MS);
  assert.deepEqual(d.h.list("sim").map((e) => e.capturedAt), [T0 + 1000], "24 h since last seen");
  assert.equal(frames(d.dir).length, 1);
  assert.equal(PLUGIN_TILE_HISTORY_MAX_ENTRIES, 1500);
  assert.equal(PLUGIN_TILE_HISTORY_MAX_BYTES, 250_000_000);
});

test("R-plugins-067: an older plugin frame is filed by time and deduped against its neighbour before it", () => {
  const { h } = store();
  h.record("sim", { mime: "image/png", bytes: png(1), capturedAt: T0, seenAt: T0 });
  h.record("sim", { mime: "image/png", bytes: png(3), capturedAt: T0 + 9000, seenAt: T0 + 9000 });
  h.record("sim", { mime: "image/png", bytes: png(2), capturedAt: T0 + 4000, seenAt: T0 + 4000, label: "step 2" });
  // Same picture as its neighbour before it (T0): only that entry's lastSeenAt moves, and it takes the label.
  h.record("sim", { mime: "image/png", bytes: png(1), capturedAt: T0 + 2000, seenAt: T0 + 2000, label: "step 1" });
  const l = h.list("sim");
  assert.deepEqual(l.map((e) => e.capturedAt), [T0 + 9000, T0 + 4000, T0]);
  assert.equal(l[1].label, "step 2");
  assert.equal(l[2].lastSeenAt, T0 + 2000);
  assert.equal(l[2].label, "step 1");
});

test("R-plugins-067: a read filed before the older job frames never leaves the same picture twice in a row", () => {
  const { h } = store();
  h.record("sim", { mime: "image/png", bytes: png(1), capturedAt: T0, seenAt: T0 });
  // The tick's passive read at +9000 is filed first; the job's frames (older) arrive after it.
  h.record("sim", { mime: "image/png", bytes: png(2), capturedAt: T0 + 9000, seenAt: T0 + 9500 });
  h.record("sim", { mime: "image/png", bytes: png(3), capturedAt: T0 + 5000, seenAt: T0 + 5000 });
  h.record("sim", { mime: "image/png", bytes: png(2), capturedAt: T0 + 8000, seenAt: T0 + 8000, label: "job end" });
  const l = h.list("sim");
  assert.deepEqual(l.map((e) => e.capturedAt), [T0 + 8000, T0 + 5000, T0], "the later copy folded into the earlier one");
  assert.equal(l[0].lastSeenAt, T0 + 9500);
  assert.equal(l[0].label, "job end");
  for (let i = 1; i < l.length; i++) assert.notEqual(l[i - 1].id.slice(14), l[i].id.slice(14));
  assert.deepEqual(new Uint8Array(h.frame("sim", l[0].id).bytes), png(2));
});

test("the store refuses bad input: unsafe plugin id, wrong signature, a capturedAt that cannot make an id, an entry id that is not one", () => {
  const { h, root } = store();
  assert.equal(h.record("../x", { mime: "image/png", bytes: png(1), capturedAt: T0, seenAt: T0 }), false);
  assert.equal(h.record("sim", { mime: "image/jpeg", bytes: png(1), capturedAt: T0, seenAt: T0 }), false);
  assert.equal(h.record("sim", { mime: "image/png", bytes: png(1), capturedAt: 5, seenAt: T0 }), false);
  assert.deepEqual(readdirSync(root), []);
  h.record("sim", { mime: "image/png", bytes: png(1), capturedAt: T0, seenAt: T0 });
  assert.equal(h.frame("sim", "../../etc/passwd"), null);
  assert.equal(h.frame("sim", `${T0}-000000000000`), null, "well-formed but not in the index");
  assert.equal(h.frame("../sim", h.list("sim")[0].id), null);
});

test("boot sweep: unknown dirs, orphan files, tmp leftovers and entries without a file go; a corrupt index is moved aside", () => {
  const root = tmp("waterplane-tilesweep-");
  const h = new TileHistory(root, () => T0);
  h.record("keep", { mime: "image/png", bytes: png(1), capturedAt: T0, seenAt: T0 });
  h.record("keep", { mime: "image/png", bytes: png(2), capturedAt: T0 + 1, seenAt: T0 + 1 });
  h.record("gone", { mime: "image/png", bytes: png(1), capturedAt: T0, seenAt: T0 });
  mkdirSync(join(root, "Bad Name"));
  const kd = join(root, "keep");
  writeFileSync(join(kd, `${"a".repeat(64)}.png`), "orphan");
  writeFileSync(join(kd, `.${"c".repeat(64)}.png.123.abc` + ".tmp"), "half");
  rmSync(join(kd, frames(kd).find((n) => readFileSync(join(kd, n))[8] === 2)));
  mkdirSync(join(root, "broken"));
  writeFileSync(join(root, "broken", "index.json"), "{not json");
  writeFileSync(join(root, "broken", `${"b".repeat(64)}.png`), "x");
  const fresh = new TileHistory(root, () => T0);
  fresh.sweep(new Set(["keep", "broken"]));
  assert.deepEqual(readdirSync(root).sort(), ["broken", "keep"]);
  assert.deepEqual(fresh.list("keep").map((e) => e.capturedAt), [T0], "the entry whose file was missing is gone");
  assert.deepEqual(readdirSync(kd).sort(), [frames(kd)[0], "index.json"].sort());
  assert.deepEqual(fresh.list("broken"), []);
  const bn = readdirSync(join(root, "broken"));
  assert.ok(bn.some((n) => n.startsWith("index.json.corrupt-")), "the corrupt index kept for a person");
  assert.equal(bn.some((n) => n.endsWith(".png")), false);
  fresh.remove("keep");
  assert.equal(existsSync(kd), false);
});

test("cleanTileHistoryFrames: signature, size, since/future, label; oldest first, at most the batch", () => {
  const now = T0 + 100_000;
  const out = cleanTileHistoryFrames([
    { bytes: png(1), capturedAt: T0 + 3, label: "  third  " },
    { bytes: png(2), capturedAt: T0 + 1, label: "x".repeat(200) },
    { bytes: Uint8Array.from([1, 2, 3]), capturedAt: T0 + 2 },
    { bytes: png(3), capturedAt: T0 },
    { bytes: png(4), capturedAt: now + 60_000 },
    { bytes: png(5), capturedAt: T0 + 4, label: "bad\u0007" },
    { bytes: "nope", capturedAt: T0 + 5 },
    null,
  ], T0, now);
  assert.deepEqual(out.map((f) => f.capturedAt), [T0 + 1, T0 + 3, T0 + 4]);
  assert.equal(out[0].label.length, PLUGIN_TILE_HISTORY_LABEL_MAX);
  assert.equal(out[1].label, "third");
  assert.equal("label" in out[2], false);
  assert.deepEqual(cleanTileHistoryFrames("no", 0, now), []);
  const many = Array.from({ length: 50 }, (_, i) => ({ bytes: png(i), capturedAt: T0 + 50 - i }));
  const kept = cleanTileHistoryFrames(many, 0, now);
  assert.equal(kept.length, PLUGIN_TILE_HISTORY_BATCH_MAX);
  assert.equal(kept[0].capturedAt, T0 + 1, "the oldest are kept");
  assert.equal(tileShows({ choices: [{ id: "a", label: "Pixel" }, { id: "b" }], chosen: "a" }), "Pixel");
  assert.equal(tileShows({ choices: [{ id: "a" }, { id: "b" }] }), undefined);
});

test("tileRecordEvery: default, 0 = off, floor", () => {
  assert.equal(tileRecordEvery(undefined), PLUGIN_TILE_RECORD_DEFAULT_MS);
  assert.equal(tileRecordEvery("abc"), PLUGIN_TILE_RECORD_DEFAULT_MS);
  assert.equal(tileRecordEvery("0"), 0);
  assert.equal(tileRecordEvery("500"), PLUGIN_TILE_RECORD_MIN_MS);
  assert.equal(tileRecordEvery("15000"), 15000);
});

/** A hand-driven clock: `set` records, `fire` runs the due ones. */
function fakeTimers() {
  const pending = new Set();
  return {
    set: (fn, ms) => { const t = { fn, ms }; pending.add(t); return t; },
    clear: (t) => pending.delete(t),
    pending: () => [...pending],
    async fireAll() { const due = [...pending]; for (const t of due) { pending.delete(t); t.fn(); } await new Promise((r) => setImmediate(r)); },
  };
}

test("R-plugins-065: the recorder ticks every interval, backs off without a picture, skips while halted, never stacks or crashes", async () => {
  const clock = fakeTimers();
  let wanted = ["sim"], frame = true, halted = false, ticks = 0, throwIt = false;
  const rec = new TileRecorder({
    everyMs: 10_000, wanted: () => wanted, halted: () => halted,
    tick: async () => { ticks++; if (throwIt) throw new Error("boom"); return frame; },
    setTimer: clock.set, clearTimer: clock.clear,
  });
  rec.sync(); rec.sync();
  assert.equal(clock.pending().length, 1, "one timer per plugin");
  assert.equal(clock.pending()[0].ms, 10_000);
  await clock.fireAll();
  assert.equal(ticks, 1);
  assert.equal(clock.pending()[0].ms, 10_000);
  frame = false;
  await clock.fireAll();
  assert.equal(clock.pending()[0].ms, PLUGIN_TILE_RECORD_IDLE_MS, "no picture: back off");
  frame = true;
  await clock.fireAll();
  assert.equal(clock.pending()[0].ms, 10_000, "a picture again: back to the pace");
  halted = true;
  await clock.fireAll();
  assert.equal(ticks, 3, "halted: the tick is skipped");
  assert.equal(clock.pending().length, 1, "…and the timer kept");
  halted = false; throwIt = true;
  await clock.fireAll();
  assert.equal(clock.pending().length, 1, "a throw re-arms, never crashes");
  throwIt = false;
  wanted = [];
  rec.sync();
  assert.equal(clock.pending().length, 0, "not wanted: stopped");
  wanted = ["sim"]; rec.sync();
  rec.stop();
  assert.equal(clock.pending().length, 0);
  rec.sync();
  assert.equal(clock.pending().length, 0, "nothing after stop");
  const off = new TileRecorder({ everyMs: 0, wanted: () => ["sim"], halted: () => false, tick: async () => true, setTimer: clock.set, clearTimer: clock.clear });
  off.sync();
  assert.equal(clock.pending().length, 0, "0 = off");
});

function boot(extra = {}) {
  const cfg = tmp("waterplane-thcfg-");
  const root = tmp("waterplane-throot-");
  const clock = fakeTimers();
  const reg = new PluginRegistry({
    root, configDir: cfg, sessions: { list: () => [], get: () => null, setPluginBadge: () => {} },
    decision: () => {}, meter: () => {}, notify: () => {}, usage: () => ({ ok: false }), changed: () => {},
    findRepo: async () => null, findRepoByPath: async () => null, handToAgent: async () => ({ ok: true, intentId: "i" }),
    tileRecordMs: extra.everyMs ?? 10_000, tileTimers: clock,
  });
  after(() => reg.shutdownAll());
  return { reg, clock, pd: join(cfg, "plugins") };
}
/** The history is filed in the background (a batch yields between pictures): wait until the tile holds `n` entries. */
async function waitEntries(reg, id, n) {
  for (let i = 0; i < 500 && reg.tileHistoryAnswer(id).body.entries?.length !== n; i++) await new Promise((r) => setTimeout(r, 10));
}
function plugin(parent, id, host) {
  const dir = join(parent, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "waterplane-plugin.json"), JSON.stringify({ id, name: id.toUpperCase(), version: "1", apiVersion: PLUGIN_API_VERSION }));
  writeFileSync(join(dir, "host.mjs"), host);
}

test("R-plugins-065 R-plugins-066 R-plugins-067: the registry records in the background only while on for a repo, pulls history(), deletes on the last repo off", async () => {
  const { reg, clock, pd } = boot();
  plugin(pd, "simh", `
    let n = 0; const sinces = [];
    globalThis.__simhSinces = sinces;
    const png = (k) => { const b = new Uint8Array(16); b.set([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]); b[8] = k; return b; };
    export function activate(api) {
      api.tile({
        title: "S",
        read: async () => ({ lines: [], frame: { mime: "image/png", bytes: png(++n % 2 ? 1 : 2) },
          choices: [{ id: "e1", label: "Pixel 7" }, { id: "e2" }], chosen: "e1" }),
        history: async (since) => { sinces.push(since); return since ? [] : [{ mime: "image/png", bytes: png(9), capturedAt: Date.now() - 60000, label: "test step" }]; },
      });
    }`);
  await reg.loadAll();
  assert.equal(clock.pending().length, 0, "on no repo: no recorder");
  assert.equal(reg.tileHistoryAnswer("simh").body.recording, null);
  await reg.readTile("simh");
  assert.deepEqual(reg.tileHistoryAnswer("simh").body.entries, [], "on no repo: nothing kept");

  reg.setTileRepo("simh", "/r/a", true);
  assert.equal(clock.pending().length, 1, "on for a repo: one recorder");
  assert.deepEqual(reg.tileHistoryAnswer("simh").body.recording, { everyMs: 10_000 });
  await clock.fireAll();
  await waitEntries(reg, "simh", 2);
  for (let i = 0; i < 200 && clock.pending().length === 0; i++) await new Promise((r) => setTimeout(r, 10)); // the tick settled and re-armed
  let a = reg.tileHistoryAnswer("simh").body;
  assert.equal(a.ok, true);
  assert.equal(a.entries.length, 2, "the background reading + the plugin's own frame");
  assert.equal(a.entries[0].shows, "Pixel 7");
  assert.equal(a.entries[1].label, "test step");
  assert.equal(reg.tileHistoryFrame("simh", a.entries[1].id).bytes[8], 9);
  assert.equal(reg.tileHistoryFrame("simh", "nope"), null);
  await clock.fireAll();
  await waitEntries(reg, "simh", 3);
  assert.equal(reg.tileHistoryAnswer("simh").body.entries.length, 3);
  assert.equal(globalThis.__simhSinces[0], 0);
  assert.ok(globalThis.__simhSinces[1] > 0, "asked after the newest frame it gave");
  assert.equal(reg.tileHistoryAnswer("nosuch").status, 404);

  reg.setTileRepo("simh", "/r/b", true);
  reg.setTileRepo("simh", "/r/a", false);
  assert.equal(reg.tileHistoryAnswer("simh").body.entries.length, 3, "still on for one repo: kept");
  reg.setTileRepo("simh", "/r/b", false);
  assert.equal(clock.pending().length, 0, "off everywhere: recorder stopped");
  assert.deepEqual(reg.tileHistoryAnswer("simh").body.entries, [], "…and the history deleted");
  assert.equal(existsSync(join(reg.tileHistory.root, "simh")), false);
});

test("R-plugins-066: deleting a tile's history is a real delete — a plugin that keeps its own ring cannot hand the deleted frames back", async () => {
  const { reg, clock, pd } = boot();
  plugin(pd, "simr", `
    const png = (k) => { const b = new Uint8Array(16); b.set([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]); b[8] = k; return b; };
    const t0 = Date.now() - 600000;
    const ring = Array.from({ length: 5 }, (_, i) => ({ mime: "image/png", bytes: png(i + 1), capturedAt: t0 + i * 1000 }));
    export function activate(api) {
      api.tile({ title: "S", read: async () => ({ lines: [] }), history: async (since) => ring.filter((f) => f.capturedAt > since) });
    }`);
  await reg.loadAll();
  reg.setTileRepo("simr", "/r/a", true);
  await clock.fireAll();
  await waitEntries(reg, "simr", 5);
  assert.equal(reg.tileHistoryAnswer("simr").body.entries.length, 5);
  reg.setTileRepo("simr", "/r/a", false);
  assert.equal(reg.tileHistoryAnswer("simr").body.entries.length, 0);
  reg.setTileRepo("simr", "/r/a", true);
  await clock.fireAll();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(reg.tileHistoryAnswer("simr").body.entries.length, 0, "the ring's old frames stay deleted");
});

test("recordBatch: one index write for the batch, the loop is yielded between pictures, a removal mid-batch writes nothing more", async () => {
  const { h, dir, root } = store();
  const input = Array.from({ length: 6 }, (_, i) => ({ mime: "image/png", bytes: png(i + 1), capturedAt: T0 + i * 1000, seenAt: T0 + i * 1000 }));
  let ticks = 0;
  const iv = setInterval(() => { ticks += 1; }, 0);
  const n = await h.recordBatch("sim", input, T0 + 5000);
  clearInterval(iv);
  assert.equal(n, 6);
  assert.equal(h.list("sim").length, 6);
  assert.equal(h.pluginSince("sim"), T0 + 5000, "pluginSince moves in the same save");
  assert.ok(ticks >= 1, "other work ran between the pictures");
  assert.equal(JSON.parse(readFileSync(join(dir, "index.json"), "utf8")).entries.length, 6);
  // Removed while the batch runs: nothing more reaches the disk, and the floor holds.
  const p = h.recordBatch("sim", input.map((f, i) => ({ ...f, bytes: png(100 + i), capturedAt: T0 + 60_000 + i * 1000, seenAt: T0 + 60_000 + i * 1000 })), T0 + 99_000);
  h.remove("sim");
  await p;
  assert.equal(existsSync(dir), false, "a removed tile is not recreated by a batch still running");
  assert.ok(h.pluginSince("sim") >= T0, "the tombstone keeps the plugin's next since at the removal time");
  assert.deepEqual(readdirSync(root), [".floors.json"], "only the record of the delete is left");
});

test("R-plugins-067: a plugin keeping every frame drains in one pull — a full batch asks again from its newest", async () => {
  const { reg, clock, pd } = boot();
  plugin(pd, "simp", `
    const png = (k) => { const b = new Uint8Array(16); b.set([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]); b[8] = k & 255; b[9] = k >> 8; return b; };
    const t0 = Date.now() - 600000;
    const all = Array.from({ length: 70 }, (_, i) => ({ mime: "image/png", bytes: png(i + 1), capturedAt: t0 + i * 200 }));
    globalThis.__simpCalls = 0;
    export function activate(api) {
      api.tile({
        title: "S",
        read: async () => ({ lines: [] }),
        history: async (since) => { globalThis.__simpCalls++; return all.filter((f) => f.capturedAt > since).slice(0, 30); },
      });
    }`);
  await reg.loadAll();
  reg.setTileRepo("simp", "/r/a", true);
  await clock.fireAll();
  await waitEntries(reg, "simp", 70);
  assert.equal(reg.tileHistoryAnswer("simp").body.entries.length, 70, "every frame kept");
  assert.equal(globalThis.__simpCalls, 3, "30 + 30 + 10: the short batch ends the pull");
});

test("R-plugins-065: switching the plugin off stops its recorder; WATERPLANE_TILE_RECORD_MS=0 means none at all", async () => {
  const { reg, clock, pd } = boot();
  plugin(pd, "simo", `export function activate(api) { api.tile({ title: "S", read: async () => ({ lines: [] }) }); }`);
  await reg.loadAll();
  reg.setTileRepo("simo", "/r/a", true);
  assert.equal(clock.pending().length, 1);
  await reg.setEnabled("simo", false);
  assert.equal(clock.pending().length, 0);
  assert.equal(reg.tileHistoryAnswer("simo").body.recording, null);

  const off = boot({ everyMs: 0 });
  plugin(off.pd, "simz", `export function activate(api) { api.tile({ title: "S", read: async () => ({ lines: [] }) }); }`);
  await off.reg.loadAll();
  off.reg.setTileRepo("simz", "/r/a", true);
  assert.equal(off.clock.pending().length, 0);
  assert.equal(off.reg.tileHistoryAnswer("simz").body.recording, null);
});

test("R-plugins-066: a tile left on for a repo that is gone can still be taken off by its exact path, ending history and recorder; a bad path is refused when switching on", async () => {
  const { reg, clock, pd } = boot();
  plugin(pd, "simg", `export function activate(api) { api.tile({ title: "S", read: async () => ({ lines: [], frame: { mime: "image/png", bytes: new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,0,0,0,0,0,0,0]) } }) }); }`);
  await reg.loadAll();
  reg.setTileRepo("simg", "/gone/app-x", true);
  await reg.readTile("simg");
  assert.equal(reg.tileHistoryAnswer("simg").body.entries.length, 1);
  assert.equal(clock.pending().length, 1);
  // The folder no longer exists: containRepoDir answers null for it.
  const ctx = {
    root: "/nonexistent-root",
    containRepoDir: async () => null,
    pluginTileRepo: async (id, dir, on) => reg.setTileRepo(id, dir, on),
    pluginTileHistoryFrame: (id, entryId) => reg.tileHistoryFrame(id, entryId),
  };
  const server = createServer((req, res) => { handleApi(req, res, ctx).catch(() => { res.statusCode = 500; res.end("threw"); }); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  after(() => server.close());
  const post = async (body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/plugin-tile/simg/repo`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
    return { status: r.status, json: await r.json() };
  };
  assert.equal((await post({ repo: "/elsewhere/new", on: true })).status, 400, "switching on still needs a listed repo");
  assert.deepEqual(reg.tileRepos("simg"), ["/gone/app-x"]);
  const off = await post({ repo: "/gone/app-x", on: false });
  assert.equal(off.status, 200);
  assert.deepEqual(off.json.repos, []);
  assert.equal(clock.pending().length, 0, "recorder stopped");
  assert.deepEqual(reg.tileHistoryAnswer("simg").body.entries, [], "history deleted");
  assert.equal(existsSync(join(reg.tileHistory.root, "simg")), false);
});

test("a past picture is never cacheable on the phone's disk", async () => {
  const ctx = {
    root: "/nonexistent-root",
    pluginTileHistoryFrame: () => ({ mime: "image/png", bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]) }),
  };
  const server = createServer((req, res) => { handleApi(req, res, ctx).catch(() => { res.statusCode = 500; res.end("threw"); }); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  after(() => server.close());
  const r = await fetch(`http://127.0.0.1:${server.address().port}/api/plugin-tile/simg/history/${T0}-0123456789ab`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
});

test("R-plugins-066: the delete still holds after a host restart, and the boot sweep leaves its record alone", () => {
  const root = tmp("tilefloor-");
  new TileHistory(root, () => T0).remove("sim");
  const restarted = new TileHistory(root, () => T0 + 1000);
  restarted.sweep(new Set(["sim"]));
  assert.equal(restarted.pluginSince("sim"), T0);
  // Read again: the sweep must not have removed the file.
  assert.equal(new TileHistory(root, () => T0 + 2000).pluginSince("sim"), T0);
  // Missing or corrupt: no floor, as before.
  writeFileSync(join(root, ".floors.json"), "{nope");
  assert.equal(new TileHistory(root, () => T0).pluginSince("sim"), 0);
});
