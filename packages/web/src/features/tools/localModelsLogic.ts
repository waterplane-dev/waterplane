/**
 * The local models over time, as numbers and words (`LocalModelsCharts.tsx` draws them; R-local-models-008). Pure.
 *
 * Every figure is a sum over a sum of what the desktop recorded, cut to the stretch on screen first. What was not
 * recorded is null or left out, never 0 and never filled in. `when` words an instant with its preposition: "at 14:20".
 */
import { fmtCount, type MachineHistory, type MachineModel } from "@waterplane/shared";
import type { Pt, TimeSpan } from "@waterplane/kit";

type When = (t: number) => string;

const MIN = 60_000, HOUR = 60 * MIN;
/** Under half a second of work a rate says more about the clock than about the model. */
export const RATE_MIN_MS = 500;
/** The most bars or speed points across a phone: thinner than this they are hairs. */
const MARKS = 80;
export const UNNAMED = "a model it could not name";

// ── names and colours ─────────────────────────────────────────────────────

/** "hf.co/unsloth/Qwen3-GGUF:Q4_K_M" as "Qwen3-GGUF:Q4_K_M", ":latest" left off, the middle of a very long one left out. */
export function shortName(name: string): string {
  const s = (name.split("/").at(-1) || name).replace(/:latest$/, "");
  return s.length > 38 ? `${s.slice(0, 22)}…${s.slice(-15)}` : s;
}
/** Short names, the full one wherever two would read the same. */
export function modelLabels(names: readonly (string | null)[]): Map<string | null, string> {
  const n = new Map<string, number>();
  for (const x of names) if (x !== null) n.set(shortName(x), (n.get(shortName(x)) ?? 0) + 1);
  return new Map(names.map((x) => [x, x === null ? UNNAMED : n.get(shortName(x))! > 1 ? x : shortName(x)]));
}

const QUANT = /^(i?q\d|fp?\d|bf\d)/i;
/** A name for a headline: family and size, "qwen3-vl:30b" of "qwen3-vl:30b-a3b-instruct". The whole name stays in the legend. */
export function headName(name: string): string {
  const [base = "", tag = ""] = shortName(name).split(":");
  const sized = /^(.+?[-_]\d+(?:\.\d+)?[bm])(?=[-_]|$)/i.exec(base)?.[1], size = /^e?\d+(?:\.\d+)?[bm](?=-)/i.exec(tag)?.[0] ?? tag;
  return `${sized ?? base}${size && !QUANT.test(size) ? `:${size}` : ""}`;
}
/** Headline names, the legend's own wherever two would read the same. */
export function headNames(names: readonly (string | null)[]): Map<string | null, string> {
  const full = modelLabels(names), n = new Map<string, number>();
  for (const x of names) if (x !== null) n.set(headName(x), (n.get(headName(x)) ?? 0) + 1);
  return new Map(names.map((x) => [x, x === null || n.get(headName(x))! > 1 ? full.get(x)! : headName(x)]));
}

const SLOTS = 5;
/** Who holds which of the five colours: whoever had one keeps it, newcomers take the free ones in the order of their names. */
export function colourSlots(held: ReadonlyMap<string, number>, names: readonly (string | null)[]): Map<string, number> {
  const out = new Map(held), free = Array.from({ length: SLOTS }, (_, i) => i + 1).filter((i) => ![...held.values()].includes(i));
  for (const n of names.filter((x): x is string => x !== null && !held.has(x)).sort((a, b) => a.localeCompare(b))) {
    const s = free.shift();
    if (s === undefined) break;
    out.set(n, s);
  }
  return out;
}
/** Past five, one grey for all; work without a name has a paler one, so it never passes for a model. */
export const colourOf = (slots: ReadonlyMap<string, number>, name: string | null): string =>
  name === null ? "color-mix(in srgb, var(--muted) 65%, var(--bg))" : slots.has(name) ? `var(--chart-${slots.get(name)!})` : "var(--muted)";

// ── the stretch on screen ─────────────────────────────────────────────────

const add = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0);

/** The document cut to a stretch inside it: whole steps by their middle, spans to the millisecond. A model with nothing left is gone. */
export function cutTo(doc: MachineHistory, s: TimeSpan): MachineHistory {
  if (s.from <= doc.from && s.to >= doc.to) return doc;
  let a = 0, b = doc.cpu.length;
  const mid = (i: number) => doc.from + (i + 0.5) * doc.stepMs;
  while (a < b && mid(a) < s.from) a++;
  while (b > a && mid(b - 1) > s.to) b--;
  const c = <T>(x: readonly T[]): T[] => x.slice(a, b);
  return {
    ...doc, from: doc.from + a * doc.stepMs, to: doc.from + b * doc.stepMs,
    cpu: c(doc.cpu), cpuMax: c(doc.cpuMax), gpu: c(doc.gpu), gpuMax: c(doc.gpuMax), gpuMem: c(doc.gpuMem), used: c(doc.used), swap: c(doc.swap), diskFree: c(doc.diskFree),
    ...(doc.usedMax && { usedMax: c(doc.usedMax) }), ...(doc.measuredMs && { measuredMs: c(doc.measuredMs) }), ...(doc.cpuFullMs && { cpuFullMs: c(doc.cpuFullMs) }), ...(doc.runner && { runner: c(doc.runner) }),
    cards: doc.cards.map((x) => ({ ...x, busy: c(x.busy), used: c(x.used) })),
    models: doc.models.map((m) => ({
      ...m, held: c(m.held), gpu: c(m.gpu), requests: c(m.requests), out: c(m.out), outMs: c(m.outMs), in: c(m.in), inMs: c(m.inMs),
      spans: m.spans.filter(([x, y]) => y > s.from && x < s.to).map(([x, y]): [number, number] => [Math.max(x, s.from), Math.min(y, s.to)]),
    })).filter((m) => m.spans.length > 0 || add(m.requests) > 0),
  };
}

/** Stretches with no reading, at least one step long: the desktop was off or not recording yet, or the runner did not answer. */
export function unrecorded(doc: MachineHistory, series: readonly (number | null)[] = doc.models[0]?.held ?? []): [number, number][] {
  const out: [number, number][] = [];
  series.forEach((v, i) => {
    if (v !== null) return;
    const a = doc.from + i * doc.stepMs, last = out.at(-1);
    if (last && Math.abs(last[1] - a) < 1) last[1] = a + doc.stepMs; else out.push([a, a + doc.stepMs]);
  });
  return out;
}

/** Steps joined until at most `MARKS` are left. The last bar may hold fewer: it stands at the middle of those it has. */
function joined(doc: MachineHistory): { at: number[]; ms: number; sum: (v: readonly number[]) => number[] } {
  const n = doc.cpu.length, k = Math.max(1, Math.ceil(n / MARKS)), ms = k * doc.stepMs, m = Math.ceil(n / k);
  return {
    ms, at: Array.from({ length: m }, (_, i) => doc.from + ((i * k + Math.min(n, (i + 1) * k)) / 2) * doc.stepMs),
    sum: (v) => Array.from({ length: m }, (_, i) => add(v.slice(i * k, (i + 1) * k))),
  };
}

// ── loaded ────────────────────────────────────────────────────────────────

export const loadedMs = (m: MachineModel): number => m.spans.reduce((x, [a, b]) => x + b - a, 0);

/** "59 minutes", "6.1 hours", "3.2 days". */
export function longText(ms: number): string {
  const one = (v: number, w: string) => { const s = v.toFixed(v < 10 ? 1 : 0).replace(/\.0$/, ""); return `${s} ${w}${s === "1" ? "" : "s"}`; };
  if (ms < MIN) return ms > 0 ? "less than a minute" : "0 minutes";
  if (ms < 90 * MIN) { const m = Math.round(ms / MIN); return `${m} minute${m === 1 ? "" : "s"}`; }
  const h = ms / HOUR;
  return h < 48 ? one(h, "hour") : one(h / 24, "day");
}

export function loadedTitle(models: readonly MachineModel[], label: (n: string | null) => string): string | null {
  const rows = models.filter((m) => m.spans.length > 0).sort((a, b) => loadedMs(b) - loadedMs(a)), m = rows[0];
  if (!m) return null;
  return rows.length > 1 ? `${label(m.name)} was loaded longest: ${longText(loadedMs(m))}` : `${label(m.name)} was loaded for ${longText(loadedMs(m))}`;
}

/** What was held at the fullest instant of each step, and the fullest of all. Steps show a load that ends as the next begins side by side; an instant does not. */
export interface HeldView { at: number[]; perModel: (number | null)[][]; peak: { at: number; bytes: number } | null; together: { n: number; at: number } }
export function heldView(doc: MachineHistory): HeldView {
  const n = doc.cpu.length, ms = doc.models;
  const res: HeldView = { at: Array.from({ length: n }, (_, i) => doc.from + (i + 0.5) * doc.stepMs), perModel: ms.map(() => new Array<number | null>(n).fill(null)), peak: null, together: { n: 0, at: 0 } };
  const starts = ms.flatMap((m) => m.spans.map(([a]) => a)).sort((a, b) => a - b), next = ms.map(() => 0);
  let s = 0;
  for (let i = 0; i < n; i++) {
    if (!ms.some((m) => m.held[i] != null)) continue;
    const lo = doc.from + i * doc.stepMs, hi = lo + doc.stepMs, tries = [lo];
    while (s < starts.length && starts[s]! < hi) { if (starts[s]! > lo) tries.push(starts[s]!); s++; }
    let best = -1;
    for (const t of tries) {
      const now = ms.map((m, k) => {
        while (next[k]! < m.spans.length && m.spans[next[k]!]![1] <= t) next[k]!++;
        const sp = m.spans[next[k]!];
        return sp && sp[0] <= t ? m.held[i] ?? 0 : 0;
      });
      const sum = add(now), count = now.filter((v) => v > 0).length;
      if (count > res.together.n) res.together = { n: count, at: t };
      if (sum > best) { best = sum; now.forEach((v, k) => { res.perModel[k]![i] = v; }); if (sum > (res.peak?.bytes ?? 0)) res.peak = { at: t, bytes: sum }; }
    }
  }
  return res;
}

/** The value at a tapped instant, for a chart with one series and so no legend. */
export function valueAt(pts: readonly Pt[], t: number, fmt: (v: number) => string): string {
  const v = pts.find(([at]) => Math.abs(at - t) < 1)?.[1];
  return v == null ? "no reading" : fmt(v);
}

export const gb = (b: number): string => { const v = b / 2 ** 30; return `${v < 9.95 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)} GB`; };
/** "29 of 32 GB" */
export const gbOf = (b: number, whole: number): string => `${gb(b).replace(" GB", "")} of ${gb(whole)}`;

export function heldTitle(v: HeldView, whole: number, when: When, only: string | null = null): string | null {
  return v.peak && `${only ?? "The models"} held at most ${v.peak.bytes <= whole ? gbOf(v.peak.bytes, whole) : gb(v.peak.bytes)}, ${when(v.peak.at)}`;
}
/** The graphics card's share of what was held, over the whole stretch. */
export function onGpuText(models: readonly MachineModel[]): string | null {
  const held = add(models.flatMap((m) => m.held.map((v) => v ?? 0))), gpu = add(models.flatMap((m) => m.gpu.map((v) => v ?? 0)));
  if (!held) return null;
  const p = Math.min(100, (gpu / held) * 100);
  return p >= 99.5 ? "All of it was in graphics memory." : p < 0.5 ? "None of it was in graphics memory." : `${Math.round(p)}% of it was in graphics memory, the rest in ordinary memory, which is slower.`;
}

// ── speed ─────────────────────────────────────────────────────────────────

export type Way = "out" | "in";
const work = (m: MachineModel, w: Way) => (w === "out" ? { tok: m.out, ms: m.outMs } : { tok: m.in, ms: m.inMs });
/** Tokens a second over the stretch, or null with too little to measure. */
export function rateOf(m: MachineModel, w: Way): number | null {
  const x = work(m, w), ms = add(x.ms), tok = add(x.tok);
  return ms >= RATE_MIN_MS && tok > 0 ? (tok / ms) * 1000 : null;
}
export function ratePts(doc: MachineHistory, m: MachineModel, w: Way): Pt[] {
  const j = joined(doc), x = work(m, w), tok = j.sum(x.tok), ms = j.sum(x.ms);
  return j.at.map((t, i) => [t, ms[i]! >= RATE_MIN_MS && tok[i]! > 0 ? (tok[i]! / ms[i]!) * 1000 : null]);
}
export const perSec = (v: number): string => (v < 9.95 ? v.toFixed(1).replace(/\.0$/, "") : v < 1000 ? String(Math.round(v)) : fmtCount(v));
export function speedTitle(models: readonly MachineModel[], w: Way, label: (n: string | null) => string): string | null {
  const r = models.map((m) => ({ m, v: rateOf(m, w) })).filter((x): x is { m: MachineModel; v: number } => x.v !== null).sort((a, b) => b.v - a.v);
  // Work without a name may be several models: it is never "the fastest".
  const named = r.filter((x) => x.m.name !== null), top = named[0] ?? r[0], verb = w === "out" ? "writes" : "reads";
  if (!top) return null;
  if (top.m.name === null) return `${w === "out" ? "Writing" : "Reading"} ran at ${perSec(top.v)} tokens a second`;
  return named.length > 1 ? `${label(top.m.name)} ${verb} fastest: ${perSec(top.v)} tokens a second` : `${label(top.m.name)} ${verb} ${perSec(top.v)} tokens a second`;
}
export const topOf = (pts: readonly (readonly Pt[])[]): number => Math.max(0, ...pts.flat().map(([, v]) => v ?? 0));

// ── busy ──────────────────────────────────────────────────────────────────

export const busyMs = (m: MachineModel): number => add(m.outMs) + add(m.inMs);
/** Share of each bar's recorded time spent reading or writing; null where none of it was recorded. Not capped: see `OVER_100`. */
export function busyPts(doc: MachineHistory, m: MachineModel): Pt[] {
  const worked = m.outMs.map((v, i) => v + m.inMs[i]!);
  const j = joined(doc), sum = j.sum(worked), known = j.sum(worked.map((v, i) => (v > 0 || m.held[i] != null ? doc.stepMs : 0)));
  return j.at.map((t, k) => [t, known[k]! > 0 ? (sum[k]! / known[k]!) * 100 : null]);
}
export const barMs = (doc: MachineHistory): number => joined(doc).ms;
export function busyTop(pts: readonly (readonly Pt[])[]): number {
  const peak = Math.max(0, ...(pts[0] ?? []).map((_, i) => add(pts.map((p) => p[i]![1] ?? 0))));
  return peak > 100 ? Math.ceil(peak / 100) * 100 : peak > 50 ? 100 : peak > 20 ? 50 : 20;
}
export const OVER_100 = "Over 100% means several answers at once, or a long answer: all its time is counted where it ended.";
const many = (n: number, w: string) => `${fmtCount(n)} ${w}${n === 1 ? "" : "s"}`;
export function busyTitle(models: readonly MachineModel[], label: (n: string | null) => string): string | null {
  const on = models.filter((m) => busyMs(m) > 0);
  if (!on.length) return null;
  return `${on.length === 1 && on[0]!.name !== null ? label(on[0]!.name) : "The models"} worked ${longText(add(on.map(busyMs)))} and wrote ${many(add(on.flatMap((m) => m.out)), "token")}`;
}
export const askedText = (models: readonly MachineModel[]): string =>
  `${many(add(models.flatMap((m) => m.requests)), "request")}, ${many(add(models.flatMap((m) => m.in)), "token")} read.`;

/** The bars too few to draw, in words: what was asked, when, and with several models how long each worked. */
export function fewBusyText(doc: MachineHistory, models: readonly MachineModel[], when: When, label: (n: string | null) => string): string {
  const on = models.filter((m) => busyMs(m) > 0), at = [...new Set(on.flatMap((m) => busyPts(doc, m).flatMap(([t, v]) => (v ? [t] : []))))].sort((a, b) => a - b);
  return `${askedText(models).replace(/\.$/, "")}, ${at.map(when).join(" and ")}.${on.length > 1 ? ` ${on.map((m) => `${label(m.name)}: ${longText(busyMs(m))}`).join(", ")}.` : ""}`;
}
/** How many bars or steps have anything in them. */
export const filled = (pts: readonly (readonly Pt[])[]): number => (pts[0] ?? []).filter((_, i) => pts.some((p) => (p[i]?.[1] ?? 0) > 0)).length;

// ── graphics cards ────────────────────────────────────────────────────────

/** Names without the maker; cards of one name are numbered in the machine's order. */
export function cardLabels(names: readonly string[]): string[] {
  const s = names.map((n) => n.replace(/^NVIDIA\s+(GeForce\s+)?/i, "") || n);
  return s.map((n, i) => (s.filter((x) => x === n).length > 1 ? `${n}, card ${i + 1}` : n));
}
type Cards = MachineHistory["cards"];
const peakOf = (v: readonly (number | null)[]) => v.reduce<{ v: number; i: number } | null>((b, x, i) => (x !== null && x !== undefined && (!b || x > b.v) ? { v: x, i } : b), null);
export const meanOf = (v: readonly (number | null)[]): number | null => { const x = v.filter((y): y is number => y !== null); return x.length ? add(x) / x.length : null; };
export const peakUsed = (c: Cards[number]): number => peakOf(c.used)?.v ?? 0;

export function cardMemTitle(doc: MachineHistory, when: When): string | null {
  const L = cardLabels(doc.cards.map((c) => c.name));
  const r = doc.cards.map((c, k) => ({ c, k, p: peakOf(c.used) })).filter((x) => x.p && x.c.total > 0).sort((a, b) => b.p!.v / b.c.total - a.p!.v / a.c.total)[0];
  if (!r) return null;
  return `${L[r.k]} ${doc.cards.length > 1 ? "was the fullest card: " : "held at most "}${gbOf(r.p!.v, r.c.total)}, ${when(doc.from + (r.p!.i + 0.5) * doc.stepMs)}`;
}
/** How busy a card was, a cell for each bar's width; a stretch nobody measured has none. */
export function busyCells(doc: MachineHistory, busy: readonly (number | null)[]): { span: [number, number]; v: number }[] {
  const k = Math.max(1, Math.ceil(busy.length / MARKS)), out: { span: [number, number]; v: number }[] = [];
  for (let i = 0; i < busy.length; i += k) {
    const v = meanOf(busy.slice(i, i + k)), a = doc.from + i * doc.stepMs;
    if (v !== null) out.push({ span: [a, a + k * doc.stepMs], v });
  }
  return out;
}
export function cardBusyTitle(cards: Cards): string | null {
  const L = cardLabels(cards.map((c) => c.name));
  const r = cards.map((c, k) => ({ k, v: meanOf(c.busy) })).filter((x): x is { k: number; v: number } => x.v !== null).sort((a, b) => b.v - a.v)[0];
  return r ? `${L[r.k]} was ${cards.length > 1 ? "the busiest card: " : "busy "}${Math.round(r.v)}% on average` : null;
}

// ── nothing here ──────────────────────────────────────────────────────────

/**
 * Why no model is in the stretch, which is three different things: the desktop recorded nothing, the runner never
 * answered it, or it answered and held none. An older desktop does not say whether the runner answered.
 */
export function noneWords(doc: MachineHistory): { title: string; sub: string | null } {
  if (doc.cpu.every((v) => v === null) && !doc.runner?.some(Boolean)) return { title: "Nothing was recorded in this time", sub: "The desktop was off, or not keeping a record yet, so nobody can say what was loaded." };
  if (doc.runner && !doc.runner.some(Boolean)) return { title: "The local models could not be asked in this time", sub: "The program that runs them did not answer: it was not running, or is not installed." };
  return { title: "No local model was loaded in this time", sub: null };
}

/** The model that was loaded last, and until when. */
export function lastLoaded(doc: MachineHistory): { name: string; until: number } | null {
  let r: { name: string; until: number } | null = null;
  for (const m of doc.models) { const e = m.spans.at(-1)?.[1]; if (m.name !== null && e !== undefined && (!r || e > r.until)) r = { name: m.name, until: e }; }
  return r;
}
