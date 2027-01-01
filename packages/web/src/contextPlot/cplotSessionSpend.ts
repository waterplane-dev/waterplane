/**
 * The session's running total: the line, when half of it was spent, and how far the line can be off.
 *
 * The desktop prices every request but sends only the sums (per kind, and per subagent), so the way
 * up to the exact end is worked out here, and what is not known about it is carried along as `off`.
 *
 * Its own slice, imported directly (see `cplotSession.ts`).
 */
import { costOf, priceKeyOf, rateFor, sampleTotals, type AgentRun, type ContextSample, type CostBreakdown } from "@waterplane/shared";
import { valueAt, type SessionNumbers, type Step } from "./cplotSession.ts";

export interface SpendLines {
  unit: "usd" | "tok";
  /** This conversation's running total. */
  main: Step[];
  /** With its subagents; null when there are none, or when the desktop sent no times for them. */
  all: Step[] | null;
  mainEnd: number;
  allEnd: number;
  /** False when only the subagents have a price: this conversation's own line is then not a $0 one. */
  mainPriced: boolean;
  /** The most the drawn total can be off on its way, in its own unit; the end is exact. Null: not known. */
  off: number | null;
  /** Where the line is an estimate that far off that it has to look like one; null where it is close enough. */
  guess: Guess | null;
  /** When the total passed its half. Null when that says nothing, or cannot be said closely enough. */
  half: Half | null;
}
/** `own`: this conversation's own line is as unsure, all the way; else only its subagents' dollars are. */
export interface Guess { from: number; to: number; own: boolean }
/** `share`: how much of it was spent once that step was made. `about`: true to within a few minutes, not to the minute. */
export interface Half { t: number; share: number; about: boolean }

/** Off by more than this part of the total, a line misleads: a fifth where its half could be placed all the same. */
const misleads = (off: number, end: number, half: Half | null) => off >= end * (half ? 0.2 : UNSURE);
const UNSURE = 0.05;

/** A half that may lie anywhere in more than this part of the session is not worth a time. */
const HALF_SLACK = 0.05;

/**
 * The running total, in dollars where the desktop priced the conversation. Each request's tokens are weighed at the
 * list price of the model that ran it, then every kind is brought to its exact sum: right per model, and ending
 * exactly on the priced total. The subagents' dollars follow their running tokens, held between what the finished
 * ones had cost by then and what all the started ones would.
 */
export function spendLines(doc: SessionNumbers): SpendLines | null {
  const used = doc.samples.filter((s) => s.used != null);
  const last = used[used.length - 1];
  if (!last || !(last.used! > 0)) return null;
  const usd = !!doc.cost && doc.cost.total + (doc.agentCost?.total ?? 0) > 0, unit = usd ? "usd" : "tok";
  const own = usd ? doc.cost!.total : last.used!;
  const agents = usd ? doc.agentCost?.total ?? 0 : doc.agentTok ?? 0;
  const line = usd ? priced(doc, doc.cost!, used) : { main: used.map((s): Step => [s.t, s.used!]), off: 0 };
  const { main } = line, first = main[0]![0], lastAt = main[main.length - 1]![0];
  const guessOf = (off: number | null, half: Half | null, to = lastAt): Guess | null =>
    (off == null ? unknownModels(doc).length > 0 : misleads(off, own + agents, half)) ? { from: first, to, own: true } : null;
  const base = { unit, main, mainEnd: own, allEnd: own + agents, mainPriced: own > 0 } as const;
  const cum = doc.agentCum, cumEnd = cum?.[cum.length - 1]?.[1] ?? 0;
  const alone = halfOf(main, main, main, line.off);
  if (!(agents > 0)) return { ...base, all: null, off: line.off, half: alone, guess: guessOf(line.off, alone) };
  if (!cum || !(cumEnd > 0)) return { ...base, all: null, off: null, half: null, guess: guessOf(line.off, null) };

  const runs = usd ? doc.agents ?? [] : [];
  const times = [...new Set([...main, ...cum].map(([t]) => t).concat(runs.flatMap((a) => [a.at, a.endAt])))].sort((a, b) => a - b);
  const bound = usd ? agentBounds(runs, doc.models, agents, times, cum) : null;
  const all: Step[] = [], low: Step[] = [], high: Step[] = [];
  const wide: number[] = [];
  let i = -1, j = -1, off = 0;
  times.forEach((t, k) => {
    while (i + 1 < main.length && main[i + 1]![0] <= t) i++;
    while (j + 1 < cum.length && cum[j + 1]![0] <= t) j++;
    const m = main[i]?.[1] ?? 0, spread = ((cum[j]?.[1] ?? 0) / cumEnd) * agents;
    const lo = bound?.low[k] ?? spread, hi = bound?.high[k] ?? spread, v = Math.max(lo, Math.min(hi, spread));
    all.push([t, m + v]); low.push([t, m + lo]); high.push([t, m + hi]);
    wide.push(Math.max(v - lo, hi - v));
    off = Math.max(off, wide[k]!);
  });
  const half = halfOf(all, low, high, line.off), end = times[times.length - 1]!;
  // From the last sure moment before the doubt to the first one after it.
  const a = wide.findIndex((v) => v >= base.allEnd * UNSURE), z = wide.findLastIndex((v) => v >= base.allEnd * UNSURE);
  const guess = guessOf(line.off, half, end) ?? (a >= 0 && misleads(off, base.allEnd, half) ? { from: times[Math.max(0, a - 1)]!, to: times[z + 1] ?? end, own: false } : null);
  return { ...base, all, off: line.off == null ? null : line.off + off, half, guess };
}

/** This conversation's own dollars, request by request. `off` is null where a model's price is not known here. */
function priced(doc: SessionNumbers, cost: CostBreakdown, used: readonly ContextSample[]): { main: Step[]; off: number | null } {
  // The tuple's order is `SampleKinds`': input, output, cache reads, cache writes.
  const ends = [cost.input, cost.output, cost.cacheRead, cost.cacheWrite];
  if (!used[used.length - 1]!.cum) {
    const k = cost.total / used[used.length - 1]!.used!;
    return { main: used.map((s) => [s.t, s.used! * k]), off: null };
  }
  const several = new Set(used.map((s) => s.model)).size > 1;
  const raw: number[][] = [], sum = [0, 0, 0, 0], plain: number[][] = [];
  let before = [0, 0, 0, 0], unknown = 0;
  for (const s of used) {
    // A request without its kinds adds nothing of its own: the next one that has them brings it along.
    const now = s.cum ?? before, step = now.map((v, i) => Math.max(0, v - before[i]!)) as [number, number, number, number];
    before = now;
    const model = s.model == null ? null : doc.models?.[s.model];
    const rate = several ? costOf(sampleTotals(step), priceKeyOf(model, sampleTotals(s.kinds ?? step)), dayOf(s.t)) : null;
    if (several && !rate) unknown += step.reduce((a, b) => a + b, 0);
    (rate ? [rate.input, rate.output, rate.cacheRead, rate.cacheWrite] : several ? [0, 0, 0, 0] : step).forEach((v, i) => { sum[i]! += v; });
    raw.push([...sum]); plain.push([...now]);
  }
  // Tokens the desktop could not price either cost the total nothing. Any others are a price it knew and this page does not.
  const known = unknown <= (doc.unpricedTok ?? 0) && ends.every((c, i) => !(c > 0) || sum[i]! > 0);
  const lines = known ? raw : plain, top = lines[lines.length - 1]!;
  const main = lines.map((v, n): Step => [used[n]!.t, v.reduce((a, x, i) => a + (top[i]! > 0 ? (x / top[i]!) * ends[i]! : 0), 0)]);
  // Exact at its end, whatever the rounding or a kind without a count did.
  const k = main[main.length - 1]![1] > 0 ? cost.total / main[main.length - 1]![1] : 0;
  main.forEach((p) => { p[1] *= k; });
  // Fast requests bill double and are not marked one by one: their extra half may belong anywhere.
  const allFast = (doc.fastTok ?? 0) >= (doc.usageTok ?? Infinity);
  return { main, off: known ? (allFast ? 0 : Math.min(cost.total, (doc.fastUsd ?? 0) / 2)) : null };
}
/** The local day, as the price list's introductory rates are dated. */
const dayOf = (t: number): string => {
  const d = new Date(t), two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
/** The models of this conversation whose price is not known here, for the sentence that says so. */
export const unknownModels = (doc: SessionNumbers): string[] =>
  [...new Set(doc.samples.flatMap((s) => (s.model != null && doc.models?.[s.model] ? [doc.models[s.model]!] : [])))].filter((m) => !rateFor(m));

/**
 * What the subagents had cost by each instant, at least and at most. The ended ones whole, none of those not begun; and
 * of the ones between, every token they had used by then cost at least a cache read, as every token still to come will.
 */
function agentBounds(runs: readonly AgentRun[], models: readonly string[] | undefined, total: number, times: readonly number[], cum: readonly Step[]): { low: number[]; high: number[] } {
  const dear = runs.filter((a) => a.costUsd != null), sum = dear.reduce((n, a) => n + a.costUsd!, 0);
  if (sum > total * 1.001) return { low: times.map((_, k) => (k === times.length - 1 ? total : 0)), high: times.map(() => total) };
  // Dollars no dated subagent accounts for: spent at some time, so they are in the upper bound throughout.
  const rest = Math.max(0, total - sum), n = times.length;
  const step = (at: (a: AgentRun) => number, of: (a: AgentRun) => number) => {
    const by = [...dear].sort((a, b) => at(a) - at(b));
    let i = 0, v = 0;
    return times.map((t) => { while (i < by.length && at(by[i]!) <= t) v += of(by[i++]!); return v; });
  };
  // A price missing anywhere, and nothing is known of the least a token cost.
  const least = dear.length < runs.length ? 0 : Math.min(...runs.map((a) => costOf({ ...NO_TOKENS, cacheRead: 1 }, a.model == null ? null : models?.[a.model], dayOf(a.at))?.total ?? 0));
  const usd = (a: AgentRun) => a.costUsd!, tok = (a: AgentRun) => a.tok;
  const done = step((a) => a.endAt, usd), doneTok = step((a) => a.endAt, tok), begun = step((a) => a.at, usd), begunTok = step((a) => a.at, tok);
  let j = -1;
  const low: number[] = [], high: number[] = [];
  times.forEach((t, k) => {
    while (j + 1 < cum.length && cum[j + 1]![0] <= t) j++;
    // The desktop thins the running tokens: between two of its points they are somewhere between the two.
    const from = cum[j]?.[1] ?? 0, to = cum[j]?.[0] === t ? from : cum[j + 1]?.[1] ?? from;
    low.push(Math.min(total, done[k]! + Math.max(0, from - doneTok[k]!) * least));
    high.push(Math.max(low[k]!, Math.min(total, begun[k]! + rest - Math.max(0, begunTok[k]! - to) * least)));
  });
  low[n - 1] = high[n - 1] = total;
  return { low, high };
}
const NO_TOKENS = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cacheWrite1h: 0 };

function halfOf(line: readonly Step[], low: readonly Step[], high: readonly Step[], slack: number | null): Half | null {
  const end = line[line.length - 1]?.[1] ?? 0, i = line.findIndex(([, v]) => v >= end / 2);
  // At once, or only an end: neither says anything about time.
  if (slack == null || !(end > 0) || i <= 0) return null;
  const t = line[i]![0], last = line[line.length - 1]![0];
  const early = high.find(([, v]) => v + slack >= end / 2)?.[0] ?? t, late = low.find(([, v]) => v - slack >= end / 2)?.[0] ?? last;
  const band = late - early;
  if (band > (last - line[0]![0]) * HALF_SLACK) return null;
  return { t, share: valueAt(line, t)! / end, about: band >= 60_000 };
}
