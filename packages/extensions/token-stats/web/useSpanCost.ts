/**
 * The span's own repos and conversations: the host's fold of it (`/api/costwindow`), or for a
 * calendar span past its 35 days the day rows' repo split summed. Called where this read always stood
 * in `TokenStatsBody` (hook ORDER is pinned in `tools/tokenstatspins.test.mjs`).
 */
import { useMemo } from "react";
import { type CostWindowDoc, rankRepos, repoRowAsGroup, type TokenDay, type TokenStatsDoc } from "@waterplane/shared";
import { ledgers } from "@waterplane/sdk";
import { useRemoteResource } from "@waterplane/kit";
import { COST_WINDOW_DAYS, foldRepoDays } from "./span.ts";
import { docFor, scopeSpan, type weekSpan } from "./weekBands.ts";
import { type WindowCut } from "./usageCut.ts";
import { useRescan } from "./useRescan.ts";

export function useSpanCost({ doc, active, wk, calDays, range, days, weekDoc, weekRead, online, fresh }: {
  doc: TokenStatsDoc | null;
  active: WindowCut | null;
  wk: ReturnType<typeof weekSpan>;
  calDays: number | null;
  range: { from: number; to: number } | null;
  days: TokenDay[];
  weekDoc: CostWindowDoc | null;
  weekRead: ReturnType<typeof useRemoteResource<CostWindowDoc>>;
  online: boolean;
  fresh: number;
}) {
  // The span's repos and conversations: an hour bucket and a day row have none, so the host folds
  // the span (`/api/costwindow`). The live week IS the week card's document ("week"); any other
  // live cut or a calendar span up to the host's 35 days is its own read, keyed to stay put. A
  // longer calendar span sums the day rows' repo split (`foldRepoDays`); an older host's days
  // carry none, and the card says so (`reposRefusal`).
  const liveSS = scopeSpan(active, wk);
  const calSS = !active && calDays != null && calDays <= COST_WINDOW_DAYS && range
    ? { from: range.from, toHour: Infinity, key: `${range.from}:d${calDays}` }
    : null;
  const ss = liveSS ?? calSS;
  const ssOwn = ss && ss !== "week" ? ss : null;
  const scopeRead = useRemoteResource<CostWindowDoc>(
    `costwindow:${ssOwn?.key ?? "none"}`,
    () => ledgers.costWindow(ssOwn!.from, Math.min(ssOwn!.toHour, Date.now()), fresh > 0),
    { enabled: !!ssOwn, offline: !online, cache: { shape: 1 } },
  );
  useRescan(fresh, scopeRead.reload);
  const scopeDoc = ss === "week" ? weekDoc : docFor(scopeRead.data, ssOwn?.from ?? null);
  const scopeRes = ss === "week" ? weekRead : scopeRead;
  const longCal = !active && calDays != null && calDays > COST_WINDOW_DAYS;
  const dayRepos = useMemo(() => (longCal ? foldRepoDays(days, doc?.repos ?? []) : null), [longCal, days, doc]);
  const scopeRepos = useMemo(
    () => (longCal ? dayRepos : scopeDoc ? rankRepos(scopeDoc.convos, scopeDoc.rest).map(repoRowAsGroup) : null),
    [longCal, dayRepos, scopeDoc],
  );
  const reposRefusal = longCal && !dayRepos
    ? `This desktop’s scan has no per-day repo split yet, so ${calDays} days has none — the next re-scan on an updated desktop adds it. 30 days and all time have one now.`
    : null;
  return { ss, scopeDoc, scopeRes, scopeRepos, reposRefusal };
}
