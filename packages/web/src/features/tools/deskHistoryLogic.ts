/**
 * What the desktop's charts over time say (`DeskHistory.tsx`, R-desktop-034): the headline of each, computed from the
 * points on screen, its axis and its words. Pure and node-tested.
 */
import { CPU_FULL_PCT, datePattern, chartDayText, type MachineHistory } from "@waterplane/shared";
import { atText, clockText, lengthText, niceTop, recordStart, statsOf, type Pt, type TimeSpan } from "../../kit";

export const GB = 2 ** 30, TB = 2 ** 40;

/** The points inside the stretch on screen: a headline is about what is drawn, also while zoomed. */
export const within = (pts: readonly Pt[], s: TimeSpan): Pt[] => pts.filter(([t]) => t >= s.from && t <= s.to);
export const hasAny = (pts: readonly Pt[]): boolean => pts.some(([, v]) => v != null);
const n = (x: number, digits = 1) => x.toFixed(digits).replace(/\.0+$/, "");

export const pctText = (v: number): string => (v > 0 && v < 1 ? "under 1%" : `${Math.round(v)}%`);
/** `v` is in GB already. */
export const gbWords = (v: number): string => `${v >= 100 ? Math.round(v) : n(v)} GB`;
export const tbWords = (v: number): string => `${n(v, 2)} TB`;
/** A disk's own unit, by the most that was free: a 4 TB disk is not drawn in thousands of GB. */
export const diskUnit = (peakBytes: number): { bytes: number; text: (v: number) => string } =>
  (peakBytes >= 1000 * GB ? { bytes: TB, text: tbWords } : { bytes: GB, text: gbWords });
/** One size in its own unit. */
export const diskText = (bytes: number): string => { const u = diskUnit(bytes); return u.text(bytes / u.bytes); };

/** The mean over the time that was measured: a step of nine hours the desktop was on for one minute of weighs one minute. Without the weights each step counts the same. */
export function meanOver(pts: readonly Pt[], weights: readonly Pt[] | null): number | null {
  let sum = 0, ms = 0;
  pts.forEach(([, v], i) => { const w = weights ? weights[i]?.[1] ?? 0 : 1; if (v != null) { sum += v * w; ms += w; } });
  return ms > 0 ? sum / ms : null;
}

/** Too little to say what happened: under ten minutes measured, by a record that began inside this stretch. */
export function shortRecord(pts: readonly Pt[], stepMs: number, oldest: number | null, s: TimeSpan): string | null {
  if (oldest == null || oldest < s.from || oldest > s.to) return null;
  const ms = Math.min(pts.filter(([, v]) => v != null).length * stepMs, s.to - oldest);
  return ms < 10 * 60_000 ? `Recorded for ${lengthText(ms)} so far` : null;
}
/** A stretch was picked that is not here yet. The read every minute at the live edge is not that, nor is a young record drawn from its own start. */
export function waiting(doc: TimeSpan & { oldest: number | null }, asked: { end: number | null; ms: number }, now: number): boolean {
  if (asked.end !== null ? doc.to !== asked.end : now - doc.to > 20 * 60_000) return true;
  const from = doc.to - asked.ms;
  return Math.abs((recordStart({ from, to: doc.to, oldest: doc.oldest }) ?? from) - doc.from) > 1;
}
/** Why a chart has nothing to draw here. */
export function emptyWords(oldest: number | null, s: TimeSpan): string {
  if (oldest == null) return "Nothing recorded yet: the desktop writes a reading every minute while it runs.";
  return oldest > s.to ? `Nothing here: this record starts on ${chartDayText(oldest, datePattern())} at ${clockText(oldest)}.` : "Nothing here: the desktop was not running then.";
}

/** `full`: milliseconds of each step at the limit, as the desktop counted them minute by minute. From an older desktop null, and nothing is said of it: a step's average cannot tell. */
export function cpuTitle(mean: readonly Pt[], max: readonly Pt[], full: readonly Pt[] | null, weights: readonly Pt[] | null, s: TimeSpan): string {
  const m = statsOf(mean), top = statsOf(max) ?? m, avg = meanOver(mean, weights) ?? m?.mean;
  if (!m || !top || avg == null) return "CPU";
  const ms = full?.reduce((n, [, v]) => n + (v ?? 0), 0) ?? 0;
  if (avg >= CPU_FULL_PCT) return `The CPU was at its limit almost all the time: ${pctText(avg)} on average`;
  return ms >= 5 * 60_000
    ? `The CPU averaged ${pctText(avg)} and was at its limit for ${lengthText(ms)}`
    : `The CPU averaged ${pctText(avg)}, at most ${pctText(top.max)}, ${atText(top.maxAt, s)}`;
}

/** The highest reading and when. An older desktop sends no `max`, and an average of several minutes is not a peak: then it was at least that. */
export function memoryTitle(used: readonly Pt[], max: readonly Pt[] | null, stepMs: number, s: TimeSpan): string {
  const m = (max && statsOf(max)) ?? statsOf(used);
  if (!m) return "Memory";
  return max || stepMs <= 61_000 ? `Memory peaked at ${gbWords(m.max)}, ${atText(m.maxAt, s)}` : `Memory reached at least ${gbWords(m.max)}, ${atText(m.maxAt, s)}`;
}

/** `gb`: one GB in the chart's unit. Free space: how low it got when it came back from there, else how it moved from the first reading to the last. */
export function diskTitle(free: readonly Pt[], text: (v: number) => string, s: TimeSpan, gb = 1): string {
  const m = statsOf(free), first = free.find(([, v]) => v != null)?.[1];
  if (!m || first == null) return "Disk";
  const moved = m.last - first, small = Math.max(0.02 * m.max, 0.05 * gb);
  if (m.min < Math.min(first, m.last) * 0.8) return `Free disk space got down to ${text(m.min)}, ${atText(m.minAt, s)}, and came back to ${text(m.last)}`;
  if (Math.abs(moved) < small) return `Free disk space stayed near ${text(m.last)}`;
  return `Free disk space ${moved < 0 ? "fell" : "grew"} by ${text(Math.abs(moved))}, to ${text(m.last)}`;
}

export function gpuTitle(mean: readonly Pt[], max: readonly Pt[], weights: readonly Pt[] | null, s: TimeSpan): string {
  const m = statsOf(mean), top = statsOf(max) ?? m, avg = meanOver(mean, weights) ?? m?.mean;
  if (!m || !top || avg == null) return "GPU";
  if (top.max < 5) return "The GPU had next to nothing to do";
  return `The GPU averaged ${pctText(avg)}, at most ${pctText(top.max)}, ${atText(top.maxAt, s)}`;
}

/** Which of the machine's charts a screen draws, in their order. The first says how a chart is used; with none, the screen owes a sentence. */
export type MachineChart = "cpu" | "memory" | "disk" | "gpu" | "cards" | "cardMemory";
export function chartsOf(doc: MachineHistory, on: (k: "cpu" | "memory" | "disk") => boolean): MachineChart[] {
  const any = (v: readonly (number | null)[]) => v.some((x) => x != null), cards = doc.cards.length > 0;
  return ([["cpu", on("cpu") && any(doc.cpu)], ["memory", on("memory") && any(doc.used)], ["disk", on("disk") && any(doc.diskFree)],
    ["gpu", on("cpu") && !cards && any(doc.gpu)], ["cards", on("cpu") && cards], ["cardMemory", on("memory") && cards]] as const).flatMap(([k, yes]) => (yes ? [k] : []));
}

export interface CardPts { label: string; pts: readonly Pt[] }
/** Short names; two of the same card are told apart by their place in the machine. */
export const cardLabels = (full: readonly string[]): string[] => full.map((x) => x.replace(/^NVIDIA (GeForce )?/i, "")).map((x, i, names) => (names.filter((y) => y === x).length > 1 ? `${x} (${i + 1})` : x));
/** "of 24 GB each", or each card's own. */
export const cardSizes = (labels: readonly string[], gb: readonly number[]): string => {
  const same = gb.every((x) => Math.abs(x - gb[0]!) < 0.1);
  return same ? `of ${gbWords(gb[0]!)}${gb.length > 1 ? " each" : ""}` : `of ${gb.map((x, i) => `${gbWords(x)} (${labels[i]!})`).join(" and ")}`;
};
const topCard = (cards: readonly CardPts[], by: "mean" | "max", weights: readonly Pt[] | null = null) => cards
  .flatMap((c) => { const m = statsOf(c.pts); return m ? [{ label: c.label, m: { ...m, mean: meanOver(c.pts, weights) ?? m.mean } }] : []; })
  .sort((a, b) => b.m[by] - a.m[by])[0];
export function cardsBusyTitle(cards: readonly CardPts[], weights: readonly Pt[] | null = null): string {
  const c = topCard(cards, "mean", weights);
  if (!c) return "Graphics cards";
  return cards.length > 1 ? `${c.label} worked most: ${pctText(c.m.mean)} on average` : `${c.label} averaged ${pctText(c.m.mean)}, at most ${pctText(c.m.max)}`;
}
export function cardsMemoryTitle(cards: readonly CardPts[], s: TimeSpan): string {
  const c = topCard(cards, "max");
  return c ? `${cards.length > 1 ? `${c.label}'s memory` : "Card memory"} peaked at ${gbWords(c.m.max)}, ${atText(c.m.maxAt, s)}` : "Card memory";
}

/** Which way is better is on every chart; the start page's chart of the same count says the same two lines. */
export const AGENTS_SUB = "Across: time. Up: sessions and subagents at work together; fewer leaves the desktop more room.";
export function agentsTitle(total: readonly Pt[], s: TimeSpan): string {
  const m = statsOf(total);
  if (!m) return "Agents at once";
  return m.max > 0 ? `At most ${m.max} agent${m.max === 1 ? "" : "s"} at once, ${atText(m.maxAt, s)}` : "No agent was at work";
}
/** The person's two marks, each only while the data comes near it: far over a quiet line it would press that line flat. */
export const marksNear = (marks: readonly number[], peak: number): number[] => marks.filter((m) => m > 0 && m <= peak * 1.5 + 3);

// ── this phone's own readings, for what no record holds ───────────────────

/** A series with its nulls already put in where nobody was watching (`cpuSeries` and its siblings), back on the clock. */
export function readingPts(ats: readonly number[], gapMs: number, series: readonly (number | null)[], scale = 1): Pt[] {
  const times: number[] = [];
  ats.forEach((at, i) => { const prev = ats[i - 1]; if (prev != null && at - prev > gapMs) times.push((prev + at) / 2); times.push(at); });
  return series.flatMap((v, i): Pt[] => { const t = times[i]; return t == null ? [] : [[t, v == null ? null : v * scale]]; });
}
/** What a legend says of a line's latest reading. `live`: the chart ends now; else the last one is only the last one shown. */
export function latestText(pts: readonly Pt[], live: boolean, fmt: (v: number) => string): string {
  const m = statsOf(pts);
  return m ? `${live ? "now" : "last"} ${fmt(m.last)}` : "no reading";
}
/** "now 62°C, between 55°C and 71°C": the latest reading with its lowest and highest. `ends`: only those two, where the latest already stands on a row above. */
export function restText(pts: readonly Pt[], fmt: (v: number) => string, ends = false): string {
  const m = statsOf(pts);
  if (!m) return "no reading";
  const steady = fmt(m.min) === fmt(m.max);
  if (ends) return steady ? "steady" : `${fmt(m.min)} to ${fmt(m.max)}`;
  return `now ${fmt(m.last)}, ${steady ? "steady" : `between ${fmt(m.min)} and ${fmt(m.max)}`}`;
}
/** Seconds up to three minutes, so a chart just opened does not say it runs from 21:50 to 21:50. */
export const lastText = (ms: number): string => (ms < 180_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : lengthText(ms));
/** The clock with its seconds, for a stretch of a few minutes. */
export const clockSec = (t: number): string => `${clockText(t)}:${String(new Date(t).getSeconds()).padStart(2, "0")}`;
/** "The CPU reached 71°C in the last 9 min" */
export const reached = (what: string, pts: readonly Pt[], fmt: (v: number) => string, s: TimeSpan): string => {
  const m = statsOf(pts);
  return m ? `${what} reached ${fmt(m.max)} in the last ${lastText(s.to - s.from)}` : what;
};
export interface LiveLine { key: string; label: string; series: readonly (number | null)[]; scale?: number }
/** Fans that turn alike are one line: drawn apart, one hides the other. Alike is within 2% at every reading. */
export function fansAsDrawn(fans: readonly LiveLine[]): readonly LiveLine[] {
  const at = (i: number) => fans.map((f) => f.series[i] ?? null);
  const alike = fans.length > 1 && fans[0]!.series.every((_, i) => {
    const v = at(i), known = v.filter((x): x is number => x !== null);
    return !known.length || (known.length === v.length && Math.max(...known) - Math.min(...known) <= 0.02 * Math.max(...known));
  });
  if (!alike) return fans;
  return [{ key: "fans", label: fans.length === 2 ? "both fans" : `all ${fans.length} fans`, series: fans[0]!.series.map((_, i) => { const v = at(i); return v[0] === null ? null : v.reduce<number>((n, x) => n + x!, 0) / v.length; }) }];
}
export const peakTop = (all: readonly (readonly Pt[])[], whole = false): number => niceTop(Math.max(0, ...all.map((p) => statsOf(p)?.max ?? 0)), whole);
