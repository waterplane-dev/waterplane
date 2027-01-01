/**
 * Cost per request, over time and by repo — the all-sessions screen's
 * "a request costs n% less than the week before" drawn as a line, with the
 * repos that make it up listed underneath.
 *
 * The numbers are `perRequest.ts`'s (pure, tested); this file only paints.
 * Two rules from there that show up here as sentences: a stretch with too few
 * requests is a CUT in the line, never a join, and requests no list price
 * covered are left out of the division and said to be.
 */
import { useMemo, useState } from "react";
import { addLocalDays, fmtCount, fmtUsd, type TokenStatsDoc, chartDayText } from "@waterplane/shared";
import { ChartCard, DAY_MS, niceTop, SERIES, SLOT, stretchWords, TimeChart, type TimeSpan } from "@waterplane/kit";
import { PICK_HINT } from "./constants.ts";
import { bucketText, fromToTitle, perRequestTitle } from "./chartWords.ts";
import {
  clipRuns, hasRepoDays, PER_REQ_DAYS, PER_REQ_MIN, priceLines, repoPerRequest, reqDays, rollingPerRequest, unpricedIn,
  type ReqPoint,
} from "./perRequest.ts";

const REPO_LINE = SLOT[1] ?? SERIES;
/** Repo rows listed before *show all*. */
const REPO_ROWS = 8;

function dayMs(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y ?? NaN, (m || 1) - 1, d || 1).getTime();
}

const fmtDate = (t: number) => chartDayText(t);

/** The section body. `from`/`to` are the Over-time box's window as day keys. */
export function PerRequestSection({ doc, from, to, table, compare = false }: {
  doc: TokenStatsDoc;
  from: string;
  to: string;
  /** The repo table compares `[from, to]` with the equally long run of days before it, instead of
   *  the last 7 days against the 7 before — the token sheet's span filter reaching it. */
  compare?: boolean;
  /** The values half: the line as rows instead of pixels. */
  table: boolean;
}) {
  const [repo, setRepo] = useState<string | null>(null);
  const [allRepos, setAllRepos] = useState(false);
  /** Kept with the start of the span it was made in: another span opens whole. */
  const [zoomed, setZoomed] = useState<{ lo: number; z: TimeSpan } | null>(null);
  const ok = useMemo(() => hasRepoDays(doc.days), [doc]);
  // Two weeks at least: a price made of seven days is read against the seven before, so a shorter span shows those too.
  const hi = dayMs(to), lo = Math.min(dayMs(from), addLocalDays(hi, -14));
  const wider = lo < dayMs(from);

  const allRows = useMemo(() => reqDays(doc.days), [doc]);
  // Rolled over the WHOLE record and clipped afterwards, so the line entering
  // the window's left edge carries the real week before it.
  const rolled = useMemo(() => rollingPerRequest(allRows), [allRows]);
  const all = useMemo(() => clipRuns(rolled, lo, hi), [rolled, lo, hi]);
  const mine = useMemo(
    () => (repo ? clipRuns(rollingPerRequest(reqDays(doc.days, repo)), lo, hi) : []),
    [doc, repo, lo, hi],
  );
  const repos = useMemo(() => repoPerRequest(doc.days, doc.repos, Date.now(), undefined, compare ? { from, to } : undefined), [doc, compare, from, to]);
  const unpriced = useMemo(() => unpricedIn(allRows, from, to), [allRows, from, to]);
  // The dearest few first; the rest behind one tap, and a drawn repo is never
  // the one row hidden.
  const shown = allRepos ? repos.rows : repos.rows.filter((r, i) => i < REPO_ROWS || r.key === repo);
  const zoom = zoomed?.lo === lo && !table ? zoomed.z : null;
  const repoLabel = repo ? repos.rows.find((r) => r.key === repo)?.label ?? repo : null;

  if (!ok) {
    return <div className="empty ctx-note">The host has not split its days by repo yet — this appears after it is restarted on a version that does.</div>;
  }

  return (
    <>
    {/* The week before the span's last point may lie outside the span, so the headline reads the whole record. */}
    <ChartCard title={zoom ? fromToTitle(all.flat(), zoom, fmtUsd, "a request", "No price", stretchWords(zoom)) : (all.length > 0 && perRequestTitle(clipRuns(rolled, 0, hi).flat())) || "What a request cost"}
      sub={`Across: ${zoom ? stretchWords(zoom) : "days"}. Up: dollars per request at list prices, lower is cheaper. Each point is the ${PER_REQ_DAYS} days up to it.${wider ? " Two weeks are drawn, so the week before is on it." : ""}`}>
      {all.length === 0
        ? <div className="empty ts-caveat">No stretch in this window had {PER_REQ_MIN} priced requests in {PER_REQ_DAYS} days, so there is no price per request to draw.</div>
        : table ? <PerRequestTable runs={all} /> : <>
          <PerRequestChart zoom={zoom} onZoom={(z) => setZoomed(z && { lo, z })} all={all} mine={mine} repoLabel={repoLabel} lo={lo} hi={hi} />
          {all.length > 1 && <div className="empty ts-caveat">The line stops where {PER_REQ_DAYS} days held fewer than {PER_REQ_MIN} priced requests.</div>}
        </>}
      {unpriced > 0 && (
        <div className="empty ts-caveat">
          {fmtCount(unpriced)} requests in this window ran on a model with no list price and are left out of the division.
        </div>
      )}
      <details className="hint-more ctx-method">
        <summary>why dollars over requests, and not a mean</summary>
        <p>
          The week’s dollars over the week’s requests: a mean of daily prices would let three dear requests weigh as much as
          three hundred cheap ones. A request is one call to the model, a subagent’s included. The line moves when
          conversations get longer, when a dearer model takes over, or when the cache goes cold between prompts.
        </p>
      </details>
    </ChartCard>

    <ChartCard title="Cost per request, by repo" sub={compare ? "This span against as many days before it. Lower is cheaper." : `The last ${PER_REQ_DAYS} days against the ${PER_REQ_DAYS} before. Lower is cheaper.`}>
      {repos.rows.length === 0
        ? <div className="empty ctx-note">No repo has {PER_REQ_MIN} priced requests on record yet.</div>
        : <>
          <div className="empty ts-caveat">
            {repo
              ? <>Drawing <b>{repoLabel}</b> on the chart above. Pick it again to take it off.</>
              : <>Pick a repo to draw its line beside the total.</>}
          </div>
          <div className="ts-perreq">
            <div className="ts-perreq-row ts-perreq-head">
              <span>repo</span><span>{compare ? "span" : "7 days"}</span><span>{compare ? "before" : "7 before"}</span><span>change</span><span>all time</span>
            </div>
            {shown.map((r) => (
              <button key={r.key} type="button"
                className={`ts-perreq-row${repo === r.key ? " on" : ""}`}
                onClick={() => setRepo(repo === r.key ? null : r.key)}>
                <span className="ts-perreq-name">{r.label}</span>
                <span>{r.cur != null ? fmtUsd(r.cur) : "–"}</span>
                <span>{r.prev != null ? fmtUsd(r.prev) : "–"}</span>
                <span>{r.change != null ? `${r.change > 0 ? "+" : ""}${r.change}%` : ""}</span>
                <span>{r.all != null ? fmtUsd(r.all) : "–"}</span>
              </button>
            ))}
            {repos.rows.length > REPO_ROWS && (
              <button type="button" className="ts-perreq-more" onClick={() => setAllRepos(!allRepos)}>
                {allRepos ? `show the first ${REPO_ROWS}` : `show all ${repos.rows.length} (${shown.length} of ${repos.rows.length} listed)`}
              </button>
            )}
          </div>
          <div className="empty ts-caveat">
            A dash is a stretch with fewer than {PER_REQ_MIN} priced requests in that repo, too few to be a price.
            {repos.hidden > 0 && <> {fmtCount(repos.hidden)} more {repos.hidden === 1 ? "repo has" : "repos have"} never had that many and {repos.hidden === 1 ? "is" : "are"} not listed.</>}
          </div>
        </>}
    </ChartCard>
    </>
  );
}

function PerRequestChart({ all, mine, repoLabel, lo, hi, zoom, onZoom }: {
  zoom: TimeSpan | null;
  onZoom: (z: TimeSpan | null) => void;
  all: ReqPoint[][];
  mine: ReqPoint[][];
  repoLabel: string | null;
  lo: number;
  hi: number;
}) {
  const peak = Math.max(0, ...[...all, ...mine].flat().map((p) => p.v));
  const lines = priceLines(all, mine);
  const span = { from: lo, to: Math.max(hi, addLocalDays(lo, 1)) };
  return (
    <TimeChart hint={PICK_HINT} span={span} zoom={zoom} onZoom={onZoom} top={niceTop(peak, false)} fmt={fmtUsd} stepMs={DAY_MS} legend={!!repoLabel}
      series={[
        { key: "all", label: "all repos", color: SERIES, pts: lines.all },
        ...(repoLabel ? [{ key: "repo", label: repoLabel, color: REPO_LINE, pts: lines.mine }] : []),
      ]}
      moment={(t) => {
        const q = all.flat().find((p) => p.t === t);
        return `${PER_REQ_DAYS} days to ${bucketText(t, false)} · ${q ? `${fmtUsd(q.v)} over ${fmtCount(q.priced)} requests` : "too few requests for a price"}`;
      }}
      label="cost per request over time" />
  );
}

/** The values half: one row per day of the line, newest first. */
function PerRequestTable({ runs }: { runs: ReqPoint[][] }) {
  const rows = runs.flat().slice().reverse();
  if (!rows.length) return null;
  return (
    <div className="ts-perreq">
      <div className="ts-perreq-row ts-perreq-head ts-perreq-days">
        <span>{PER_REQ_DAYS} days to</span><span>per request</span><span>requests</span><span>cost</span>
      </div>
      {rows.map((r) => (
        <div key={r.day} className="ts-perreq-row ts-perreq-days">
          <span>{fmtDate(r.t)}</span><span>{fmtUsd(r.v)}</span><span>{fmtCount(r.priced)}</span><span>{fmtUsd(r.usd)}</span>
        </div>
      ))}
    </div>
  );
}
