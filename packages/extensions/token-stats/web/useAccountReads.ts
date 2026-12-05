/**
 * The reads under the Token usage screen that follow the live account, not the span: both live
 * windows' cuts, the past-window grids, the kept `/usage` readings, the week since its reset and the
 * dollar period. One hook, called where those reads always stood in `TokenStatsBody` — hook ORDER is
 * behaviour (`tools/tokenstatspins.test.mjs` pins it, here and in the body).
 */
import { useMemo } from "react";
import {
  type BillingProfile, type CostWindowDoc, hasScrapedWindows, type PeriodState, periodStates, type TokenStatsDoc,
  type TokenWindowsDoc, type UsageBudget, type UsageHistoryDoc, type UsageInfo, windowStartHour,
} from "@waterplane/shared";
import { ledgers, periodReadSpan, primaryUsdPeriod } from "@waterplane/sdk";
import { useRemoteResource } from "@waterplane/kit";
import { type CutRefusal, LIVE_WINDOWS, type LiveWindowId, windowCut, windowGrids, type WindowCut, windowSpecs } from "./usageCut.ts";
import { FETCH_HOURS } from "./constants.ts";
import { docFor, weekSpan } from "./weekBands.ts";
import { useRescan } from "./useRescan.ts";

export interface AccountReadsIn {
  doc: TokenStatsDoc | null;
  usage: UsageInfo | null | undefined;
  usageHistory: UsageHistoryDoc | null | undefined;
  spend: { profile: BillingProfile | null; budget: UsageBudget | null; periods: PeriodState[] | null } | undefined;
  liveWindows: boolean;
  online: boolean;
  fresh: number;
}

export function useAccountReads({ doc, usage, usageHistory, spend, liveWindows, online, fresh }: AccountReadsIn) {
  /**
   * Both live windows, cut out of the hour buckets — or the reason each cannot
   * be. Computed once here and handed BOTH to the limit rows (which print the
   * figure) and to the scope chips (which take the cut), so the number on the
   * control and the view it opens are one call to `windowCut`.
   *
   * `Date.now()` is read INSIDE, once, so the rollover test compares both
   * windows against one instant. The deps are the two things that can move it:
   * a rescan and a fresh `/usage` scrape.
   */
  const cuts = useMemo(() => new Map<LiveWindowId, WindowCut | CutRefusal>(
    LIVE_WINDOWS.map((w) => [w.id, windowCut(w, doc, usage ?? null, Date.now())]),
  ), [doc, usage]);
  /**
   * The cut on screen, or null. A chip whose window stopped being answerable
   * under it — a rescrape that rolled over, a rescan against a host with no
   * hours — falls back to all-time rather than painting an empty readout that
   * cannot be left, exactly as `view` does for a source that went away.
   */
  /**
   * The grids of PAST windows, folded by the host.
   *
   * A second read, and the reason is in `usageCut.ts`: the document carries a
   * bounded fortnight of hour buckets, so this side can cut the window running
   * now and nothing older, while the host keeps every hour it ever saw. The
   * grid goes UP (the anchors are the scraped reset instants, the lengths are
   * `LIVE_WINDOWS`') so the two windows' semantics stay in one place.
   *
   * Re-read when a scrape moves an anchor — a rolled-over window is a different
   * grid, not the same one shifted — and skipped entirely with no anchors or a
   * dead socket, where it could only time out.
   */
  const specs = useMemo(() => windowSpecs(usage ?? null), [usage]);
  const hist = useRemoteResource<TokenWindowsDoc>(
    `tokenwindows:${specs.map((sp) => `${sp.id}@${sp.anchor}`).join(",")}`,
    () => ledgers.tokenWindows(specs),
    { enabled: specs.length > 0, offline: !online, cache: { shape: 1 } },
  );
  useRescan(doc?.scannedAt ?? 0, hist.reload); // a new scan re-reads; it no longer moves the cache key
  // The kept `/usage` readings: one read for the limit charts AND the week card's calibration
  // (two reads of one log are two instants drawn as one). Re-read when a new scrape lands.
  const usageRead = useRemoteResource<UsageHistoryDoc>(
    "usagelog:history",
    () => ledgers.usageLog(FETCH_HOURS),
    { enabled: !usageHistory, offline: !online, cache: { shape: 1 } },
  );
  useRescan(usage?.checkedAt ?? 0, usageRead.reload); // a new scrape re-reads; the key stays one row
  const history = usageHistory ?? usageRead.data;
  // The week since its reset, folded by the host (`/api/costwindow`) — the week card, the
  // calibration and, under the live week, the Totals box's repo split all read this one document.
  const wk = weekSpan(usage, Date.now());
  const weekRead = useRemoteResource<CostWindowDoc>(
    `weekcost:${wk?.key ?? "none"}`,
    () => ledgers.costWindow(wk!.from, Date.now(), fresh > 0),
    { enabled: !!wk, offline: !online, cache: { shape: 1 } },
  );
  useRescan(fresh, weekRead.reload);
  const weekDoc = docFor(weekRead.data, wk?.from ?? null);
  // An account with no weekly window (API key, Bedrock, Vertex) has no week to explain and no limit
  // bars to draw; its screen leads with the dollar period instead. Any host with a dollar period
  // configured gets that card too, beside the week's.
  const scraped = liveWindows && hasScrapedWindows(spend?.profile);
  const periodNow = Date.now();
  const periodState: PeriodState | null = useMemo(() => {
    if (!liveWindows) return null;
    const configured = primaryUsdPeriod(spend?.periods, spend?.budget);
    if (configured || scraped) return configured;
    // Nothing configured on such an account: the calendar month, so the card has an answer before
    // the person has set anything up (no cap, and no chip — the chip needs a measured period).
    return periodStates([{ id: "month", kind: "calendar", unit: "usd", cycle: "month", anchorDay: 1, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" }], periodNow)[0] ?? null;
  }, [liveWindows, spend?.periods, spend?.budget, scraped, Math.floor(periodNow / 60_000)]); // eslint-disable-line react-hooks/exhaustive-deps -- the minute is the fact; `periodNow` is rebuilt each render
  const periodSpan = periodState ? periodReadSpan(periodState, periodNow) : null;
  const periodFrom = periodSpan && "from" in periodSpan ? windowStartHour(periodSpan.from) : null;
  const periodRead = useRemoteResource<CostWindowDoc>(
    `periodcost:${periodState?.period.id ?? "none"}:${periodFrom ?? "none"}`,
    () => ledgers.costWindow(periodFrom!, Date.now(), fresh > 0),
    { enabled: periodFrom != null, offline: !online, cache: { shape: 1 } },
  );
  useRescan(fresh, periodRead.reload);
  const periodDoc = docFor(periodRead.data, periodFrom);
  /** One grid per window kind, by id — absent for a host too old to know the
   *  route, which leaves the screen exactly as it was before this existed. */
  const grids = useMemo(() => windowGrids(hist.data), [hist.data]);
  return { cuts, hist, history, wk, weekRead, weekDoc, scraped, periodNow, periodState, periodSpan, periodRead, periodDoc, grids };
}
