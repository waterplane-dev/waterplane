/**
 * How much of a tile's screen changed between two history pictures (R-plugins-070, owner 2026-12-12): the
 * share of a coarse brightness grid that moved, 0..1. Cheap on purpose — it runs on every new picture the
 * history files, on whatever desktop the host runs on, with no image library:
 *
 * - PNG: the built-in `zlib` inflate, the row filters undone, each pixel's brightness summed into its cell.
 *   8-bit gray / RGB / palette / gray+alpha / RGBA, not interlaced; anything else ⇒ null.
 * - JPEG: baseline (SOF0/SOF1) Huffman only, and only the DC term of each luma block — the block's mean —
 *   is kept: the AC terms are skipped, never transformed (no IDCT), so a picture costs its entropy decode
 *   and nothing more. Progressive or arithmetic-coded ⇒ null.
 *
 * Every failure is null ("not measured"), never a guessed number: a malformed file, an unsupported kind.
 */
import { inflateSync } from "node:zlib";

/** The brightness grid: `GW × GH` cell means (0..255), and the picture's own size. */
export interface Thumb { w: number; h: number; lum: Float32Array }

export const GW = 32;
export const GH = 64;
/** A cell counts as changed when its mean brightness moved by more than this (0..255): above JPEG re-encoding noise. */
export const CELL_DELTA = 6;

function grid(w: number, h: number): { sum: Float64Array; cnt: Uint32Array; cx: Uint16Array; cy: Uint16Array } {
  const cx = new Uint16Array(w);
  for (let x = 0; x < w; x++) cx[x] = Math.min(GW - 1, Math.floor((x * GW) / w));
  const cy = new Uint16Array(h);
  for (let y = 0; y < h; y++) cy[y] = Math.min(GH - 1, Math.floor((y * GH) / h));
  return { sum: new Float64Array(GW * GH), cnt: new Uint32Array(GW * GH), cx, cy };
}

function finish(w: number, h: number, sum: Float64Array, cnt: Uint32Array): Thumb | null {
  const lum = new Float32Array(GW * GH);
  for (let i = 0; i < lum.length; i++) {
    if (cnt[i] === 0) return null; // a picture smaller than the grid: not measured
    lum[i] = sum[i]! / cnt[i]!;
  }
  return { w, h, lum };
}

/** The share of cells whose brightness moved by more than `CELL_DELTA`; a different picture size ⇒ 1 (a different screen). */
export function changeBetween(a: Thumb, b: Thumb): number {
  if (a.w !== b.w || a.h !== b.h) return 1;
  let n = 0;
  for (let i = 0; i < a.lum.length; i++) if (Math.abs(a.lum[i]! - b.lum[i]!) > CELL_DELTA) n += 1;
  return n / a.lum.length;
}

/**
 * The most a cell's brightness may move for two pictures to count as the SAME screen: a real device's JPEG is
 * re-encoded on every reading (new bytes, new hash) with no cell moving more than ~1 (measured on the owner's
 * history: 90% under 0.8), while the smallest real change seen moved a cell by 9.
 */
export const SAME_DELTA = 1.5;

/** Whether two pictures show the same screen, re-encoding aside. */
export function sameScreen(a: Thumb, b: Thumb): boolean {
  if (a.w !== b.w || a.h !== b.h) return false;
  for (let i = 0; i < a.lum.length; i++) if (Math.abs(a.lum[i]! - b.lum[i]!) > SAME_DELTA) return false;
  return true;
}

/** A picture's grid, or null when it cannot be measured. */
export function thumbOf(mime: "image/png" | "image/jpeg", bytes: Uint8Array): Thumb | null {
  try {
    return mime === "image/png" ? pngThumb(bytes) : jpegThumb(bytes);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- PNG

const be32 = (b: Uint8Array, o: number): number => ((b[o]! << 24) | (b[o + 1]! << 16) | (b[o + 2]! << 8) | b[o + 3]!) >>> 0;

function pngThumb(b: Uint8Array): Thumb | null {
  let o = 8;
  let w = 0, h = 0, depth = 0, ctype = -1, interlace = 0;
  let palette: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  while (o + 8 <= b.length) {
    const len = be32(b, o);
    const type = String.fromCharCode(b[o + 4]!, b[o + 5]!, b[o + 6]!, b[o + 7]!);
    const data = b.subarray(o + 8, o + 8 + len);
    if (data.length !== len) return null;
    if (type === "IHDR") { w = be32(data, 0); h = be32(data, 4); depth = data[8]!; ctype = data[9]!; interlace = data[12]!; }
    else if (type === "PLTE") palette = data;
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    o += 12 + len;
  }
  const chans = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[ctype];
  if (!chans || depth !== 8 || interlace !== 0 || w < GW || h < GH || w > 16384 || h > 16384) return null;
  if (ctype === 3 && !palette) return null;
  const stride = w * chans;
  // Bounded by the header: a small file must not inflate into gigabytes.
  const raw = inflateSync(Buffer.concat(idat), { maxOutputLength: (stride + 1) * h });
  if (raw.length < (stride + 1) * h) return null;
  const { sum, cnt, cx, cy } = grid(w, h);
  let prev = new Uint8Array(stride);
  let cur = new Uint8Array(stride);
  const step = w >= 4 * GW && h >= 4 * GH ? 2 : 1;
  for (let y = 0; y < h; y++) {
    const ro = y * (stride + 1) + 1;
    const f = raw[ro - 1]!;
    // One tight loop per filter: the branch stays outside the per-byte work.
    if (f === 0) cur.set(raw.subarray(ro, ro + stride));
    else if (f === 2) { for (let i = 0; i < stride; i++) cur[i] = raw[ro + i]! + prev[i]!; }
    else if (f === 1 || f === 3 || f === 4) {
      // The first pixel has no left neighbour: a = c = 0 (Paeth then picks up).
      for (let i = 0; i < chans; i++) cur[i] = raw[ro + i]! + (f === 1 ? 0 : f === 3 ? prev[i]! >> 1 : prev[i]!);
      if (f === 1) { for (let i = chans; i < stride; i++) cur[i] = raw[ro + i]! + cur[i - chans]!; }
      else if (f === 3) { for (let i = chans; i < stride; i++) cur[i] = raw[ro + i]! + ((cur[i - chans]! + prev[i]!) >> 1); }
      else {
        for (let i = chans; i < stride; i++) {
          const a = cur[i - chans]!, up = prev[i]!, c = prev[i - chans]!;
          const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c);
          cur[i] = raw[ro + i]! + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c);
        }
      }
    } else return null;
    // Brightness from every second pixel of every second row on a big picture (hundreds of samples per cell still), all of a small one.
    if (y % step === 0) {
      const row = cy[y]! * GW;
      for (let px = 0; px < w; px += step) {
        const i = px * chans;
        let l: number;
        if (ctype === 3) { const k = cur[i]! * 3; l = (palette![k]! * 77 + palette![k + 1]! * 150 + palette![k + 2]! * 29) >> 8; }
        else if (chans >= 3) l = (cur[i]! * 77 + cur[i + 1]! * 150 + cur[i + 2]! * 29) >> 8;
        else l = cur[i]!;
        const c = row + cx[px]!;
        sum[c]! += l;
        cnt[c]! += 1;
      }
    }
    const t = prev; prev = cur; cur = t;
  }
  return finish(w, h, sum, cnt);
}

// ---------------------------------------------------------------- JPEG (DC only)

/** A Huffman table as a 16-bit lookahead: `(length << 8) | symbol`, 0 = no code. */
function huffTable(counts: Uint8Array, symbols: Uint8Array): Uint16Array {
  const lut = new Uint16Array(65536);
  let code = 0, k = 0;
  for (let len = 1; len <= 16; len++) {
    for (let n = 0; n < counts[len - 1]!; n++) {
      const sym = symbols[k++]!;
      const lo = code << (16 - len), hi = lo + (1 << (16 - len));
      lut.fill((len << 8) | sym, lo, hi);
      code += 1;
    }
    code <<= 1;
  }
  return lut;
}

interface JComp { id: number; h: number; v: number; tq: number; td: number; ta: number }

function jpegThumb(b: Uint8Array): Thumb | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const qt: number[] = [1, 1, 1, 1];
  const dc: (Uint16Array | null)[] = [null, null, null, null];
  const ac: (Uint16Array | null)[] = [null, null, null, null];
  let comps: JComp[] = [];
  let W = 0, H = 0, restart = 0;
  let o = 2;
  while (o + 4 <= b.length) {
    if (b[o] !== 0xff) return null;
    const m = b[o + 1]!;
    if (m === 0xff) { o += 1; continue; }
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7)) { o += 2; continue; }
    if (m === 0xd9) return null;
    const len = (b[o + 2]! << 8) | b[o + 3]!;
    const s = b.subarray(o + 4, o + 2 + len);
    if (m === 0xdb) {
      for (let p = 0; p < s.length;) {
        const pq = s[p]! >> 4, tq = s[p]! & 3;
        qt[tq] = pq ? (s[p + 1]! << 8) | s[p + 2]! : s[p + 1]!; // only the DC (first) entry matters
        p += 1 + (pq ? 128 : 64);
      }
    } else if (m === 0xc4) {
      for (let p = 0; p < s.length;) {
        const tc = s[p]! >> 4, th = s[p]! & 3;
        const counts = s.subarray(p + 1, p + 17);
        let total = 0;
        for (const c of counts) total += c;
        const lut = huffTable(counts, s.subarray(p + 17, p + 17 + total));
        if (tc === 0) dc[th] = lut; else ac[th] = lut;
        p += 17 + total;
      }
    } else if (m === 0xc0 || m === 0xc1) {
      if (s[0] !== 8) return null;
      H = (s[1]! << 8) | s[2]!; W = (s[3]! << 8) | s[4]!;
      comps = [];
      for (let i = 0; i < s[5]!; i++) {
        const q = 6 + i * 3;
        comps.push({ id: s[q]!, h: s[q + 1]! >> 4, v: s[q + 1]! & 15, tq: s[q + 2]! & 3, td: 0, ta: 0 });
      }
    } else if (m >= 0xc2 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return null; // progressive, lossless or arithmetic: not measured
    } else if (m === 0xdd) {
      restart = (s[0]! << 8) | s[1]!;
    } else if (m === 0xda) {
      const ns = s[0]!;
      const scan: JComp[] = [];
      for (let i = 0; i < ns; i++) {
        const c = comps.find((x) => x.id === s[1 + i * 2]);
        if (!c) return null;
        c.td = s[2 + i * 2]! >> 4; c.ta = s[2 + i * 2]! & 15;
        scan.push(c);
      }
      if (!W || !H || W < GW || H < GH || scan[0] !== comps[0]) return null;
      return jpegScan(b, o + 2 + len, W, H, comps, scan, qt, dc, ac, restart);
    }
    o += 2 + len;
  }
  return null;
}

function jpegScan(
  b: Uint8Array, start: number, W: number, H: number, comps: JComp[], scan: JComp[], qt: number[],
  dc: (Uint16Array | null)[], ac: (Uint16Array | null)[], restart: number,
): Thumb | null {
  let pos = start, bits = 0, nbits = 0;
  const fill = (): void => {
    while (nbits <= 23) {
      let byte = 0;
      if (pos < b.length) {
        byte = b[pos]!;
        if (byte === 0xff) {
          const nx = b[pos + 1];
          if (nx === 0) pos += 2;
          else byte = 0; // a marker: feed zeros, never consume it
        } else pos += 1;
      }
      bits = ((bits << 8) | byte) & 0x7fffffff;
      nbits += 8;
    }
  };
  const decode = (lut: Uint16Array): number => {
    fill();
    const e = lut[(bits >>> (nbits - 16)) & 0xffff]!;
    if (e === 0) throw new Error("bad huffman code");
    nbits -= e >> 8;
    return e & 255;
  };
  const get = (n: number): number => {
    if (n === 0) return 0;
    fill();
    nbits -= n;
    return (bits >>> nbits) & ((1 << n) - 1);
  };
  const extend = (v: number, n: number): number => (n && v < 1 << (n - 1) ? v - (1 << n) + 1 : v);
  const resync = (): void => {
    nbits = 0; bits = 0;
    while (pos + 1 < b.length && !(b[pos] === 0xff && b[pos + 1]! >= 0xd0 && b[pos + 1]! <= 0xd7)) pos += 1;
    pos += 2;
  };

  const hmax = Math.max(...comps.map((c) => c.h)), vmax = Math.max(...comps.map((c) => c.v));
  const y = scan[0]!;
  const q0 = qt[y.tq]!;
  const tables = scan.map((c) => ({ c, dc: dc[c.td], ac: ac[c.ta] }));
  if (tables.some((t) => !t.dc || !t.ac)) return null;
  const { sum, cnt, cx, cy } = grid(W, H);
  // A luma block's size in picture pixels (Y is full resolution when it has the largest sampling factors, as always in practice).
  const bw = 8 * (hmax / y.h), bh = 8 * (vmax / y.v);
  const blockAt = (bx: number, by: number, mean: number): void => {
    const x0 = bx * bw, y0 = by * bh;
    if (x0 >= W || y0 >= H) return; // padding past the picture's edge
    const m = mean < 0 ? 0 : mean > 255 ? 255 : mean;
    // Every cell the block covers (a small screen has cells smaller than a block).
    const c0 = cx[x0]!, c1 = cx[Math.min(W, x0 + bw) - 1]!, r0 = cy[y0]!, r1 = cy[Math.min(H, y0 + bh) - 1]!;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { sum[r * GW + c]! += m; cnt[r * GW + c]! += 1; }
  };
  const pred = new Array<number>(scan.length).fill(0);
  const block = (k: number): number => {
    const t = tables[k]!;
    const s = decode(t.dc!);
    pred[k]! += extend(get(s), s);
    for (let i = 1; i < 64;) {
      const rs = decode(t.ac!);
      const r = rs >> 4, sz = rs & 15;
      if (sz === 0) { if (r === 15) { i += 16; continue; } break; }
      i += r;
      get(sz);
      i += 1;
    }
    return pred[k]!;
  };

  let mcus = 0;
  const step = (): void => {
    if (restart && mcus > 0 && mcus % restart === 0) { resync(); pred.fill(0); }
    mcus += 1;
  };
  if (scan.length === 1) {
    // Non-interleaved (a gray picture): blocks run over the component's own size.
    const bw = Math.ceil(Math.ceil((W * y.h) / hmax) / 8), bh = Math.ceil(Math.ceil((H * y.v) / vmax) / 8);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) { step(); blockAt(bx, by, (block(0) * q0) / 8 + 128); }
  } else {
    const mx = Math.ceil(W / (8 * hmax)), my = Math.ceil(H / (8 * vmax));
    for (let m = 0; m < my; m++) {
      for (let n = 0; n < mx; n++) {
        step();
        for (let k = 0; k < scan.length; k++) {
          const c = scan[k]!;
          for (let v = 0; v < c.v; v++) {
            for (let h = 0; h < c.h; h++) {
              const d = block(k);
              if (k === 0) blockAt(n * c.h + h, m * c.v + v, (d * q0) / 8 + 128);
            }
          }
        }
      }
    }
  }
  return finish(W, H, sum, cnt);
}

// ---------------------------------------------------------------- what is NEW on the screen

/** How long a cell remembers a brightness it showed: a clock's minute digits come back within the hour, so they are never new. */
export const NOVEL_MEMORY_MS = 70 * 60_000;
/**
 * A cell that changes on a steady beat this long or longer (each change as long after the one before as that
 * one was after its own, within `BEAT_SLACK`) is routine: a clock's hour digit, which the memory cannot catch
 * because its values come back only daily. Shorter beats are left to the memory: a busy screen sampled every
 * 10 or 60 s changes on the sampling beat, and that is activity, not a clock.
 */
export const BEAT_MIN_MS = 10 * 60_000;
const BEAT_SLACK = (gap: number): number => Math.max(2 * 60_000, gap * 0.05);
const HOUR = 3600_000;
/**
 * Whole hours apart (± 2 min). A clock's hour digit brings new content on the hour, but not every hour: some
 * digit shapes leave a cell at a brightness it showed lately, so on the owner's watch faces the gaps came out
 * 60, 120, 180 or 240 minutes — never equal twice in a row, always on the hour.
 */
const onTheHour = (gap: number): boolean => gap >= HOUR - 2 * 60_000 && Math.abs(gap - Math.round(gap / HOUR) * HOUR) <= 2 * 60_000;
/** How far back a rebuilt table starts: a beat shows after its third change, so three hours catch an hourly one. */
export const NOVEL_WARM_MS = 3 * 3600_000;
const BIN = 8;
const NBINS = 256 / BIN;
const binOf = (l: number): number => Math.min(NBINS - 1, Math.max(0, Math.floor(l / BIN)));

/**
 * Per tile, what each cell of the grid showed lately (R-plugins-070): for each cell and brightness band, the
 * last time it was on screen. A picture's `novel` is the share of cells that changed from the picture before
 * AND now show a brightness (± one band, for JPEG noise) that cell has not shown within `NOVEL_MEMORY_MS` —
 * so a ticking clock, a blinking cursor or a looping animation stop counting after their first round, while
 * a screen nobody has seen in the last hour counts in full. Pictures go through `step` in time order.
 */
export class NoveltyTable {
  private readonly seen = new Float64Array(GW * GH * NBINS).fill(-Infinity);
  /** Per cell: when it last changed, and the gap before that change (0 = none yet). */
  private readonly lastChange = new Float64Array(GW * GH).fill(-Infinity);
  private readonly lastGap = new Float64Array(GW * GH);
  private prev: Thumb | null = null;
  /** The id of the last picture stepped over (the table is "caught up" when it is the newest entry's). */
  lastId: string | null = null;

  /** Whether cell `i` now shows brightness `l` that it has not shown within the memory, at `at`. */
  private unseen(i: number, l: number, at: number): boolean {
    const b = binOf(l), base = i * NBINS;
    for (let k = Math.max(0, b - 1); k <= Math.min(NBINS - 1, b + 1); k++) if (at - this.seen[base + k]! <= NOVEL_MEMORY_MS) return false;
    return true;
  }

  /** Whether cell `i`'s new-content change at `at` keeps its steady beat (`BEAT_MIN_MS`). */
  private onBeat(i: number, at: number): boolean {
    const gap = at - this.lastChange[i]!, prevGap = this.lastGap[i]!;
    return prevGap >= BEAT_MIN_MS && (Math.abs(gap - prevGap) <= BEAT_SLACK(prevGap) || (onTheHour(gap) && onTheHour(prevGap)));
  }

  /**
   * The share of `t`'s cells that changed from `before`, show something unseen within the memory and are off
   * any steady beat; with `learn`, each unseen change also moves its cell's beat (only those: a cell that also
   * holds a minute digit changes every minute, but its new content still comes on the hour). undefined = no
   * comparable picture before.
   */
  private measure(before: Thumb | null, t: Thumb, at: number, learn: boolean): number | undefined {
    if (!before || before.w !== t.w || before.h !== t.h) return undefined;
    let n = 0;
    for (let i = 0; i < t.lum.length; i++) {
      const l = t.lum[i]!;
      if (Math.abs(l - before.lum[i]!) <= CELL_DELTA || !this.unseen(i, l, at)) continue;
      if (!this.onBeat(i, at)) n += 1;
      if (learn) {
        const last = this.lastChange[i]!;
        this.lastGap[i] = Number.isFinite(last) ? at - last : 0;
        this.lastChange[i] = at;
      }
    }
    return n / t.lum.length;
  }

  /** The next picture in time order: its `novel` (against the one before), then it goes into the memory. A picture that cannot be measured (null) is passed over. */
  step(id: string, t: Thumb | null, at: number): number | undefined {
    this.lastId = id;
    if (!t) return undefined;
    const v = this.measure(this.prev, t, at, true);
    for (let i = 0; i < t.lum.length; i++) this.seen[i * NBINS + binOf(t.lum[i]!)] = at;
    this.prev = t;
    return v;
  }

  /** The `novel` of a picture filed out of order (a plugin's older frame), against its own neighbour and today's memory; the memory is not changed. */
  between(before: Thumb | null, t: Thumb, at: number): number | undefined {
    return this.measure(before, t, at, false);
  }
}
