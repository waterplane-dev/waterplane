/**
 * What the session view says over and under its charts: a headline that names what HAPPENED, and
 * the facts beside it. Pure, node-tested, and one wording for the phone and VS Code.
 *
 * Its own slice, imported directly (see `cplotSession.ts`).
 */
import {
  addTotals, cacheHitPct, fmtCount, fmtUsd, sampleTotals, tokenTotal, zeroTotals, TOKEN_KINDS,
  type ContextSample, type CostBreakdown, type TokenKind, type TokenTotals,
} from "@waterplane/shared";
import { fmtAxisTime, fmtTokens } from "../kit/chart/chartFmt.ts";
import { lengthText } from "../kit/chart/time/timeWords.ts";
import type { TimeSpan } from "../kit/chart/time/timeGeom.ts";
import { fmtReading } from "./cplotAxis.ts";
import { modelLabel } from "./cplotModels.ts";
import { breakParts, zoomWords, type Drop, type LimitStretch, type SessionAxis, type SessionNumbers } from "./cplotSession.ts";
import { unknownModels, type SpendLines } from "./cplotSessionSpend.ts";

/** "at 15:32", and "on 24 Dec 15:32" once the axis runs over days. */
export const atTime = (t: number, span: number): string => `${span < 36 * 3_600_000 ? "at" : "on"} ${fmtAxisTime(t, span)}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** An amount in a row of a chart: under a cent is only that. */
export const cents = (n: number): string => (n > 0 && n < 0.01 ? "<$0.01" : fmtUsd(n));
export const pctWord = (tok: number, windowTok: number): string => {
  const p = (tok / windowTok) * 100;
  return p > 0 && p < 1 ? "under 1%" : `${Math.round(p)}%`;
};

// ── the total ─────────────────────────────────────────────────────────────

export function spendHeadline(l: SpendLines, truncated: boolean, span: number, agents = 0): string {
  const sum = l.unit === "usd" ? fmtUsd(l.allEnd) : `${fmtCount(l.allEnd)} tokens`;
  // A log read part-way starts its line part-way up, so where its half lies is not known.
  if (truncated) return `At least ${sum} so far`;
  const h = l.half, them = l.unit === "usd" ? "it" : "them";
  if (!h) {
    // No time can be named; what most of the money went to can.
    const theirs = l.allEnd - l.mainEnd;
    return agents > 0 && theirs > 0 ? `${sum} so far, ${l.unit === "usd" ? cents(theirs) : fmtCount(theirs)} of ${them} in ${plural(agents, "subagent")}` : `${sum} so far`;
  }
  const when = `${h.about ? "about " : ""}${fmtAxisTime(h.t, span)}`;
  // One step can take it far past the half: then little was spent since, and "by" is the true word.
  return `${sum} so far, ${h.share > 0.6 ? `${Math.min(99, Math.round(h.share * 100))}% of ${them} by` : `half of ${them} since`} ${when}`;
}

/** The dashed line in one sentence: how far off it can be. Null where the line is drawn as sure. */
export function guessLine(doc: SessionNumbers, l: SpendLines): string | null {
  if (!l.guess) return null;
  const missing = l.off == null ? unknownModels(doc) : [];
  return missing.length ? `Dashed is an estimate, and only its end is exact: this app has no price for ${missing.map(modelLabel).join(" and ")}.`
    : `Dashed is an estimate, at most ${fmtUsd(l.off ?? 0)} too high or too low; the end is exact.`;
}
/** Why the way there is not exact, for the fold. */
function offWhy(l: SpendLines): string {
  if (!l.off) return l.off === 0 ? "The end of each line is exact." : "";
  const why = l.all ? "what a subagent cost is known as one sum, not request by request" : "which requests ran in fast mode is not known";
  return `The end of the line is exact. On the way there it is off by at most ${fmtUsd(l.off)}: ${why}.`;
}

/** The tokens behind the dollars, the subagents' part, and fast mode's. Null when the headline said it all. */
export function spendFactsLine(doc: SessionNumbers, l: SpendLines): string | null {
  const out: string[] = [];
  const usd = l.unit === "usd", agents = doc.agentTok ?? 0;
  const all = Math.max(doc.usageTok ?? 0, l.unit === "tok" ? l.allEnd : 0) || (doc.samples[doc.samples.length - 1]?.used ?? 0) + agents;
  if (usd) out.push(agents > 0 ? `${fmtCount(all)} tokens in all, ${fmtCount(agents)} of them in subagents.` : `${fmtCount(all)} tokens in all.`);
  if (doc.fastTok) out.push(`Fast mode ran ${fmtCount(doc.fastTok)} of them${doc.fastUsd && usd ? `, for ${fmtUsd(doc.fastUsd)}` : ""}.`);
  return out.length ? out.join(" ") : null;
}

/** How the line gets its shape, for the fold. `models` is how many ran in this conversation itself. */
export function spreadNote(doc: SessionNumbers, l: SpendLines): string {
  const models = new Set(doc.samples.map((s) => s.model)).size;
  const out = ["Every request's input, cache reads, cache writes and output, added up as the conversation went. It only rises: a compaction empties the window, never the bill."];
  if (l.unit === "usd") {
    out.push("Every request is priced on the model that ran it.", offWhy(l));
    if (models > 1 && l.off != null) out.push(`${models} models ran here, and each stretch is drawn at the price of the model that ran it.`);
    if (l.all) out.push("The subagents' dollars are spread over the tokens they had used by then, never less than the finished ones had cost.");
  }
  if (doc.fastTok) out.push("Fast mode bills at twice the standard rate; tokens on a model with no known fast rate are left unpriced.");
  out.push("A floor: a subagent's log that is not on this desktop cannot be added.");
  return out.filter(Boolean).join(" ");
}

// ── what it went to ───────────────────────────────────────────────────────

/** The session's four kinds, its subagents in it: tokens, and dollars under the same keys where they were priced. */
export interface KindMix { tok: TokenTotals; usd: TokenTotals | null }
export function kindMix(doc: SessionNumbers): KindMix | null {
  if (!doc.split) return null;
  const tok = addTotals(addTotals(zeroTotals(), doc.split), doc.agentSplit ?? {});
  if (tokenTotal(tok) <= 0) return null;
  const add = (c: CostBreakdown | undefined): Partial<TokenTotals> => c ? { input: c.input, output: c.output, cacheRead: c.cacheRead, cacheWrite: c.cacheWrite } : {};
  const usd = doc.cost ? addTotals(addTotals(zeroTotals(), add(doc.cost)), add(doc.agentCost)) : null;
  return { tok, usd: usd && tokenTotal(usd) > 0 ? usd : null };
}

// closed: `TOKEN_KINDS` is this build's own list, never a wire word
const KIND_WERE: Record<TokenKind, string> = {
  input: "New input was", output: "Output was", cacheRead: "Cache reads were", cacheWrite: "Cache writes were",
};
export function mixHeadline(m: KindMix): string {
  const bag = m.usd ?? m.tok;
  const top = TOKEN_KINDS.reduce((a, b) => (bag[b.id] > bag[a.id] ? b : a)).id;
  const share = Math.round((bag[top] / tokenTotal(bag)) * 100);
  return m.usd ? `${KIND_WERE[top]} the dearest part: ${share}%` : `${KIND_WERE[top]} ${share}% of the tokens`;
}
export function mixSub(m: KindMix, agents: boolean): string {
  const whole = m.usd ? `What the ${fmtUsd(tokenTotal(m.usd))} went to` : `What the ${fmtCount(tokenTotal(m.tok))} tokens were`;
  return `${whole}${agents ? ", subagents included" : ""}.`;
}
/** A kind's share of what the bar is of: the headline's own measure. */
export function mixShare(m: KindMix, id: TokenKind): string {
  const bag = m.usd ?? m.tok, share = (bag[id] / tokenTotal(bag)) * 100;
  return `${share > 0 && share < 0.1 ? "<0.1" : share.toFixed(share < 10 ? 1 : 0)}%`;
}
/** The fold's own line: the fact, and the question it raises. */
export function cacheQuestion(m: KindMix): string | null {
  const share = cacheHitPct(m.tok);
  return share == null ? null : `${Math.round(share)}% of everything sent in came from the cache. Is that good?`;
}

// ── the window ────────────────────────────────────────────────────────────

/** The highest reading, when the headline is the one to say it: nothing was compacted, and it is well over the last. */
export function headlinePeak(samples: readonly ContextSample[], drops: readonly Drop[]): ContextSample | null {
  const last = samples[samples.length - 1];
  if (!last || drops.length) return null;
  const peak = samples.reduce((m, s) => (s.tok > m.tok ? s : m), last);
  // It can fall without a compaction (a rewind, a cleared tool result); a hair's breadth is not a peak.
  return peak.tok > last.tok * 1.15 ? peak : null;
}

export function windowHeadline(samples: readonly ContextSample[], drops: readonly Drop[], windowTok: number | null, span: number, truncated = false): string {
  const last = samples[samples.length - 1];
  if (!last) return "No reading yet";
  const size = (tok: number) => (windowTok ? pctWord(tok, windowTok) : `${fmtTokens(tok)} tokens`);
  const newest = drops[drops.length - 1], after = newest && newest.t > last.t ? newest : null;
  if (after && after.post == null) return `Context ${windowTok ? "was" : "held"} ${size(last.tok)}${windowTok ? " full" : ""} before it was compacted, ${atTime(after.t, span)}. No request has measured it since`;
  const tok = after?.post ?? last.tok, now = windowTok ? `Context is ${size(tok)} full` : `Context holds ${size(tok)}`;
  // Of a log read part-way, only that part can be spoken for.
  if (newest) {
    const n = drops.length, times = n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
    return `${now}. It was compacted ${truncated ? "at least " : ""}${times}, ${n === 1 ? "" : "last "}${atTime(newest.t, span)}`;
  }
  const peak = headlinePeak(samples, drops);
  if (peak) return `${now}. It peaked at ${size(peak.tok)}, ${atTime(peak.t, span)}${truncated ? ", in the part that was read" : ""}`;
  return truncated ? `${now}, with no compaction in the part that was read` : `${now}, and was never compacted`;
}

/** The one limit line: where it is set to compact, else where it last did. In the axis' own unit. */
export function limitLine(doc: Pick<SessionNumbers, "autoCompactSet" | "autoCompactTok" | "windowTok">): { v: number; text: string } | null {
  const set = doc.autoCompactSet?.tokens ?? null, v = set ?? doc.autoCompactTok ?? null;
  return v == null ? null : { v, text: `${set != null ? "set to compact at" : "last compacted at"} ${sizeWord(v, doc.windowTok)}` };
}
const sizeWord = (tok: number, windowTok: number | null) => (windowTok ? pctWord(tok, windowTok) : fmtTokens(tok));

/** The window's measured marks, for its fold: where a compaction last fired, and the highest reading. */
export function windowMarks(doc: Pick<SessionNumbers, "autoCompactSet" | "autoCompactTok" | "windowTok">, peak: number): string {
  const seen = doc.autoCompactTok, size = (v: number) => (doc.windowTok ? `${pctWord(v, doc.windowTok)} (${fmtTokens(v)})` : fmtTokens(v));
  return [
    seen != null && `A compaction last fired by itself at ${size(seen)}: a measurement, not a setting${doc.autoCompactSet?.tokens == null ? ", and the dotted line" : ""}.`,
    `The highest reading was ${size(peak)}.`,
  ].filter(Boolean).join(" ");
}

/** What the thin upright lines leave out. A reset that is still ahead is a wait, never a silence. */
export function breaksLine(ax: Pick<SessionAxis, "breaks" | "last" | "span">): string | null {
  const parts = ax.breaks.map((b) => breakParts(b, ax.last));
  const quiet = parts.flatMap((p) => (p.quiet ? [p.quiet.to - p.quiet.from] : [])), wait = parts.find((p) => p.wait)?.wait;
  const out: string[] = [];
  if (quiet.length) out.push(quiet.length === 1 ? `A pause of ${lengthText(quiet[0]!)}` : `${quiet.length} pauses, the longest ${lengthText(Math.max(...quiet))}`);
  if (wait) out.push(`${out.length ? "the" : "The"} wait of ${lengthText(wait.to - wait.from)} for the usage limit to reset ${atTime(wait.to, ax.span)}`);
  const n = ax.breaks.length;
  return n ? `${out.join(", and ")}${n > 1 && quiet.length > 1 && !wait ? "," : ""} ${n > 1 || out.length > 1 ? "are" : "is"} shortened to ${n > 1 ? "thin upright lines" : "a thin upright line"}.` : null;
}

/** The limits met before the first request: off the axis, so said. */
export function earlyLimits(stops: readonly LimitStretch[], start: number): string | null {
  const early = stops.filter((l) => l.from < start), l = early[early.length - 1];
  if (!l) return null;
  const days = zoomWords({ from: l.from, to: start }, start), at = (t: number) => fmtAxisTime(t, days);
  const what = `${l.event.weekly ? "weekly " : ""}usage limit`, when = l.to > l.from ? `from ${at(l.from)} to ${at(l.to)}` : atTime(l.from, days);
  return `Before the first request the ${what} stood in the way${early.length > 1 ? ` ${early.length} times, last` : ""} ${when}.`;
}

export const windowSub = (windowTok: number | null, pct: number | null): string => windowTok
  ? `Across: time. Up: share of the ${fmtTokens(windowTok)} window, drawn to ${pct}%; lower is cheaper.`
  : "Across: time. Up: tokens in the window, whose size is not known here; lower is cheaper.";

/** What one reading was made of. Null where the desktop sends no kinds. */
export function windowSplit(s: ContextSample | undefined, span: number, latest: boolean): string | null {
  if (!s?.kinds) return null;
  return `${latest ? "The last request" : `The request ${atTime(s.t, span)}`} sent ${fmtTokens(s.tok)}: ${kindsText(s.kinds)}.`;
}
function kindsText(kinds: NonNullable<ContextSample["kinds"]>): string {
  const k = sampleTotals(kinds);
  return `${fmtTokens(k.cacheRead)} read from the cache, ${fmtTokens(k.cacheWrite)} written to it, ${fmtTokens(k.input)} new`;
}
/** A picked moment, whole and once: "18:49 · 24% · 240k: 238k read from the cache, …". `request` is what `standing` was measured by; `mark` is an event beside it. */
export function momentLine(at: number, standing: ContextSample | undefined, request: ContextSample | undefined, windowTok: number | null, span: number, mark?: string): string {
  const kinds = standing && request?.tok === standing.tok ? request.kinds : undefined;
  const line = [fmtAxisTime(at, span), standing ? fmtReading(standing.tok, windowTok) : "no reading yet"].join(" · ") + (kinds ? `: ${kindsText(kinds)}` : "");
  return mark ? `${line}. ${mark}` : line;
}
/** The stretch a zoom shows. */
export const zoomLine = (z: TimeSpan, now: number): string => `Showing ${fmtAxisTime(z.from, zoomWords(z, now))} to ${fmtAxisTime(z.to, zoomWords(z, now))}`;

// ── the skills ────────────────────────────────────────────────────────────

export function skillsHeadline(names: number, loads: number): string {
  return loads === names ? `${plural(names, "skill")} loaded, ${names === 1 ? "once" : "once each"}` : `${plural(names, "skill")} loaded, ${loads} times in all`;
}
