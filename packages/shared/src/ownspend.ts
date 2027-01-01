/**
 * The host's own AI calls, cut to a span and folded by feature. Pure: one cut feeds the total, the
 * rows and the sentence. A call with no price is counted and never read as free.
 */
import { windowStartHour } from "./costwindow.js";
import type { OwnSpendRow } from "./wire/ownspend.js";

const LABELS: Record<string, string> = {
  tabname: "Tab names",
  name: "Backlog titles",
  commit: "Commit messages",
  explain: "Explain changes",
  skills: "Skill suggestions",
  assess: "Assessments",
  review: "Checks of finished work",
  probe: "Lookup probe",
  routewords: "Start page words",
  promptroute: "Where a prompt should go (removed)",
  summary: "Live session summary (removed)",
  smartpick: "Smart pick (removed)",
  oracle: "Oracle (removed)",
  ocr: "Highlighter reader (removed)",
  "plugin:simple": "Simple mode (removed)",
};

/** A feature's name for a person. An unknown plugin is named by its id. */
export function ownFeatureLabel(key: string): string {
  const known = LABELS[key];
  if (known) return known;
  const id = key.replace(/^plugin:/, "").replace(/[-_]+/g, " ").trim();
  return id ? id[0]!.toUpperCase() + id.slice(1) : "Other";
}

export interface OwnFeatureSpend {
  key: string;
  label: string;
  calls: number;
  tokens: number;
  usd: number;
  unpriced: number;
  est: number;
  /** Dollars per priced call; null when none is priced. */
  perCall: number | null;
}

export interface OwnSpendCut { features: OwnFeatureSpend[]; calls: number; tokens: number; usd: number; unpriced: number; est: number }

/** The rows of `[from, to)` by feature, dearest first. A null span is everything. */
export function ownSpendCut(rows: readonly OwnSpendRow[], span: { from: number; to: number } | null): OwnSpendCut {
  const lo = span ? windowStartHour(span.from) : -Infinity, hi = span ? windowStartHour(span.to) : Infinity;
  const by = new Map<string, OwnFeatureSpend>();
  const all: OwnSpendCut = { features: [], calls: 0, tokens: 0, usd: 0, unpriced: 0, est: 0 };
  for (const r of rows) {
    if (r.t < lo || r.t >= hi) continue;
    let f = by.get(r.f);
    if (!f) by.set(r.f, f = { key: r.f, label: ownFeatureLabel(r.f), calls: 0, tokens: 0, usd: 0, unpriced: 0, est: 0, perCall: null });
    const tokens = r.inTok + r.outTok + r.cacheRead + r.cacheWrite;
    for (const s of [f, all]) { s.calls += r.calls; s.tokens += tokens; s.usd += r.usd; s.unpriced += r.unpriced ?? 0; s.est += r.est ?? 0; }
  }
  for (const f of by.values()) if (f.calls > f.unpriced) f.perCall = f.usd / (f.calls - f.unpriced);
  all.features = [...by.values()].sort((a, b) => b.usd - a.usd || b.tokens - a.tokens || a.key.localeCompare(b.key));
  return all;
}
