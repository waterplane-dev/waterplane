/** The words of the "AI calls by feature" card. Pure; the cut is shared's `ownSpendCut`. */
import { BRAND, fmtCount, fmtShare, fmtUsd, type OwnFeatureSpend, type OwnSpendCut } from "@waterplane/shared";

const calls = (n: number) => `${fmtCount(n)} ${n === 1 ? "call" : "calls"}`;

/** The takeaway: what they cost together, and which one most of it was. */
export function ownSpendTitle(cut: OwnSpendCut): string {
  const top = cut.features[0];
  if (!top) return `${BRAND.displayName}’s own AI calls: none in this span`;
  if (!(cut.usd > 0)) return `${BRAND.displayName}’s own AI calls: ${fmtCount(cut.tokens)} tokens`;
  const lead = `${BRAND.displayName}’s own AI calls cost ${fmtUsd(cut.usd)}`;
  return cut.features.length > 1 ? `${lead}, ${fmtShare(top.usd / cut.usd)} of it for ${top.label}` : `${lead}, all of it for ${top.label}`;
}

/** A row's figure: dollars, or words where no call had a price. */
export function ownRowValue(f: OwnFeatureSpend): string {
  return f.perCall == null ? "no price" : `${f.est ? "≈ " : ""}${fmtUsd(f.usd)}`;
}

/** What the row's figure is made of. */
export function ownRowSub(f: OwnFeatureSpend): string {
  const parts = [calls(f.calls), `${fmtCount(f.tokens)} tokens`];
  if (f.perCall != null && f.calls > 1) parts.push(`${fmtUsd(f.perCall)} a call`);
  if (f.unpriced && f.perCall != null) parts.push(`${calls(f.unpriced)} without a price, not in the dollars`);
  return parts.join(" · ");
}
