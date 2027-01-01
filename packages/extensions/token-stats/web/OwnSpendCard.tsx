/** What the app's own AI features cost in the span on screen: one bar per feature, dearest first. */
import { BRAND, fmtShare, ownSpendCut, type OwnSpendDoc } from "@waterplane/shared";
import { ChartCard } from "@waterplane/kit";
import { ownRowSub, ownRowValue, ownSpendTitle } from "./ownSpendWords.ts";

export function OwnSpendCard({ own, range }: { own: OwnSpendDoc; range: { from: number; to: number } | null }) {
  if (!own.rows.length && !own.filling) return null;
  const cut = ownSpendCut(own.rows, range);
  const top = cut.features[0]?.usd ?? 0;
  return (
    <ChartCard title={ownSpendTitle(cut)} sub={cut.features.length ? "One bar per feature. Longer is dearer, in dollars at list prices." : undefined}>
      <div className="ts-bars">
        {cut.features.map((f) => (
          <div key={f.key}>
            <div className="ts-barhead">
              <span className="ts-barlabel">{f.label}</span>
              <span className="ts-barval">{ownRowValue(f)}{cut.usd > 0 && f.usd > 0 && <em>{fmtShare(f.usd / cut.usd)}</em>}</span>
            </div>
            <div className="ts-bartrack"><span className="ts-barfill" style={{ width: `${top > 0 ? Math.max(1, (f.usd / top) * 100) : 0}%` }} /></div>
            <div className="ts-barsub">{ownRowSub(f)}</div>
          </div>
        ))}
      </div>
      {own.filling && <div className="empty ts-caveat">Older calls are still being read from the logs. Open this again in a minute.</div>}
      {cut.est > 0 && <div className="empty ts-caveat">≈ marks a figure with calls from a record that does not say what was cached. Those are priced as if all of it was newly cached, so they may have cost a little less.</div>}
      <details className="hint-more ctx-method">
        <summary>what is counted here</summary>
        <p>
          The calls {BRAND.displayName} makes to an online AI model for its own features, not your sessions. Calls that leave a
          conversation log, such as tab names and assessments, are also in the totals above; the others are only here.
          Calls to a model running on this desktop cost nothing and are not counted.
        </p>
      </details>
    </ChartCard>
  );
}
