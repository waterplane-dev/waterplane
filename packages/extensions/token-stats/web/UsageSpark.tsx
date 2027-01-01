/** One limit window's recent readings as a labelled chart under its bar. */
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type UsageHistoryDoc } from "@waterplane/shared";
import {
  burnRate, Button, ChartCard, Explain, HOUR_MS, type Pt, SERIES, stretchWords, TimeChart, type TimeSpan, until, usageMarksText, usageOutlook, usageSegments, usageSpan,
} from "@waterplane/kit";
import { fromToTitle, usageTitle } from "./chartWords.ts";
import { HISTORY_HOURS, PICK_HINT } from "./constants.ts";
import { resetWhen } from "./when.ts";

/**
 * One limit window's recent readings, under its bar.
 *
 * ── What this is not ────────────────────────────────────────────────────────
 *
 * It is not a feed. The host records the readings it happens to take
 * (`usagelog.ts`) — nothing on this screen causes a scrape for the sake of the
 * line — so the series is irregular, and everything here is built so that
 * cannot be mistaken for anything else: gaps are drawn as gaps, a window
 * rollover cuts the line rather than drawing a cliff, and a stretch with no
 * readings simply has no ink in it.
 *
 * ── The projection ──────────────────────────────────────────────────────────
 *
 * The one reading here somebody would plan around is "at this rate, how long
 * does this last", and `usageOutlook` answers it in whichever of the two units
 * the window has an answer in: a TIME when it fills before its reset, a LEVEL
 * ("on track for ~28%") when the reset comes first. The second half was silence
 * until it was not, which read as a projection that could not be made rather
 * than as the good news it is.
 *
 * It still follows this codebase's rule for every heuristic and degrades to
 * ABSENT: no rate without two readings ≥20 minutes apart inside the CURRENT
 * window, no projection when the rate is flat or falling, and none from a
 * reading whose reset has already passed. The instant, when there is one, is
 * written by `resetWhen` — never as a bare wall-clock time, because the weekly
 * window's projection lands days out.
 */
export function UsageSpark({ samples, which, reset, pct, everyMs, hours = HISTORY_HOURS, name, back = 0, onBack }: {
  samples: UsageHistoryDoc["samples"];
  which: "session" | "week";
  /** How far back the `session` lane looks. Another source's quota (a month, say) reads its
   *  readings on that lane over a longer stretch (`SourceWindows`). */
  hours?: number;
  /** The window's name for a screen reader, where it is not claude's five-hour or weekly one. */
  name?: string;
  reset: number | null;
  pct: number | null;
  everyMs: number;
  /** Whole weeks before the running one the WEEK chart shows (`usageSpan`). */
  back?: number;
  /** Steps the week chart; the stepper is drawn only where this is passed. */
  onBack?: (back: number) => void;
}) {
  const [zoom, setZoom] = useState<TimeSpan | null>(null);

  // A gap wider than three polls is a stretch nobody observed. Floored at 45
  // minutes so a host that is not polling at all (the ordinary case — polling
  // is only on when the auto-fire gate needs it) still draws a continuous line
  // across the few readings a person's own visits produced.
  const maxGap = Math.max(45 * 60_000, everyMs * 3);
  // The span is decided BEFORE the segments: the document carries a week, and
  // a reading off the left edge must not be the first point of a segment that
  // is drawn from outside the plot. Minute-rounded so the memo does not re-cut
  // on every render.
  const nowMin = Math.floor(Date.now() / 60_000) * 60_000;
  const stepped = which === "week" ? back : 0;
  const span = usageSpan(which, reset, nowMin, hours, stepped);
  // The running week reaches a minute past now (a reading can land mid-render);
  // a past week ends at its own edge, or it would borrow this week's readings.
  const upTo = stepped ? span.t1 : Math.max(span.t1, nowMin + 60_000);
  const inSpan = useMemo(
    () => samples.filter((r) => r.t >= span.t0 && r.t <= upTo),
    [samples, span.t0, upTo],
  );
  const segs = useMemo(() => usageSegments(inSpan, which, maxGap), [inSpan, which, maxGap]);
  // A rate and a projection describe the window still running — a past week
  // has neither, so both are absent there rather than read off an old line.
  const rate = useMemo(() => (stepped ? null : burnRate(segs)), [segs, stepped]);
  const out = stepped ? null : usageOutlook(pct, rate, reset, Date.now());

  // Prev/next week. Both ends are SENTENCES, never a dimmed arrow: older is
  // offered only while a kept reading lies before this span, newer only while
  // this is not the running week.
  const go = (n: number) => { setZoom(null); onBack?.(n); };
  const step = which === "week" && onBack
    ? (
      <div className="ts-wstep ts-wstep-chart">
        {samples[0] !== undefined && samples[0].t < span.t0
          ? <Button onClick={() => go(stepped + 1)} title="the week before this one">
              <ChevronLeft size={14} /> older
            </Button>
          : <span className="ts-wstep-end">no readings kept before this</span>}
        <span className="ts-wstep-at">
          {stepped === 0 ? "this week" : stepped === 1 ? "last week" : `${stepped} weeks back`}
        </span>
        {stepped > 0
          ? <Button onClick={() => go(stepped - 1)} title="the week after this one">
              newer <ChevronRight size={14} />
            </Button>
          : <span className="ts-wstep-end">the week running now</span>}
      </div>
    )
    : null;

  const pts = segs.flatMap((s) => s.pts);
  const lastPt = pts[pts.length - 1];
  if (pts.length < 2 || !lastPt) {
    // Absent, and said in words — an empty chart box reads as a broken chart.
    return (
      <>
        {step}
        <div className="ts-spark-none">
          {stepped
            ? inSpan.length
              ? "Only one reading kept in this week, so there is no line to draw."
              : "No readings kept in this week."
            : inSpan.length
              ? "Only one reading kept so far, so there is no line to draw yet."
              : "No earlier readings kept yet — the history fills in as the screen is read."}
        </div>
      </>
    );
  }

  const now = Date.now();
  const t1 = Math.max(span.t1, lastPt.t);
  const t0 = span.t0;
  const spanWords = stepped
    ? span.isWindow
      ? `The window from ${resetWhen(t0)} to ${resetWhen(span.t1)}`
      : `The 7 days to ${resetWhen(span.t1)}`
    : span.isWindow
    ? `This week’s window, since ${resetWhen(t0)}`
    : which === "week" ? "Last 7 days" : hours > 24 && hours % 24 === 0 ? `Last ${hours / 24} days` : `Last ${hours}h`;
  // The line is CUT at a gap and at a rollover: a null at the stretch's last reading, so near it that a pick inside the
  // gap still answers with a reading, the nearer one.
  const line = segs.flatMap((g, i): Pt[] => {
    const last = segs[i - 1]?.pts.at(-1);
    return [...(last ? [[last.t + 0.5, null] as const] : []), ...g.pts.map((p) => [p.t, p.v] as const)];
  });
  const current = segs[segs.length - 1]?.pts ?? [];
  const marks = usageMarksText(segs);
  return (
    <>
      {step}
      <ChartCard
        title={zoom ? fromToTitle(pts, zoom, (v) => `${v}%`, "used", "No reading", stretchWords(zoom)) : usageTitle({ out, back: stepped, peak: Math.max(...pts.map((p) => p.v)), rise: lastPt.v - (current[0]?.v ?? lastPt.v), since: current[0]?.t ?? lastPt.t })}
        sub={<>
          Across: {zoom ? stretchWords(zoom) : spanWords.charAt(0).toLowerCase() + spanWords.slice(1)}. Up: % of the limit used, lower leaves more. {zoom ? pts.filter((p) => p.t >= zoom.from && p.t <= zoom.to).length : pts.length} readings
          {!zoom && rate != null && <>, <b>+{rate.toFixed(rate < 10 ? 1 : 0)}% an hour</b> now</>}.
          {!zoom && out?.kind === "full" && <> That is in {until(out.at)}.</>}
        </>}>
        {/* Fixed 0 to 100, never fitted: a window 15% full and a full one would look the same on an axis cut to their own peak.
            A week that still runs is drawn to its reset, so where the line stops says how far through it you are. */}
        <TimeChart hint={PICK_HINT} span={{ from: t0, to: t1 }} zoom={zoom} onZoom={setZoom} top={100} h={110} stepMs={HOUR_MS} legend={false}
          fmt={(v) => `${v}%`} series={[{ key: "pct", label: "used", color: SERIES, pts: line }]}
          // In the window's first hours "now" would stand on the axis' own labels, and the end dot says where now is.
          marks={[...segs.flatMap((g) => (g.rolled && g.pts[0] ? [{ t: g.pts[0].t }] : [])), ...(t1 - now > 60_000 && now - t0 > (t1 - t0) / 8 ? [{ t: now, label: "now" }] : [])]}
          moment={(t) => {
            const p = pts.find((q) => Math.abs(q.t - t) < 1);
            return p ? `${resetWhen(p.t)} · ${p.v}% used${p.r ? ` · in the window that reset${p.r > now ? "s" : ""} ${resetWhen(p.r)}` : ""}` : resetWhen(t);
          }}
          label={`${name ?? (which === "session" ? "five-hour" : "weekly")} window, ${spanWords}, ${pts.length} readings`} />
        {marks && <div className="empty ts-caveat">{marks.lead}{marks.more && <> <Explain of="the dotted line" label="dotted line">{marks.more}</Explain></>}</div>}
      </ChartCard>
    </>
  );
}
