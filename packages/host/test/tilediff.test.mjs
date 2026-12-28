/** R-plugins-070: how much of a tile's screen changed between two history pictures (`plugins/tilediff.ts`), and the history filing it. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";

const { thumbOf, changeBetween, GW, GH } = await import("../dist/plugins/tilediff.js");
const { TileHistory } = await import("../dist/plugins/tilehistory.js");

const fx = (n) => readFileSync(new URL(`./fixtures/tilediff/${n}`, import.meta.url));
const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, "latin1"); d.copy(b, 8); b.writeUInt32BE(crc32(Buffer.concat([Buffer.from(t, "latin1"), d])), 8 + d.length); return b; };
/** An RGB PNG; `filter` picks each row's filter type so every unfilter path runs. */
function png(w, h, px, filter = () => 0) {
  const stride = w * 3;
  const pix = (y) => { const r = Buffer.alloc(stride); for (let x = 0; x < w; x++) r.set(px(x, y), x * 3); return r; };
  const raw = Buffer.alloc((stride + 1) * h);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const cur = pix(y), f = filter(y), o = y * (stride + 1);
    raw[o] = f;
    for (let i = 0; i < stride; i++) {
      const a = i >= 3 ? cur[i - 3] : 0, up = prev[i], c = i >= 3 ? prev[i - 3] : 0;
      const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
      const pred = [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][f];
      raw[o + 1 + i] = (cur[i] - pred) & 255;
    }
    prev = cur;
  }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const grey = (x, y) => [128, 128, 128];
const halfWhite = (x, y) => (y >= 128 ? [250, 250, 250] : [128, 128, 128]);

test("R-plugins-070 PNG: every row filter decodes to the same grid; a white lower half is half the screen changed", () => {
  const plain = thumbOf("image/png", png(128, 256, halfWhite));
  assert.equal(plain.lum.length, GW * GH);
  for (let f = 1; f <= 4; f++) {
    const t = thumbOf("image/png", png(128, 256, halfWhite, (y) => (y % 5 === 0 ? 0 : f)));
    assert.deepEqual([...t.lum], [...plain.lum], `filter ${f}`);
  }
  const base = thumbOf("image/png", png(128, 256, grey));
  assert.equal(changeBetween(base, base), 0);
  assert.equal(changeBetween(base, plain), 0.5);
});

test("R-plugins-070 JPEG (baseline, DC only): the same picture is no change, a white lower half about half", () => {
  const a = thumbOf("image/jpeg", fx("a.jpg")), b = thumbOf("image/jpeg", fx("b.jpg"));
  assert.ok(a && b);
  assert.equal(a.w, 128); assert.equal(a.h, 256);
  assert.equal(changeBetween(a, thumbOf("image/jpeg", fx("a.jpg"))), 0);
  const c = changeBetween(a, b);
  assert.ok(c > 0.45 && c < 0.55, `got ${c}`);
  // The grey part's brightness is right (≈128), not just consistent.
  assert.ok(Math.abs(a.lum[GW * 30 + 20] - 128) < 4, `got ${a.lum[GW * 30 + 20]}`);
});

test("R-plugins-070 what cannot be measured is null, never a number: garbage, truncation, too small, a different size is a full change", () => {
  assert.equal(thumbOf("image/png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])), null);
  assert.equal(thumbOf("image/jpeg", fx("a.jpg").subarray(0, 300)), null);
  assert.equal(thumbOf("image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xc2, 0, 4, 0, 0])), null, "progressive");
  assert.equal(thumbOf("image/png", png(16, 16, grey)), null);
  assert.equal(changeBetween(thumbOf("image/png", png(128, 256, grey)), thumbOf("image/png", png(256, 128, grey))), 1);
});

const T0 = 1_765_000_000_000;
const tmp = () => { const d = mkdtempSync(join(tmpdir(), "waterplane-tilediff-")); after(() => rmSync(d, { recursive: true, force: true })); return d; };
const frame = (bytes, at) => ({ mime: "image/png", bytes, capturedAt: at, seenAt: at });

test("R-plugins-070 the history files each picture's change from the one before; one filed between moves the next one's", () => {
  const h = new TileHistory(tmp(), () => T0 + 60_000);
  const g = png(128, 256, grey), w = png(128, 256, halfWhite);
  h.record("sim", frame(g, T0));
  h.record("sim", frame(w, T0 + 20_000));
  let list = h.list("sim").reverse();
  assert.equal(list[0].change, undefined, "the oldest has nothing before it");
  assert.equal(list[1].change, 0.5);
  // A plugin's own older frame lands between: the later one now changed from it.
  const top = png(128, 256, (x, y) => (y < 128 ? [250, 250, 250] : [128, 128, 128]));
  h.record("sim", frame(top, T0 + 10_000));
  list = h.list("sim").reverse();
  assert.deepEqual(list.map((e) => e.change), [undefined, 0.5, 1]);
});

test("R-plugins-070 entries kept from before are measured in the background, then saved", async () => {
  const root = tmp();
  const h1 = new TileHistory(root, () => T0 + 60_000);
  h1.record("sim", frame(png(128, 256, grey), T0));
  h1.record("sim", frame(png(128, 256, halfWhite), T0 + 10_000));
  // Strip the measurement as an index written before R-plugins-070 would be.
  const p = join(root, "sim", "index.json");
  const doc = JSON.parse(readFileSync(p, "utf8"));
  for (const e of doc.entries) delete e.change;
  writeFileSync(p, JSON.stringify(doc));
  const h2 = new TileHistory(root, () => T0 + 60_000);
  for (let i = 0; i < 20 && h2.list("sim")[0].change === undefined; i++) await new Promise((r) => setImmediate(r));
  assert.equal(h2.list("sim")[0].change, 0.5);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(JSON.parse(readFileSync(p, "utf8")).entries[1].change, 0.5);
});

const { NoveltyTable, NOVEL_MEMORY_MS } = await import("../dist/plugins/tilediff.js");
/** A grey screen with one white digit-like block at column `c` (of 4) in the lower half. */
const digit = (c) => png(128, 256, (x, y) => (y >= 128 && x >= c * 32 && x < c * 32 + 32 ? [250, 250, 250] : [128, 128, 128]));

test("R-plugins-070 novel: a picture that comes back within the hour is not new; after the memory it is", () => {
  const t = new NoveltyTable();
  const a = thumbOf("image/png", digit(0)), b = thumbOf("image/png", digit(1));
  assert.equal(t.step("1", a, T0), undefined, "nothing before");
  assert.equal(t.step("2", b, T0 + 60_000), 0.25, "the block moved: both columns it touched (1/8 of the screen each) show a brightness they never showed");
  assert.equal(t.step("3", a, T0 + 120_000), 0, "back to a picture seen a minute ago: nothing new (a clock's digit)");
  assert.equal(t.step("4", b, T0 + 120_000 + NOVEL_MEMORY_MS + 1), 0.25, "past the memory it is new again");
  assert.equal(t.lastId, "4");
});

test("R-plugins-070 the history files novel for the newest picture once its table is caught up, and rebuilds the table after a restart", async () => {
  const root = tmp();
  const h1 = new TileHistory(root, () => T0 + 600_000);
  h1.record("sim", frame(digit(0), T0));
  h1.list("sim"); // starts the table (backfill)
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
  h1.record("sim", frame(digit(1), T0 + 60_000));
  h1.record("sim", frame(digit(0), T0 + 120_000));
  assert.deepEqual(h1.list("sim").reverse().map((e) => e.novel), [undefined, 0.25, 0]);
  // A new process: the table is rebuilt from disk before a new picture gets a novel.
  const h2 = new TileHistory(root, () => T0 + 600_000);
  h2.list("sim");
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  h2.record("sim", frame(digit(1), T0 + 180_000));
  assert.equal(h2.list("sim")[0].novel, 0, "seen two minutes ago, remembered across the restart");
});

test("R-plugins-070 each simulator is its own timeline: change is measured against the same choice's picture before", () => {
  const h = new TileHistory(tmp(), () => T0 + 600_000);
  const g = png(128, 256, grey), w = png(128, 256, halfWhite);
  h.record("sim", { ...frame(g, T0), shows: "iPhone" });
  h.record("sim", { ...frame(w, T0 + 10_000), shows: "Watch" });
  h.record("sim", { ...frame(digit(2), T0 + 20_000), shows: "iPhone" });
  const list = h.list("sim").reverse();
  assert.deepEqual(list.map((e) => [e.shows, e.change]), [["iPhone", undefined], ["Watch", undefined], ["iPhone", 0.125]]);
});

test("R-plugins-070 a re-encoded copy of the same screen (new bytes, same picture) only moves lastSeenAt", () => {
  const h = new TileHistory(tmp(), () => T0 + 600_000);
  h.record("sim", frame(png(128, 256, grey), T0));
  // One brightness level off everywhere: what a JPEG re-encode does, not a change on screen.
  assert.equal(h.record("sim", frame(png(128, 256, () => [129, 129, 129]), T0 + 10_000)), true);
  const list = h.list("sim");
  assert.equal(list.length, 1);
  assert.equal(list[0].lastSeenAt, T0 + 10_000);
  // A real change is a new entry.
  h.record("sim", frame(png(128, 256, halfWhite), T0 + 20_000));
  assert.equal(h.list("sim").length, 2);
});

test("R-plugins-070 an index measured before per-choice timelines is measured again", async () => {
  const root = tmp();
  const h1 = new TileHistory(root, () => T0 + 600_000);
  h1.record("sim", frame(png(128, 256, grey), T0));
  h1.record("sim", frame(png(128, 256, halfWhite), T0 + 10_000));
  const p = join(root, "sim", "index.json");
  const doc = JSON.parse(readFileSync(p, "utf8"));
  delete doc.measured;
  doc.entries[1].change = 0.9;
  writeFileSync(p, JSON.stringify(doc));
  const h2 = new TileHistory(root, () => T0 + 600_000);
  h2.list("sim");
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  assert.equal(h2.list("sim")[0].change, 0.5);
});

test("R-plugins-070 novel: a part of the screen whose new content keeps coming on the hour (a clock's hour digit) stops counting", () => {
  const H = 3600_000;
  // Every step the whole screen takes a brightness it never showed: new content in every cell.
  const level = (i) => thumbOf("image/png", png(128, 256, () => [30 + i * 40, 30 + i * 40, 30 + i * 40]));
  const t = new NoveltyTable();
  const v = [0, 2 * H, 3 * H, 5 * H, 6 * H].map((x, i) => t.step(String(i), level(i), T0 + x + 30_000));
  assert.equal(v[0], undefined);
  assert.deepEqual([v[1], v[2]], [1, 1], "a beat needs two gaps: none yet");
  assert.deepEqual(v.slice(3), [0, 0], "gaps of 60 then 120, then 60: always on the hour, routine");
  // The same content at times off the hour stays new.
  const u = new NoveltyTable();
  const w = [0, 37, 118, 161, 260].map((m, i) => u.step(String(i), level(i), T0 + m * 60_000));
  assert.deepEqual(w.slice(1), [1, 1, 1, 1]);
});

test("R-plugins-070 a PNG that inflates past what its header says is not decoded", () => {
  // Same header as a 128x256 picture, pixel data for one twice as tall.
  const honest = png(128, 256, grey);
  const tall = png(128, 512, grey);
  const bomb = Buffer.concat([honest.subarray(0, 33), tall.subarray(33)]);
  assert.ok(thumbOf("image/png", honest));
  assert.equal(thumbOf("image/png", bomb), null);
});
