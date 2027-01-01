/** The one status line of a download. Pure (`statusLogic.test.mjs`): every answer is specific, and none says "tap". */
import type { PullRecord } from "../../pull.ts";
import { cleanedText } from "@waterplane/shared";
import { downloadStatus, pullGone } from "../../downloadState.ts";
import { fmtRate, fmtSize } from "../../format.ts";

/** Bytes stopped arriving this long ago while the stream is still held. */
const STALL_MS = 12_000;

/** Coarse on purpose: a to-the-second ETA off a mobile link is a lie told precisely. */
function fmtEta(sec: number): string {
  if (!isFinite(sec) || sec <= 0) return "";
  if (sec < 60) return `${Math.round(sec)}s`;
  if (sec < 3600) return `${Math.round(sec / 60)}m`;
  return `${(sec / 3600).toFixed(1)}h`;
}

export interface Progress { total: number; pct: number; stalled: boolean; retryIn: number }

export function progress(r: PullRecord, now: number): Progress {
  const total = r.item.size || r.received;
  return {
    total,
    pct: total > 0 ? Math.min(100, Math.floor((r.received / total) * 100)) : 0,
    stalled: r.state === "downloading" && !!r.lastProgressAt && now - r.lastProgressAt > STALL_MS,
    retryIn: r.nextRetryAt && r.nextRetryAt > now ? Math.ceil((r.nextRetryAt - now) / 1000) : 0,
  };
}

export function statusLine(r: PullRecord, now: number): string {
  const { received, rate } = r;
  const { total, pct, stalled, retryIn } = progress(r, now);
  const of = `${fmtSize(received)} of ${fmtSize(total)}`;
  if (r.state === "downloading") {
    if (stalled) return `stalled at ${pct}% · ${of} kept · retrying by itself`;
    const left = Math.max(0, total - received);
    return `${pct}% · ${of}` + (rate ? ` · ${fmtRate(rate)}` : "")
      + (rate && left > 0 ? ` · ${fmtEta(left / rate)} left` : "");
  }
  if (r.state === "paused") return `paused · ${of} kept`;
  if (r.state === "done") {
    if (r.evicted && r.cleanedAt) return `installed · ${cleanedText(r)}`;
    if (r.evicted) return "downloaded before · cleared to save space";
    // One vocabulary for "where is this file", shared with every download button (`downloadState.ts`).
    return downloadStatus(r).detail;
  }
  if (pullGone(r)) return "the desktop no longer has this file";
  if (r.state === "failed") return `stopped at ${pct}%` + (r.error ? ` · ${r.error}` : "");
  if (retryIn) return `retrying in ${retryIn}s` + (received > 0 ? ` · resumes at ${pct}%` : "");
  if (received > 0) return `waiting · ${of} already here (${pct}%)`;
  return `waiting to start · ${fmtSize(total)}`;
}
