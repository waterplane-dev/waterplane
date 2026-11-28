/**
 * The health index on the phone: the launcher chip's words and the sheet
 * section's geometry and sentences, pure (`healthIndexWords.test.mjs`).
 *
 * `shared/healthindex.ts` is the one layer that takes a side (a reading past
 * its fixed good value costs points) and owns the arithmetic, the cap, the
 * alerts and the called move. Nothing here
 * computes an index, a move or a percentile: it rounds what the wire carries,
 * turns it into pixels, and words it. Absent stays absent — `healthIndex`
 * missing from a RepoTarget draws NO chip, never `Health 0`.
 */
import type { HealthEntry, HealthIndexPoint, HealthOwnScore, RepoHealthIndex } from "@waterplane/shared";
import { healthHeadlineWords, wordOf } from "@waterplane/shared";

/** The baskets in the order the index names them, with the plain names the phone shows. */
export const HEALTH_ENTRY_ORDER: readonly HealthEntry[] = [
  "size", "retouch", "hatches", "context", "untested",
  "dups", "deadExports", "cycles", "cochange", "fixAfterChange", "testsWithCode",
];
export const HEALTH_ENTRY_NAME: Record<HealthEntry, string> = {
  size: "File length",
  retouch: "Re-touched files",
  hatches: "Escape hatches",
  context: "CLAUDE.md + skills",
  untested: "Untested modules",
  dups: "Duplicate code",
  deadExports: "Dead exports",
  cycles: "Import cycles",
  cochange: "Files changed together",
  fixAfterChange: "Fixes after a change",
  testsWithCode: "Tests changed with code",
};

/**
 * Which plotted series each basket is drawn as — the engine's `ENTRY_OF_SERIES`
 * (`tools/repohealth/plot.mjs`), the tiles a repo's disable or override is
 * written on. `context` is two series and the index reads their sum.
 */
export const HEALTH_ENTRY_OF_SERIES: Readonly<Record<string, HealthEntry>> = {
  "size.p95": "size",
  "retouch.rate": "retouch",
  "hatches.perKloc": "hatches",
  "context.claudeMdChars": "context",
  "context.descChars": "context",
  "untested.count": "untested",
};

/**
 * The fixed good values the score is read against — `shared/healthindex.ts`'s
 * `HEALTH_GOOD`, restated so this file carries no value import (a test pins
 * them equal). At or under its good value an entry scores 100.
 */
export const HEALTH_GOOD_WORDS: Record<HealthEntry, string> = {
  size: "the average line in a file under 500 lines and the longest file under 1,000",
  retouch: "under 15% of recent file edits reworking the edit before",
  hatches: "under 2 unexplained escape hatches per 1,000 lines",
  context: "CLAUDE.md + skill descriptions under the repo's warn line (16,000 characters by default)",
  untested: "under 20% of source files with no test reaching them",
  dups: "under 0.25 near-duplicate block pairs per 1,000 lines",
  deadExports: "under 1.5 exports per 1,000 lines that no other file uses",
  cycles: "under 1% of the import graph's files in an import cycle",
  cochange: "a change to one of the busiest files changing under 5 other files beside it",
  fixAfterChange: "under 10% of recent source commits fixing what a commit in the week before changed",
  testsWithCode: "at least 50% of recent source commits also changing a test",
};

/**
 * What each basket COUNTS, what kind of number it is, and what it cannot see —
 * one clause each, for the agent the index prompts hand a repo to. Without it
 * an agent rediscovers by digging that `hatches` is a density (the count can
 * rise while it falls) and that `context` never sees a skill's body. Every
 * claim is the engine's (`tools/repohealth/metrics/*.mjs`) and the index's
 * (`shared/healthindex.ts`'s `healthEntryValues`); change them together.
 */
export const HEALTH_ENTRY_MEASURE: Record<HealthEntry, string> = {
  size: "a blend of two levels, in lines, over the source files (tests excluded): the line-weighted mean file length (the length of the file the average line lives in, which one giant file drags up) and the longest file; the two scores are blended geometrically, and each can raise an alert by itself",
  retouch: "a rate over the last 14 days: the share of source-file edits that REWORK the previous edit of that file — change or remove lines it added, under 48 hours (or 2 commits) after it; an edit that only adds lines near the last one (an append to a registry) is reported apart and never counted — it reads the latest fortnight's work, not the tree",
  hatches: "a density: UNEXPLAINED escape hatches per 1,000 source lines — casts, lint and type-check disables that carry no reason on the line or in a comment directly above; the explained ones and TODO/FIXME marks are reported apart and never counted, and the count can rise while the density falls if the code grows faster",
  context: "an absolute size: the characters always loaded — CLAUDE.md plus every skill's description; skill bodies, loaded on demand, are not counted",
  untested: "a share: source modules no test imports (directly or through another module) or names by path, over all source files — imported is not covered, it says nothing about which branches ran",
  dups: "a density: pairs of near-identical code blocks per 1,000 lines of the code a parser read — a language with no parser here is neither counted nor in the denominator",
  deadExports: "a density: exported names no other file (tests included) mentions, per 1,000 source lines — a name reached without being written (a string, a framework hook) can be listed, so it is a list to check, never to delete blind",
  cycles: "a share: files that sit in an import cycle, over the files the import graph read; only load-time imports count",
  cochange: "a median over the last 14 days: for each of the busiest files, how many other files in its own group changed in the same commit, and the middle of those — it reads the latest fortnight's work, not the tree",
  fixAfterChange: "a rate over the last 28 days: the share of source commits whose subject says fix or revert and that touch files another commit changed in the 7 days before — a message heuristic: a repo that never writes \"fix\" reads 0",
  testsWithCode: "a rate over the last 28 days, where MORE is the good direction: the share of source-touching commits that also change a test file; batch and merge commits are not counted",
};

/** A signed whole number with a real minus sign (`shared/healthindex.ts`'s `signedPoints`, restated so this file carries no value import). */
export function signedWhole(n: number): string {
  const r = Math.round(n);
  if (r === 0) return "±0";
  return r < 0 ? `−${-r}` : `+${r}`;
}

export interface HealthChipView {
  /** `Health 97`. */
  label: string;
  /** The whole-number size of this week's change, no sign (the arrow carries it); null = no change to state. */
  delta: string | null;
  /** Which arrow glyph; null where there is no delta to state. */
  arrow: "up" | "down" | "flat" | null;
  /** `severe` = an entry under the severe line, `warn` = one under the warn line or a called drop, `calm` = a called rise, null = none. */
  tone: "severe" | "warn" | "calm" | null;
  /** Long-press words. */
  title: string;
}

/**
 * When a measured week was, against the week it is now: `this week` only when
 * `week` IS the current ISO week (`currentWeek`, the caller's `isoWeekOf(today)`)
 * — a week with no commits has no point, so the latest one can be months old.
 * Absent `currentWeek` names the week: never a `this week` nobody checked.
 * `shared/healthindex.ts`'s `healthWeekWhen`, restated (no value imports here).
 */
export function weekWhenWords(week: string, currentWeek?: string | null): string {
  return currentWeek && week === currentWeek ? "this week" : `in the week of ${week}`;
}

/**
 * The chip title's coverage and gate clause, in shared's words
 * (`healthHeadlineWords`): the coverage line and any failing gate. Empty where
 * the host sent no coverage (an older host says nothing about it).
 */
function headlineClause(hi: RepoHealthIndex): string {
  if (!hi.coverage || typeof hi.mean !== "number") return "";
  const w = healthHeadlineWords({ value: hi.value, mean: hi.mean, cappedBy: hi.cappedBy ?? null, capKind: hi.capKind, coverage: hi.coverage });
  const failing = hi.coverage.gates.filter((g) => g.state === "fail").map((g) => g.text);
  return [w.coverage, ...failing].filter(Boolean).map((s) => ` ${s}`).join("");
}

/** The launcher chip, or null where the host sent no index. */
export function healthChip(hi: RepoHealthIndex | null | undefined, repoName: string, currentWeek?: string | null): HealthChipView | null {
  if (!hi || typeof hi.value !== "number" || !Number.isFinite(hi.value)) return null;
  const value = Math.round(hi.value);
  const d = hi.deltaWeek;
  const hasDelta = typeof d === "number" && Number.isFinite(d);
  const r = hasDelta ? Math.round(d) : 0;
  // A week delta that rounds to 0 states nothing: a drop arrow beside "0" would
  // contradict it (the arrow of a called month move is the title's to say).
  const arrow = !hasDelta || r === 0 ? null : r < 0 ? "down" : "up";
  // `alert` is optional on the wire (a host from before the absolute score
  // never sends it): absent says nothing, never "no alert".
  // A failing gate is the repo's own alert: at least a warn, said in the title.
  const gateFails = !!hi.coverage?.gates.some((g) => g.state === "fail");
  const tone = hi.alert === "severe" ? "severe" : hi.alert === "warn" || gateFails || hi.move === "drop" ? "warn" : hi.move === "rise" ? "calm" : null;
  const when = weekWhenWords(hi.week, currentWeek);
  const called = hi.move === "drop"
    ? " The latest week's move is unusual for this repo's own past: it slipped."
    : hi.move === "rise" ? " The latest week's move is unusual for this repo's own past: it rose." : "";
  return {
    label: `Health ${value}`,
    delta: hasDelta && r !== 0 ? String(Math.abs(r)) : null,
    arrow,
    tone,
    title:
      `${repoName}: health index ${value}${hasDelta ? ` (${signedWhole(d)} ${when})` : ""}` +
      `${when === "this week" || !hasDelta ? `, week of ${hi.week}` : ""}. ` +
      `A score out of 100 against fixed good values for ${HEALTH_ENTRY_ORDER.length} readings of the repo, held within 30 of its worst one.` +
      `${headlineClause(hi)}${hi.alertText ? ` ${hi.alertText}.` : ""}${called} Tap to open the readings.`,
  };
}

/** What the repo did to the basket on a week: the entries it disabled, and the ones it overrode. */
export interface IndexBasket {
  disabled?: readonly HealthEntry[];
  overridden?: readonly HealthEntry[];
  /** The repo's own readings with a target that count in the score (`healthOwnCount`). */
  ownCount?: number;
}

/** `A`, `A and B`, `A, B and C`. */
function listWords(xs: readonly string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/**
 * Which readings the index is built from, when the repo changed the basket —
 * "built from 4 of waterplane's 5 readings; Untested modules is disabled here"
 * — or null when it is the engine's readings as they are. One sentence for the
 * section caption and the prompts' head, so the two cannot count differently.
 */
export function indexBasketWords(basket: IndexBasket | null | undefined, product: string): string | null {
  const dis = HEALTH_ENTRY_ORDER.filter((e) => basket?.disabled?.includes(e));
  const ov = HEALTH_ENTRY_ORDER.filter((e) => basket?.overridden?.includes(e) && !dis.includes(e));
  if (!dis.length && !ov.length) return null;
  const n = HEALTH_ENTRY_ORDER.length - dis.length;
  const parts = [`Built from ${n} of ${product}'s ${HEALTH_ENTRY_ORDER.length} readings`];
  if (dis.length) parts.push(`${listWords(dis.map((e) => wordOf(HEALTH_ENTRY_NAME, e, e)))} ${dis.length === 1 ? "is" : "are"} disabled here`);
  if (ov.length) parts.push(`${listWords(ov.map((e) => wordOf(HEALTH_ENTRY_NAME, e, e)))} ${ov.length === 1 ? "reads" : "read"} this repo's own version`);
  return `${parts.join("; ")}.`;
}

/** The sentence under the section: what the score is read against, whose
 *  readings it is built from (`product` is `BRAND.displayName`, passed in so
 *  this module stays free of value imports) and what the second line is.
 *  With the repo's disables or overrides on the latest week it says which
 *  readings it is built from, and drops the claim that it compares across
 *  repos as it stands. `firstWeek` is the first scored week. */
export function indexExplainWords(firstWeek: string, product: string, basket?: IndexBasket | null): string {
  const changed = indexBasketWords(basket, product);
  const good = HEALTH_ENTRY_ORDER.map((e) => wordOf(HEALTH_GOOD_WORDS, e, e)).join("; ");
  const read = `A score out of 100 for ${product}'s ${HEALTH_ENTRY_ORDER.length} readings against fixed good values: ${good}. At a good value an entry scores 100, and it halves as the reading doubles past it (tests changed with code: as the share halves under it). The score is the average of the entries' scores, and it stays within 30 of its worst entry, so one reading on fire cannot hide behind the quiet ones. It also never exceeds the share of the readings that could be measured, because a reading nobody could read counts for nothing, never for 100. The repo's own readings count only where the repo declares it: one with a target is scored against that target the same way and joins the average, the worst-entry rule and the measured share; a failing gate holds the score under 50; any other stays out.`;
  const trend = `The second line is the trend: the score now against the first scored week, ${firstWeek}, and against last week.`;
  const own = ownComparableWords(basket?.ownCount ?? 0);
  if (!changed && !own) return `${read} ${trend} The good values are the same in every repo, so repos compare where the same readings could be measured; the card says where one could not.`;
  return `${read} ${changed ? `${changed} ` : ""}${own ? `${own} ` : ""}${trend} Beside another repo's score it compares like with like only on the readings both read the same way.`;
}

/**
 * Does this series come from a host that predates the absolute score? Its
 * points then carry a CHAINED value (baseline 100), not a score out of 100, and
 * lack `mean`/`scores`/`alerts` (the phone updates over the air, the desktop
 * does not). The test is the field, never a version: absent = that host did not say.
 */
export function olderHostSeries(points: ReadonlyArray<{ mean?: unknown }> | null | undefined): boolean {
  const last = points?.[points.length - 1];
  return !!last && typeof last.mean !== "number";
}

export const olderHostWords = (product: string): string => `This desktop runs an older ${product} — restart it to see the score.`;

/** What a week whose move is not compared means. */
export function gapWords(count: number): string {
  return count === 1
    ? "One week's move is not compared with the week before: the engine's or this repo's definition changed that week. Its score is still measured — put the line on it to read why."
    : `${count} weeks' moves are not compared with the week before: the engine's or this repo's definition changed in each. Their scores are still measured — put the line on one to read why.`;
}

/** Why a week's move is not compared, as the readout says it. */
export function carriedWords(gapReason: "prereg" | "central" | "coverage" | "nothing" | null | undefined): string {
  if (gapReason === "central") return "move not compared: this repo changed which readings it overrides or disables that week";
  if (gapReason === "coverage") return "move not compared: which dimensions could be measured, or which gates the repo declares, changed that week";
  if (gapReason === "prereg") return "move not compared: the engine's definitions changed that week";
  return "move not compared with the week before";
}

/** A link over weeks nobody measured (no commits): null for an ordinary week. */
export function linkSpanWords(spanDays: number | null | undefined): string | null {
  if (typeof spanDays !== "number" || !(spanDays > 7)) return null;
  return `one link over ${Math.round(spanDays / 7)} weeks with no measured week between`;
}

/** The latest week's move beside the big number, naming the week when it is not this one. */
export function weekChangeWords(delta: number | null, week?: string | null, currentWeek?: string | null): string {
  const when = week ? weekWhenWords(week, currentWeek) : "this week";
  if (delta === null || !Number.isFinite(delta)) return `no change to state ${when}`;
  return `${signedWhole(delta)} ${when}`;
}

/** `−5 since 2026-08-03`: the score now against the first scored week, named. */
export function sinceBaselineWords(index: number, firstIndex: number, firstWeek: string): string {
  return `${signedWhole(index - firstIndex)} since ${firstWeek}`;
}

/** `+18 vs week of 2026-06-22` — the week actually compared with, named; null = say nothing. */
export function indexVsWords(vs: { delta: number; then: { week: string } } | null | undefined): string | null {
  if (!vs || !Number.isFinite(vs.delta)) return null;
  return `${signedWhole(vs.delta)} vs week of ${vs.then.week}`;
}

const nfWhole = (n: number): string => Math.round(n).toLocaleString("en-US");

/** The tree's growth since the first scored week, so a move can be weighed against it; null without both readings. */
export function treeGrowthWords(
  base: { files: number; loc: number } | null | undefined,
  now: { files: number; loc: number } | null | undefined,
  baselineWeek: string,
): string | null {
  if (!base || !now || !(base.files > 0) || !(base.loc > 0)) return null;
  const pct = (a: number, b: number) => {
    const r = Math.round(((b - a) / a) * 100);
    return r === 0 ? "±0%" : r > 0 ? `+${r}%` : `−${-r}%`;
  };
  return `The tree: ${nfWhole(now.files)} source files and ${nfWhole(now.loc)} lines, against ${nfWhole(base.files)} and ${nfWhole(base.loc)} in the first scored week ${baselineWeek} (${pct(base.files, now.files)} files, ${pct(base.loc, now.loc)} lines).`;
}

/* ── the line ────────────────────────────────────────────────────────────── */

export interface IndexLineGeom {
  /** SVG path data, one `M…L…` per unbroken run. */
  d: string;
  /** Links spanning more than one week (`spanDays > 7`: weeks with no row
   *  between), one `M…L…` each — drawn dashed, never as a measured week. */
  dashed: string;
  /** Runs of a single point (a gap week with no neighbour), drawn as dots. */
  dots: { x: number; y: number }[];
  /** Every point's pixel position, for the crosshair. */
  pts: { i: number; x: number; y: number }[];
  endX: number;
  endY: number;
  /** The fixed axis rules (0, 50, 100), top first, each with its y. */
  rules: { v: number; y: number }[];
  /** The data's own extremes, for the aria label only. */
  lo: number;
  hi: number;
  gaps: number;
}

/**
 * x = the week's position in the series (weeks with a row, not the calendar),
 * y a FIXED 0–100 axis, never fitted: a score against fixed good values means
 * the same height in every repo and every week. A `gap` week starts a new
 * run: its move is not compared, so no line joins it to the week before.
 */
export function indexLineGeom(
  points: readonly (Pick<HealthIndexPoint, "index" | "gap"> & { spanDays?: number | null })[],
  w: number,
  h: number,
): IndexLineGeom | null {
  const n = points.length;
  if (n < 1 || !(w > 0) || !(h > 0)) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    if (!Number.isFinite(p.index)) return null;
    if (p.index < lo) lo = p.index;
    if (p.index > hi) hi = p.index;
  }
  const px = (i: number) => (n === 1 ? w : (i / (n - 1)) * w);
  const py = (v: number) => (h - 0.5) - (Math.max(0, Math.min(100, v)) / 100) * (h - 1);
  const runs: string[] = [];
  const dashed: string[] = [];
  const dots: { x: number; y: number }[] = [];
  const pts: { i: number; x: number; y: number }[] = points.map((p, i) => ({ i, x: px(i), y: py(p.index) }));
  // How point i is joined to i-1: not at all (a carried week, or the first),
  // dashed (a link over weeks with no row), or solid.
  const dashIn = points.map((p, i) => i > 0 && !p.gap && typeof p.spanDays === "number" && p.spanDays > 7);
  const solidIn = points.map((p, i) => i > 0 && !p.gap && !dashIn[i]);
  let gaps = 0;
  let run: number[] = [];
  const flush = () => {
    if (run.length > 1) runs.push(`M${run.flatMap((k) => { const q = pts[k]; return q ? [`${q.x.toFixed(1)},${q.y.toFixed(1)}`] : []; }).join("L")}`);
    else if (run.length === 1) {
      // A lone point is a dot only when no dash reaches it either: on a dashed
      // link it is already on the line.
      const k = run[0];
      const q = k === undefined ? undefined : pts[k];
      if (k !== undefined && q && !dashIn[k] && !dashIn[k + 1]) dots.push({ x: q.x, y: q.y });
    }
    run = [];
  };
  for (let i = 0; i < n; i++) {
    if (points[i]?.gap) gaps++;
    if (!solidIn[i]) flush();
    const pPrev = pts[i - 1];
    const pCur = pts[i];
    if (dashIn[i] && pPrev && pCur) dashed.push(`M${pPrev.x.toFixed(1)},${pPrev.y.toFixed(1)}L${pCur.x.toFixed(1)},${pCur.y.toFixed(1)}`);
    run.push(i);
  }
  flush();
  const last = pts[pts.length - 1];
  if (!last) return null;
  return { d: runs.join(""), dashed: dashed.join(""), dots, pts, endX: last.x, endY: last.y, rules: [100, 50, 0].map((v) => ({ v, y: py(v) })), lo, hi, gaps };
}

/**
 * The area under the index line, closed to the floor (the 0 rule), one closed
 * shape per solid run of two or more points — for either geometry
 * (`indexLineGeom`, `indexCommitGeom`). A dashed link and a lone dot get no
 * fill: the wash is under measured runs only. Empty string with nothing to fill.
 */
export function areaD(g: Pick<IndexLineGeom, "d" | "rules">): string {
  const floor = g.rules.find((r) => r.v === 0)?.y;
  if (!g.d || typeof floor !== "number") return "";
  const fy = floor.toFixed(1);
  return g.d
    .split("M")
    .filter(Boolean)
    .map((run) => {
      const pairs = run.split("L");
      const firstX = (pairs[0] ?? "").split(",")[0];
      const lastX = (pairs[pairs.length - 1] ?? "").split(",")[0];
      return `M${firstX},${fy}L${run}L${lastX},${fy}Z`;
    })
    .join("");
}

/* ── commits mode ────────────────────────────────────────────────────────── */

/**
 * One scored commit as the commit-mode chart reads it — the structural part of
 * `shared/healthindex.ts`'s `HealthCommitPoint` this module needs, declared
 * locally so the words compile against any shared that has the series.
 */
export interface CommitPt {
  sha7: string;
  day: string;
  week: string;
  index: number;
  gap: boolean;
}

export interface IndexCommitGeom extends IndexLineGeom {
  /** A faint rule at the first point of each ISO week, the first week skipped
   *  (its left edge is the frame). */
  weekRules: { x: number; week: string }[];
  /** Day labels at reading positions — first, middle, last (fewer when there
   *  are fewer points) — so the middle label is the middle COMMIT, not the
   *  middle of the span. */
  ticks: { x: number; day: string; anchor: "start" | "middle" | "end" }[];
}

/**
 * The index over commits: the same fixed 0–100 y and the same x rule as
 * `indexLineGeom` (position in the series, `i / (n − 1) · w`), so the two modes
 * read on one frame. A `gap` point (the engine's or the repo's definition
 * changed there) starts a new run. No dashed links: a commit series has no
 * weeks-with-no-row to bridge, only points that are or are not comparable.
 */
export function indexCommitGeom(points: readonly CommitPt[], w: number, h: number): IndexCommitGeom | null {
  const base = indexLineGeom(points.map((p) => ({ index: p.index, gap: p.gap })), w, h);
  if (!base) return null;
  const weekRules: { x: number; week: string }[] = [];
  for (let i = 1; i < points.length; i++) {
    const cur = points[i];
    const prv = points[i - 1];
    const bp = base.pts[i];
    if (cur && prv && bp && cur.week !== prv.week) weekRules.push({ x: bp.x, week: cur.week });
  }
  const n = points.length;
  const at = n === 1 ? [0] : n === 2 ? [0, 1] : [0, Math.floor((n - 1) / 2), n - 1];
  const ticks = at.flatMap((i, k) => {
    const bp = base.pts[i];
    const pt = points[i];
    if (!bp || !pt) return [];
    return [{
      x: bp.x,
      day: pt.day,
      anchor: (n === 1 ? "end" : k === 0 ? "start" : k === at.length - 1 ? "end" : "middle") as "start" | "middle" | "end",
    }];
  });
  return { ...base, weekRules, ticks };
}

/* ── the region's words for the x axis and the readout ───────────────────── */

/** Which x the region draws: one point per ISO week, or one per commit. */
export type HealthAxisMode = "weeks" | "commits";

/**
 * The readout's head for the picked point: `Week of 2026-09-28: 46` or
 * `Commit a1b2c3d, 2026-09-28: 46`. The caller appends the rest (a carried
 * move, the spend clause) after it.
 */
export function indexReadoutWords(
  mode: HealthAxisMode,
  at: { week: string; index: number; sha7?: string; day?: string },
): string {
  const v = Math.round(at.index);
  if (mode === "commits" && at.sha7) return `Commit ${at.sha7}, ${at.day ?? at.week}: ${v}`;
  return `Week of ${at.week}: ${v}`;
}

/** Said whenever the commit series was thinned to fit: `142 of 1,526 commits drawn`. Null when nothing was left out. */
export function thinnedWords(kept: number, total: number): string | null {
  if (!(total > kept)) return null;
  return `${nfWhole(kept)} of ${nfWhole(total)} commits drawn`;
}

/** The sticky jump bar's chip labels, by section key. */
export const NAV_LABELS = {
  score: "Score",
  own: "Own",
  longest: "Longest",
  tiles: "Tiles",
  weight: "Weight",
  size: "Size",
  table: "Table",
} as const;
export type HealthNavKey = keyof typeof NAV_LABELS;

/** The region's one drag instruction, above every chart it applies to. */
export const SCRUB_HINT = "Drag across a chart to read a value.";

/** What the x-axis choice means, for its `Explain` and the caption naming the mode. */
export function axisModeWords(mode: HealthAxisMode): string {
  return mode === "weeks"
    ? "weeks: one point per week, its last reading"
    : "commits: one point per scored commit, a faint rule where a new week starts; the tiles and stacks draw one point per day, its last commit";
}

/** An older desktop sends no commit series: the chip is not offered, and this says why. */
export const commitsAbsentWords = (product: string): string =>
  `This desktop runs an older ${product}, which sends the health index per week only — restart it to read it per commit.`;

/** The contribution bars exist per week only; in commits mode one open line says so. */
export function barsWeeksOnlyWords(week: string): string {
  return `What moved the score is counted per week, so the bars show the week of ${week} in either mode.`;
}

/* ── the bars ────────────────────────────────────────────────────────────── */

export interface ContribBar {
  /** An entry, or `own:<key>` for the repo's own targeted reading. */
  key: string;
  name: string;
  /** Log points; positive = the index rose because of this reading. */
  value: number;
  /** Left edge and width in px; the bar grows from `zeroX`. */
  x: number;
  w: number;
  side: "up" | "down" | "none";
  words: string;
}

/**
 * Diverging bars on ONE scale (the largest magnitude takes the half-width), in
 * the index's fixed order. An entry with no contribution this week is absent,
 * not a zero bar.
 */
export function contributionBars(
  contributions: Partial<Record<HealthEntry, number>>,
  width: number,
  own: readonly HealthOwnScore[] = [],
): { zeroX: number; bars: ContribBar[] } {
  const zeroX = width / 2;
  // The repo's own targeted readings after waterplane's, on the SAME scale: one chart, one ruler.
  const present: { key: string; name: string; value: number }[] = [
    ...HEALTH_ENTRY_ORDER.filter((k) => typeof contributions[k] === "number" && Number.isFinite(contributions[k]))
      .map((k) => ({ key: k as string, name: wordOf(HEALTH_ENTRY_NAME, k, k), value: contributions[k] as number })),
    ...own.filter((o) => typeof o.contribution === "number" && Number.isFinite(o.contribution))
      .map((o) => ({ key: o.id as string, name: ownEntryName(o.name), value: o.contribution as number })),
  ];
  let max = 0;
  for (const p of present) max = Math.max(max, Math.abs(p.value));
  const half = Math.max(0, width / 2 - 1);
  const bars = present.map(({ key, name, value }): ContribBar => {
    const len = max > 0 ? (Math.abs(value) / max) * half : 0;
    const side = Math.round(value * 10) === 0 ? "none" : value > 0 ? "up" : "down";
    return {
      key, name, value,
      x: value >= 0 ? zeroX : zeroX - len, w: len, side,
      words: `${name} ${signedTenths(value)}`,
    };
  });
  return { zeroX, bars };
}

/** How the breakdown names one of the repo's own targeted readings: as the repo's, never as one of waterplane's. */
export function ownEntryName(name: string): string {
  return `${name} (the repo's own)`;
}

/**
 * The one line under the score when the repo's own readings count in it. Null
 * where none do — a score built from waterplane's readings alone needs no such
 * line. `n` counts every own reading with a target, measured or not: an
 * unmeasured one still moves the measured share.
 */
export function ownComparableWords(n: number): string | null {
  if (!(n > 0)) return null;
  return n === 1
    ? "This score counts one of the repo's own readings against the repo's own target, so it is not directly comparable with another repo's score."
    : `This score counts ${n} of the repo's own readings against the repo's own targets, so it is not directly comparable with another repo's score.`;
}

/** One decimal, real minus sign: `+1.4`, `−0.6`, `±0.0` (a bar of a point or two reads as 0 in whole numbers). */
export function signedTenths(n: number): string {
  const r = Math.round(n * 10) / 10;
  if (r === 0) return "±0.0";
  return r < 0 ? `−${(-r).toFixed(1)}` : `+${r.toFixed(1)}`;
}

export function barsCaptionWords(week: string): string {
  return `Each reading's score in the week of ${week}, out of 100, and what it added to the score that week, in points. A bar to the right pushed the score up (that reading shrank); a bar to the left pulled it down (that reading grew).`;
}

/**
 * The trend, the second line under the headline: `−5 since 2026-08-03, ±0
 * this week`. The first scored week is named; a lone week has no trend to
 * state (null). "This week" only where the latest point IS the current week.
 */
export function trendWords(
  index: number,
  first: { index: number; week: string },
  isFirst: boolean,
  delta: number | null,
  week?: string | null,
  currentWeek?: string | null,
): string | null {
  if (isFirst) return null;
  return `${sinceBaselineWords(index, first.index, first.week)}, ${weekChangeWords(delta, week, currentWeek)}`;
}

/** The ask under the bars: names the week it sends, because the line can be on
 *  any one of them — and `this week` only when that week IS the current one. */
export function indexAskLabel(week: string, thisWeek: boolean): string {
  return thisWeek ? "ask what moved it this week" : `ask what moved it in the week of ${week}`;
}

/** The second ask: the whole line, not one week — read, then propose backlog rows. */
export const INDEX_TREND_ASK_LABEL = "assess and propose improvements";

/** The third: a run that changes the design, with the index named as not its target. */
export const INDEX_QUALITY_RUN_LABEL = "start a design-quality run";
