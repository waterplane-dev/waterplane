/**
 * **The desktop's record of itself over time**: CPU, memory, disk and GPU once a minute, which local models were loaded,
 * and what they answered (`host/machinelog.ts`, `GET /api/host/machine`; R-desktop-034, R-local-models-008).
 *
 * One line per fact in the day files, three kinds. A window is cut into equal steps here, by one rule for every reader.
 * A step nobody measured is `null`, never 0 and never bridged. Pure, no clock of its own.
 */

/** A reading of the machine, for the minute that ended at `at`. An absent field was not readable there. */
export interface MachineLine {
  k: "m"; at: number;
  /** Busy share over the minute, 0-100. */
  c?: number;
  /** GPU busy share now, 0-100, and its memory in use. */
  g?: number; gm?: number;
  /** Each graphics card of its own memory (NVIDIA): name, busy share, memory in use and whole. */
  gs?: GpuCardRow[];
  /** Memory in use, and the machine's whole; swap in use. */
  u?: number; t: number; s?: number;
  /** The first disk (the one with the home folder): free and whole. */
  d?: number; dt?: number;
}
export interface GpuCardRow { n: string; p: number; u: number; t: number }
export interface LoadedRow { n: string; b: number; v: number }
/** What the local runner held from `at` on. `null`: it did not answer. Written on a change, and with every machine line. */
export interface LoadedLine { k: "l"; at: number; ms: LoadedRow[] | null }
/** What one model answered in the minute that began at `at`: requests, tokens written and read, and the time each took. */
export interface AnswerLine { k: "a"; at: number; m: string | null; q: number; o: number; om: number; i: number; im: number }
export type MachineLogLine = MachineLine | LoadedLine | AnswerLine;

export const MACHINE_EVERY_MS = 60_000;
/** A line stands for at most this long: past it the desktop was not recording. */
export const MACHINE_GAP_MS = 3 * MACHINE_EVERY_MS;
export const MACHINE_KEEP_DAYS = 90;
export const MACHINE_STEPS = 240;
/** From this busy share on the CPU has no room left. */
export const CPU_FULL_PCT = 90;

type Series = (number | null)[];
export interface MachineModel {
  name: string | null;
  /** Bytes held per step (0 = the runner answered and this one was not loaded), and the GPU's share of them. */
  held: Series; gpu: Series;
  /** Per step: requests, tokens written and read, and the milliseconds spent on each. 0 where it answered nothing. */
  requests: number[]; out: number[]; outMs: number[]; in: number[]; inMs: number[];
  /** Each stretch it was loaded, cut to the window. */
  spans: [number, number][];
}
export interface MachineHistory {
  ok: true; from: number; to: number; stepMs: number;
  /** Mean and highest of the step. */
  cpu: Series; cpuMax: Series; gpu: Series; gpuMax: Series; gpuMem: Series;
  /** One entry per graphics card that has memory of its own, in the machine's order. */
  cards: { name: string; total: number; busy: Series; used: Series }[];
  used: Series; swap: Series; memTotal: number;
  // The four below are absent from an older desktop, and a reader then says less instead of guessing.
  /** Highest memory in use of the step: `used` is its mean, and a mean hides the peak. */
  usedMax?: Series;
  /** Milliseconds of the step the desktop was recording, and those of them with the CPU at `CPU_FULL_PCT` or over. */
  measuredMs?: number[]; cpuFullMs?: number[];
  /** Whether the local runner answered in the step: without this, "not loaded" and "not known" look alike. */
  runner?: boolean[];
  /** Lowest free space of the step. */
  diskFree: Series; diskTotal: number;
  models: MachineModel[];
  /** The first line this desktop still keeps, or null with none. */
  oldest: number | null;
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** A line off disk, or null: lenient, never repaired. */
export function cleanMachineLine(v: unknown): MachineLogLine | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!num(o.at)) return null;
  if (o.k === "m") {
    if (!num(o.t)) return null;
    const out: MachineLine = { k: "m", at: o.at, t: o.t };
    for (const f of ["c", "g", "gm", "u", "s", "d", "dt"] as const) { const x = o[f]; if (num(x)) out[f] = x; }
    if (Array.isArray(o.gs)) out.gs = o.gs.filter((g): g is GpuCardRow => !!g && typeof g.n === "string" && num(g.p) && num(g.u) && num(g.t));
    return out;
  }
  if (o.k === "l") {
    if (o.ms === null) return { k: "l", at: o.at, ms: null };
    if (!Array.isArray(o.ms)) return null;
    return { k: "l", at: o.at, ms: o.ms.filter((m): m is LoadedRow => !!m && typeof m.n === "string" && num(m.b) && num(m.v)) };
  }
  if (o.k === "a") {
    if (!(o.m === null || typeof o.m === "string") || ![o.q, o.o, o.om, o.i, o.im].every(num)) return null;
    return { k: "a", at: o.at, m: o.m, q: o.q as number, o: o.o as number, om: o.om as number, i: o.i as number, im: o.im as number };
  }
  return null;
}

/** `lines` sorted by `at`, beginning before `from` when there is something before it, so what was loaded is carried in. */
export function machineSteps(lines: readonly MachineLogLine[], from: number, to: number, steps: number, now: number): Omit<MachineHistory, "ok" | "oldest"> {
  const n = Math.max(1, Math.floor(steps)), stepMs = Math.max(1, (to - from) / n);
  const empty = (): Series => new Array<number | null>(n).fill(null);
  const zeros = (): number[] => new Array<number>(n).fill(0);
  const stepOf = (at: number) => Math.min(n - 1, Math.max(0, Math.floor((at - from) / stepMs)));
  /** Every step a stretch touches. */
  const each = (a: number, b: number, fn: (i: number) => void) => {
    const lo = Math.max(a, from), hi = Math.min(b, to);
    if (hi <= lo) return;
    for (let i = stepOf(lo); i <= Math.min(n - 1, Math.max(stepOf(lo), Math.ceil((hi - from) / stepMs) - 1)); i++) fn(i);
  };
  const r = {
    from, to, stepMs, cpu: empty(), cpuMax: empty(), gpu: empty(), gpuMax: empty(), gpuMem: empty(), cards: [] as MachineHistory["cards"], used: empty(), swap: empty(), memTotal: 0,
    diskFree: empty(), diskTotal: 0, usedMax: empty(), measuredMs: zeros(), cpuFullMs: zeros(),
  };
  const counts = new Map<Series, number[]>();
  const mean = (s: Series, i: number, v: number) => {
    let c = counts.get(s);
    if (!c) counts.set(s, c = zeros());
    s[i] = ((s[i] ?? 0) * c[i]! + v) / (c[i]! + 1); c[i]!++;
  };
  const top = (s: Series, i: number, v: number) => { const c = s[i]; if (c == null || v > c) s[i] = v; };
  const low = (s: Series, i: number, v: number) => { const c = s[i]; if (c == null || v < c) s[i] = v; };

  const models = new Map<string | null, MachineModel>();
  const modelOf = (name: string | null): MachineModel => {
    let m = models.get(name);
    if (!m) models.set(name, m = { name, held: empty(), gpu: empty(), requests: zeros(), out: zeros(), outMs: zeros(), in: zeros(), inMs: zeros(), spans: [] });
    return m;
  };
  const answered = new Array<boolean>(n).fill(false);

  const machine = lines.filter((l): l is MachineLine => l.k === "m");
  machine.forEach((l, k) => {
    // The minute it is about ends at `at`; a later start (the desktop was off) is not covered.
    const start = Math.max(l.at - MACHINE_EVERY_MS, machine[k - 1]?.at ?? 0);
    if (l.at > from && l.at <= to + MACHINE_EVERY_MS) { r.memTotal = l.t; if (l.dt) r.diskTotal = l.dt; }
    each(start, l.at, (i) => {
      // The line's own share of the step, so any two windows over the same minutes add up to the same time.
      const ms = Math.min(l.at, to, from + (i + 1) * stepMs) - Math.max(start, from + i * stepMs);
      if (ms > 0) { r.measuredMs[i]! += ms; if (l.c != null && l.c >= CPU_FULL_PCT) r.cpuFullMs[i]! += ms; }
      if (l.c != null) { mean(r.cpu, i, l.c); top(r.cpuMax, i, l.c); }
      if (l.g != null) { mean(r.gpu, i, l.g); top(r.gpuMax, i, l.g); }
      if (l.gm != null) top(r.gpuMem, i, l.gm);
      l.gs?.forEach((g, c) => {
        const card = r.cards[c] ??= { name: g.n, total: g.t, busy: empty(), used: empty() };
        card.name = g.n; card.total = g.t; mean(card.busy, i, g.p); top(card.used, i, g.u);
      });
      if (l.u != null) { mean(r.used, i, l.u); top(r.usedMax, i, l.u); }
      if (l.s != null) top(r.swap, i, l.s);
      if (l.d != null) low(r.diskFree, i, l.d);
    });
  });

  const loaded = lines.filter((l): l is LoadedLine => l.k === "l");
  loaded.forEach((l, k) => {
    if (!l.ms) return;
    const a = Math.max(l.at, from), b = Math.min(loaded[k + 1]?.at ?? Infinity, l.at + MACHINE_GAP_MS, now, to);
    if (b <= a) return;
    each(a, b, (i) => { answered[i] = true; });
    for (const row of l.ms) {
      const m = modelOf(row.n), last = m.spans.at(-1);
      each(a, b, (i) => { top(m.held, i, row.b); top(m.gpu, i, row.v); });
      if (last && a <= last[1]) last[1] = Math.max(last[1], b); else m.spans.push([a, b]);
    }
  });

  for (const l of lines) {
    if (l.k !== "a" || l.at < from || l.at >= to) continue;
    const m = modelOf(l.m), i = stepOf(l.at);
    m.requests[i]! += l.q; m.out[i]! += l.o; m.outMs[i]! += l.om; m.in[i]! += l.i; m.inMs[i]! += l.im;
  }
  for (const m of models.values()) answered.forEach((ok, i) => { if (ok) { m.held[i] ??= 0; m.gpu[i] ??= 0; } });
  const work = (m: MachineModel) => m.outMs.reduce((x, y) => x + y, 0) + m.inMs.reduce((x, y) => x + y, 0);
  const whole = (v: number[]) => v.map(Math.round);
  return { ...r, measuredMs: whole(r.measuredMs), cpuFullMs: whole(r.cpuFullMs), runner: answered, models: [...models.values()].sort((a, b) => work(b) - work(a) || String(a.name).localeCompare(String(b.name))) };
}
