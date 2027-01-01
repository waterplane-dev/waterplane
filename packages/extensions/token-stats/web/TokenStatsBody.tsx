/** Everything the screen draws, given a document: all of the sheet's state and derivations, the skeleton, and the contributed tabs. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Loader, RefreshCw, X } from "lucide-react";
import {
  clockText, coldStartText, type CostBreakdown, fmtCount, ptsCalibration, ptsText, tokenTotal, type TokenTotals, weekUsdPerPct,
  readingAfterResets, type LocalUsageDoc,
} from "@waterplane/shared";
import { HostSpendLine } from "./HostSpendLine.tsx";
import { OwnSpendCard } from "./OwnSpendCard.tsx";
import { cutTop, focusSpan } from "./tokenFocus.ts";
import { ScopeCard, ScopeTag } from "./TokenInsights.tsx";
import { cutFromHours, isCut, LIVE_WINDOWS, type LiveWindowId, seriesCut, youngWeek } from "./usageCut.ts";
import { ledgers, type LedgerViewParts, periodCap } from "@waterplane/sdk";
import { Empty, SheetHead, useBoxWidth, useOfflineGate, useRemoteResource, Button } from "@waterplane/kit";
import { type SourceId } from "./constants.ts";
import { dayKeyOf, daysCut, isLiveSpan, allTimeUndatedText, SPANS, type SpanSel } from "./span.ts";
import { PageBands } from "./pageBands.ts";
import { WeekCard } from "./WeekCard.tsx";
import { PeriodCard } from "./PeriodCard.tsx";
import { convoInWeek } from "./weekBands.ts";
import { type WindowScope } from "./WindowHeats.tsx";
import { LimitWindows } from "./LimitWindows.tsx";
import { useRescan } from "./useRescan.ts";
import { BackendLedgerView } from "./BackendLedgerView.tsx";
import { DayChart } from "./charts/DayChart.tsx";
import { claudeOnlyText, shownGuests } from "./guests.ts";
import { TotalsCard } from "./TotalsCard.tsx";
import { AllBackendsView } from "./AllBackendsView.tsx";
import { LocalRunnerView } from "./LocalRunnerView.tsx";
import { showRunnerTab } from "./localRunner.ts";
import { SourceWindows } from "./SourceWindows.tsx";
import { openedOnFor, openedTarget, READING_TAB, readingChips, readingForLedger } from "./sourceWords.ts";
import { allNoteText, splitLocal, splitNoteMore, splitNoteText } from "./localSplit.ts";
import { ALL_TAB, RUNNER_TAB } from "./constants.ts";
import { SourcePicker } from "./SourcePicker.tsx";
import { useAccountReads } from "./useAccountReads.ts";
import { useSpanSeries } from "./useSpanSeries.ts";
import { useSpanCost } from "./useSpanCost.ts";
import { useSpanWords } from "./useSpanWords.ts";
import { type SpendView, type TokenStatsBodyProps } from "./TokenStatsBodyProps.ts";
import { OverTimeCard } from "./OverTimeCard.tsx";

/** Re-exported so the sheet keeps importing it from here (`TokenStatsBodyProps.ts` defines it). */
export type { SpendView };

/** This sheet's own widgets, lent to every contributed tab (`LedgerViewParts`). */
const PARTS: LedgerViewParts = { DayChart, ScopeCard, ScopeTag };

/**
 * Everything the screen DRAWS, given a document.
 *
 * Split from the read for the ordinary reason and one specific one: this is the
 * half worth looking at during development, and a component whose data arrives
 * through an effect cannot be rendered to a static page and eyeballed. The
 * individual charts are exported for the same reason and only that one: a
 * static page runs no `ResizeObserver`, so the body measures a width of zero
 * and draws nothing, and each chart has to be handed a width directly. The
 * dataviz procedure ends with "render it and look at it", which is not a step
 * that can be skipped on a chart — three real bugs in this app's other chart
 * were found by exactly that and by nothing else.
 */
export function TokenStatsBody({ doc: rawDoc, res, guests = [], usage, spend, hostSpend, usageHistory, online = true, onRefreshUsage, onClose, onRescan, initialSpan = { id: "week", back: 0 }, initialSource = "claude", ledgerTabs = [], localLedgers = [], fresh = 0, nameOf, onExplain, isLive, canOpen, onOpenConvo, readings, openedOn = null, onClearOn, lead, ledgerLead, liveWindows = true, doors, afterOverTime, findingsLine, focus = null }: TokenStatsBodyProps) {
  /**
   * A document this screen cannot read is ABSENT, not half-drawn.
   *
   * `cost` and the per-day/per-group costs under it are threaded through the
   * hero, the tiles, the bars and the table, and every one of them reads
   * `.total` off an object it assumes is there. When it is not — a cached copy
   * written before the field existed, a host on an older build — the throw is
   * not confined to a chart: this sheet is in `PERSISTED_OVERLAYS`, so it is
   * restored on boot and the app does not start. `offlineCache` refuses such a
   * record now; this is the second lock, on the side the cache cannot see.
   *
   * Refusing it wholesale rather than guarding each read is deliberate: half a
   * cost screen is a screen quoting numbers whose provenance nobody can state.
   */
  const fullDoc = rawDoc && rawDoc.cost && rawDoc.subagentCost && rawDoc.unpriced
    && Array.isArray(rawDoc.hours) && Array.isArray(rawDoc.hourOfDay) && rawDoc.hourOfDay.length === 24
    && Array.isArray(rawDoc.days) && rawDoc.days.every((d) => !!d.cost)
    && Array.isArray(rawDoc.models) && rawDoc.models.every((g) => !!g.cost)
    && Array.isArray(rawDoc.repos) && rawDoc.repos.every((g) => !!g.cost)
    ? rawDoc : null;
  /**
   * Anthropic's models only, unless asked for all (`localSplit.ts`).
   *
   * claude-local writes an Ollama model's tokens into the SAME logs as Claude's,
   * so the uncut ledger counts `qwen3-coder` into a hero read as "what Claude
   * did". The default view cuts them out — they are on the claude-local tab,
   * drawn off the same buckets by the host — and says so with a way back to
   * every model. Not persisted: every open starts on the cut, like `source`.
   */
  const [allModels, setAllModels] = useState(false);
  const split = useMemo(() => (fullDoc ? splitLocal(fullDoc) : null), [fullDoc]);
  const cut = split && !("refused" in split) ? split : null;
  const doc = cut && !allModels ? cut.doc : fullDoc;
  // Every backend that writes into Claude's logs has the non-Anthropic models it owns on its own tab.
  const sharerTabs = ledgerTabs.filter((t) => t.id === "claude-local" || t.id === "claude-endpoint").map((t) => t.label);
  const localTab = sharerTabs.length ? sharerTabs.join(" or ") : null;

  const [table, setTable] = useState(false);
  const gate = useOfflineGate();
  /**
   * Which ledger is on screen.
   *
   * State, and **not** persisted anywhere: this sheet is mounted when it opens,
   * so every open starts on Claude. That is the same rule the filters here
   * follow — the choice is the tap, not a setting made days ago and shown
   * nowhere — and it matters more for a SOURCE than for a window: a screen
   * silently showing a different ledger than the one whose numbers you remember
   * is a screen you cannot trust at a glance.
   */
  // Reading-only sources (a quota with no ledger): one chip each, only while the reading exists.
  const chips = readingChips(readings, [...guests.map((g) => g.def.id), ...ledgerTabs.map((t) => t.id)]);
  // Where the tap that opened this sheet lands — a guest view, a ledger tab or a reading chip (`openedTarget`).
  // Pure and re-derived each render (no hook of its own — the hook order is pinned); only the initializers read it.
  const target = openedTarget(openedOn, {
    guests: guests.map((g) => g.def.id), ledgers: ledgerTabs.map((t) => t.id), chips: chips.map((c) => c.source),
    backendOf: (readings ?? []).find((r) => r.source === openedOn)?.backend ?? null,
  });
  const [source, setSource] = useState<SourceId>(() => (initialSource !== "claude" ? initialSource : target.source));
  /**
   * Whether the choice exists at all.
   *
   * Per contributed tab, its own `hasData`: the host answered AND there is
   * something in it. An empty store is a source with nothing on the other side
   * of the chip, and a picker whose second option is a blank screen is
   * furniture implying a decision nobody has — the `showBackendPicker` rule.
   * With none shown the sheet renders exactly as it did before any existed,
   * and the chip is ABSENT rather than dimmed.
   */
  const shown = shownGuests(guests);
  const showSource = shown.length > 0;
  // A source that went away under a switched-on chip (a rescan against a host
  // that no longer has the store) falls back rather than painting an empty
  // view that cannot be left.
  const guest = shown.find((g) => g.def.id === source) ?? null;
  const view: SourceId = guest ? source : "claude";
  // A generic backend ledger, picked by id. Its own state beside `source`
  // because SourceId is a closed pair; a tab that left the list falls back.
  const [extraId, setExtraId] = useState<string | null>(target.extraId);
  const extra = ledgerTabs.find((t) => t.id === extraId) ?? null;
  // A reading chip that vanished under the view falls back to Claude, like a guest that went away.
  const readingChip = extraId?.startsWith(READING_TAB) ? chips.find((c) => READING_TAB + c.source === extraId) ?? null : null;
  const viewing: string | null = readingChip ? readingChip.source
    // A ledger tab the tap opened is "viewing" the tapped SOURCE (source and backend may be named apart).
    : extra ? (extra.id === target.extraId && openedOn ? openedOn : extra.id) : extraId ? null : guest ? source : "claude";
  const readingRaw = readingChip ? (readings ?? []).find((r) => r.source === readingChip.source) : undefined;
  const readingNow = readingRaw ? readingAfterResets(readingRaw, Date.now()) : null;
  // The tapped source, held HERE: `all` must take the line away at once, and the prop is a snapshot
  // the core does not re-render this sheet for (a stale prop kept the line up after the tap).
  const [on, setOn] = useState<string | null>(openedOn ?? null);
  const onText = openedOnFor(on, viewing, readings);
  /** The "All backends" overview rides on the same id state, under a key no
   *  backend can have (ids are `^[a-z]`). */
  const overview = extraId === ALL_TAB;
  /** The local runner's ledger (`/api/localusage`): its tab and card exist only
   *  where the host has it AND it has seen the runner — an older host (404) or a
   *  desktop with no local models gets neither, never an empty or dimmed one. */
  const runnerRes = useRemoteResource<LocalUsageDoc>("localusage:runner", () => ledgers.localUsage(), { offline: !online, cache: { shape: 1 } });
  useRescan(fresh, runnerRes.reload);
  const showRunner = showRunnerTab(runnerRes.data);
  const runner = extraId === RUNNER_TAB && showRunner;
  const showPicker = showSource || ledgerTabs.length > 0 || showRunner || chips.length > 0;
  /**
   * Tokens or money. One switch for the whole screen rather than a second set
   * of charts: they answer the same questions of the same data, and the two
   * stories genuinely differ — cache reads are 96% of the TOKENS and 55% of the
   * MONEY, while cache writes are 3% of the tokens and 38% of the money.
   */
  const [metric, setMetric] = useState<"tokens" | "cost">("tokens");
  const money = metric === "cost";
  /** What a row is worth under the metric on screen. One function, so the hero,
   *  the charts, the bars and the table can never disagree about which number
   *  they are ranking and drawing. */
  const valueOf = useCallback(
    (t: TokenTotals & { cost?: CostBreakdown }) => (money ? (t.cost?.total ?? 0) : tokenTotal(t)),
    [money],
  );
  /**
   * What the per-day chart draws. Three questions, not three styles:
   *
   *   total — how much (one series, the volume)
   *   mix   — how much, split by kind (the absolute stack)
   *   share — what proportion each kind was (every column rescaled to 100%)
   *
   * `total` stays the default because it is the question the screen was opened
   * with. The other two exist because the mix is the only thing on this screen
   * that can move without the total moving at all.
   */
  const [dayView, setDayView] = useState<"total" | "mix" | "share">("total");
  /**
   * What the mix and share views are split BY — the four token kinds, or the
   * models that ran.
   *
   * A third control would be one too many on a phone, so it rides beside the
   * form chips and appears only in the two views it changes: in `total` there
   * is no stack to split. Sticky per the same rule the rest of this screen's
   * chips follow — it is a reading somebody picked, not a fact about the data.
   */
  const [mixBy, setMixBy] = useState<"kind" | "model">("kind");
  /**
   * Columns or an area — the FORM the two time series are drawn in, kept apart
   * from `dayView`, which is the QUESTION they answer.
   *
   * Two controls rather than six chips of every combination, because they are
   * two decisions: an area of the mix and columns of the mix are the same
   * reading at two densities, and a reader who has switched to `share` should
   * not lose their shape when they switch back. Columns stay the default —
   * they are the exact form, one bucket one mark — and the area earns its place
   * as the window widens, which is the moment a two-pixel column stops being
   * one. Per device, never persisted: it is a way of looking, not a setting.
   */
  const [dayShape, setDayShape] = useState<"bars" | "area">("bars");
  const [hourShape, setHourShape] = useState<"bars" | "area">("bars");
  /**
   * The ONE span every section under the sticky bar follows (2026-10-15, `span.ts`): a live
   * rate-limit window (stepped back with `back`), a run of calendar days ending today, or all time.
   * It replaced the Totals box's live-window chips, the Over time box's calendar chips and week
   * stepper, and the all-time-only sections — about eight frames on one screen, which the owner
   * could not read against each other. The limit bars and the week's hour chart above the bar
   * are the one exception: they are always now.
   *
   * State and not persisted, the rule every scope here follows: a scope is the tap, not a setting
   * made days ago and shown nowhere. It OPENS on the week since its reset — "where did the week
   * go" is the question this screen is opened with; a week that cannot be cut falls to all time.
   */
  const [span, setSpan] = useState<SpanSel>(focusSpan(focus) ?? initialSpan);
  const [topIds, setTopIds] = useState<readonly string[] | null>(focus?.box === "top" && focus.ids?.length ? focus.ids : null);
  const landed = useRef(false);
  /** The live window the span names, in the shape the heat grids and the stepper speak. */
  const scope: WindowScope = isLiveSpan(span.id) ? { id: span.id, back: span.back } : null;
  const setScope = (x: WindowScope) => setSpan(x ? { id: x.id, back: x.back } : { id: "all", back: 0 });

  const [width, boxRef] = useBoxWidth();

  const { cuts, hist, history, wk, weekRead, weekDoc, scraped, periodNow, periodState, periodSpan, periodRead, periodDoc, grids } = useAccountReads({
    doc, usage, usageHistory, spend, liveWindows, online, fresh,
  });

  /**
   * The cut on screen, or null.
   *
   * A window the host folded is preferred for EVERY box including the live one,
   * so the grid and the readouts under it cannot answer differently about the
   * box they share; they agree by construction anyway (the host folds under the
   * same hour rule this side applies), its figures re-added from this side's own hours
   * where they reach (`cutFromHours`), and the fallback is what keeps an older
   * host drawing the live window exactly as it did.
   *
   * A scope whose window stopped being answerable under it — a rescrape that
   * rolled over, a rescan against a host with no hours — falls back to all-time
   * rather than painting an empty readout that cannot be left, exactly as
   * `view` does for a source that went away.
   */
  const picked = useMemo(() => {
    if (!isLiveSpan(span.id)) return undefined;
    const spec = LIVE_WINDOWS.find((w) => w.id === span.id);
    if (!spec) return undefined;
    const grid = grids.get(span.id) ?? null;
    const fromGrid = grid ? seriesCut(spec, grid, span.back, doc?.models ?? []) : null;
    if (fromGrid && isCut(fromGrid)) return cutFromHours(fromGrid, doc);
    return span.back === 0 ? cuts.get(span.id) : (fromGrid ?? undefined);
  }, [span, grids, cuts, doc]);
  const active = picked && isCut(picked) ? picked : null;
  const {
    daysRefused, effId, range, days, calDays, daily, trend, mixRows, launchRows, bands, canModel, agentDays,
    hourRows, hoursWhole, hoursFromWords, hourly, dailyFilled, mixFilled, hourlyFilled,
  } = useSpanSeries({ doc, span, active, valueOf });

  /** Whether the per-day chart CAN be an area right now — the fill exists for
   *  whichever of the three questions is on screen. */
  const dayAreaOk = dayView === "total" ? !!dailyFilled : !!mixFilled;
  const dayArea = dayShape === "area" && dayAreaOk;
  const hourArea = hourShape === "area" && !!hourlyFilled;

  const scopeOn: "all" | LiveWindowId = active && active.back === 0 ? active.id : "all";
  const { ss, scopeDoc, scopeRes, scopeRepos, reposRefusal } = useSpanCost({
    doc, active, wk, calDays, range, days, weekDoc, weekRead, online, fresh,
  });
  /** Dollars per weekly point — ONE calibration for the whole screen (the week card and the
   *  costliest list), off the week's readings against its ledger. Readings are INSTANTS, so they
   *  are cut at the reset itself (`openedAt`), not at the hour the ledger's cut starts on: a
   *  stretch never spans the reset either way (`usageStretches` cuts there). */
  const weekCal = useMemo(() => (weekDoc && wk
    ? ptsCalibration((history?.samples ?? []).filter((x) => x.t >= wk.openedAt), weekDoc.hours, weekUsdPerPct(weekDoc.cost.total, usage?.weeklyPct))
    : null), [weekDoc, wk?.openedAt, history, usage?.weeklyPct]); // eslint-disable-line react-hooks/exhaustive-deps -- `wk` is rebuilt each render; its `openedAt` is the fact
  /** The live windows there is a chip for at all. A window that cannot be cut has no chip — the
   *  reason is a sentence in the limit block above, and a dead chip would be the greyed control
   *  this app does not draw. The one picked stays lit while it is a past window the grid reached. */
  const scopable = LIVE_WINDOWS.filter((w) => isCut(cuts.get(w.id)!) || active?.id === w.id);
  /** The span filter's calendar days, cut by day — null under a live window or all time. */
  const dcut = useMemo(() => (!active && calDays != null ? daysCut(days, doc?.models ?? []) : null), [active, calDays, days, doc]);

  const totals = doc?.totals;
  const grand = totals ? tokenTotal(totals) : 0;
  /** What the readouts are actually counting. One pair of values feeding the
   *  hero, the strip, the caveat and the cache verdict, so no two of them can
   *  end up describing different spans. */
  const shownTotals = active ? active.totals : dcut ? dcut.totals : totals;
  // The expired-cache re-writes across every conversation on this desktop —
  // the ONE wording, shared with the context sheet and the launcher row.
  const coldNote = coldStartText(doc?.coldStarts, "corpus");
  const shownCost = active ? active.cost : dcut ? dcut.cost : doc?.cost;
  const shownTok = shownTotals ? tokenTotal(shownTotals) : 0;

  const { scopeWords, rangeWords, rangeCaption, hourNote, hourWords, clock, top } = useSpanWords({
    doc, active, calDays, days, range, hoursWhole, hoursFromWords, hourRows, ss, scopeDoc, scopeRes,
  });
  const topCut = cutTop(top, topIds);
  // The door's box, brought into view once the sheet has something to show.
  useEffect(() => {
    if (!focus || !doc || landed.current) return;
    landed.current = true;
    requestAnimationFrame(() => document.querySelector(`[data-ev="${focus.box}"]`)?.scrollIntoView({ block: "start" }));
  }, [focus, doc]);
  /**
   * ── The grammar of this screen ──────────────────────────────────────────────
   *
   * Five rules, and every control on the screen below is one of them. They are
   * written here because the failure they fix is not visible in any one of
   * them: what was wrong was that four different kinds of control looked and
   * sat the same, so the screen could not be read as saying anything about
   * which of them changed what.
   *
   * 1. `.sheet-head` holds CHROME ONLY — back, and verbs about the DOCUMENT
   *    (re-scan it). Nothing in the head changes what the body shows. The
   *    charts/values switch used to live there, which made the one control that
   *    reshaped the whole body indistinguishable from the one that reloaded it.
   *
   * 2. A choice that changes WHAT THE BODY SHOWS is a `.ts-filter` row of
   *    labelled `.key` chips, lit `.key.active`, placed DIRECTLY ABOVE the first
   *    thing it changes and BELOW everything it does not. The tokens/cost switch
   *    sat under the hero and the heat grids it shades; it now leads the list,
   *    because that is where the first thing it moves is.
   *
   * 3. A choice that changes ONE SECTION's reading is `.ts-seg-chips` inside
   *    that `.section-head`, lit `.key.active` — per day's total/mix/share, the
   *    bars/area form pair, and nothing that reaches past its own chart.
   *
   * 4. A verb that CANNOT RUN is not drawn; its reason is text (`Unavailable.tsx`).
   *    A verb that IS RUNNING says so in its own label or glyph — never
   *    `disabled`, which on a phone is a control with no explanation at all.
   *
   * 5. `.key.on` is NEVER written on this screen. It has no CSS rule anywhere
   *    that reaches here — the only `.key.on` in `styles.css` is scoped to
   *    `.bl-modal-seg` — so every chip that wore it has silently never lit.
   *    `.key.active` is the accent fill every other chip here already uses.
   */
  return (
    <>
      {onClose && <SheetHead title={<><BarChart3 size={16} style={{ verticalAlign: "-3px", marginRight: 4 }} />Token usage</>} onClose={onClose}>
        {/* One re-read for both sources — they are two readings of the same
            question and a button that refreshed only the chip you happen to be
            on would leave the other one silently older.

            Never `disabled`: a running verb wears the running in its own GLYPH
            (the head is icon-only across all thirty-three sheets, so there is no
            word to put it in) and the handler is what refuses a second scan.

            `inflight`, never `state === "loading"`: a rescan moves the read's
            KEY rather than calling `reload`, and a key change never passes
            through `loading` — so that flag is false from the first paint
            onward and a glyph keyed on it would never once have appeared. */}
        <Button onClick={() => { if (res.inflight) return; gate.guard("re-scan the conversation logs", onRescan)(); }}
          title={guest
            ? guest.def.rescanTitle
            : "re-scan the conversation logs — a point-in-time answer, not a live feed"}>
          {res.inflight ? <Loader size={14} className="spin" /> : <RefreshCw size={14} />}
        </Button>
      </SheetHead>}

      {/* ONE scroll region for the whole screen. Since 2026-10-15 ONE row in it is pinned: the
          span filter, because it reaches every box under it and a switch scrolled out of sight is
          a switch nobody connects to the number it changed. The "now" block above it scrolls
          away — both percentages carry their own reset instant in text. */}
      <div className="sheet-scroll">
        {gate.note}
        {doors}
        {/* The source picker: one chip per ledger, only when there is a second to pick. NOT a
            filter — no count rides on it: these chips swap the whole document rather than
            cutting one. One line that SCROLLS rather than wraps (it took three rows of a phone). */}
        {showPicker && (
          <SourcePicker shown={shown} chips={chips} ledgerTabs={ledgerTabs} showRunner={showRunner} runner={runner}
            overview={overview} extra={extra} readingChip={readingChip} view={view} setExtraId={setExtraId} setSource={setSource} />
        )}

        {/* The filtered view says what it hides, with a clear: a tap on one source of several opened
            this sheet on it, and the others' quotas are not here. Gone once the view moves off it. */}
        {onText && (
          <div className="ts-filter" role="group" aria-label="opened on">
            <span className="empty ts-caveat">{onText}</span>
            <Button onClick={() => { setOn(null); onClearOn?.(); setExtraId(null); setSource("claude"); }}>all</Button>
          </div>
        )}

        {overview ? (
          <AllBackendsView claude={cut?.doc ?? fullDoc} guests={guests} shownIds={shown.map((g) => g.def.id)} ledgerTabs={ledgerTabs}
            runner={showRunner ? runnerRes.data ?? null : undefined} runnerTab={RUNNER_TAB}
            claudeScope={cut ? `Anthropic models only — ${cut.local.join(", ")} ${cut.local.length === 1 ? "is" : "are"} on ${localTab ? `the ${localTab} card` : "no card of their own"}.` : undefined}
            online={online} fresh={fresh}
            onOpen={(id) => {
              if (id === "claude" || guests.some((g) => g.def.id === id)) { setExtraId(null); setSource(id); }
              else setExtraId(id);
            }} />
        ) : runner ? (
          <LocalRunnerView res={runnerRes} minutes={ledgerLead?.(RUNNER_TAB)} />
        ) : readingChip ? (
          <SourceWindows reading={readingNow} online={online} />
        ) : extra ? (<>
          {ledgerLead?.(extra.id)}
          <BackendLedgerView id={extra.id} label={extra.label} online={online || localLedgers.includes(extra.id)} fresh={fresh} table={table} onTable={setTable}
            reading={(() => { const r = readingForLedger(readings, extra.id); return r ? readingAfterResets(r, Date.now()) : null; })()} />
        </>) : view === "claude" ? <>
          {/* ── NOW: the one exception to the span filter ──────────────────
              The two limit windows and the week's hours, compact, because they are what the
              launcher chip that leads here is about and only they have a clock on them. Rendered
              outside `Empty`, so a desktop with no conversation logs still answers "when do my
              limits reset". A figure under a bar is a filter: it sets the span below. */}
          <div className="ts-now" data-ev="limits">
          {lead}
          {scraped && <LimitWindows usage={usage ?? null} onRefresh={onRefreshUsage}
            history={history} compact online={online}
            cuts={cuts} scope={scopeOn}
            onScope={(x) => setSpan(x === "all" ? { id: "all", back: 0 } : { id: x, back: 0 })} />}
          {doc && grand > 0 && scraped && <WeekCard doc={weekDoc} res={weekRead} openedAt={wk?.openedAt ?? null} samples={history?.samples ?? []}
            everyMs={history?.everyMs ?? 0} cal={weekCal} compact
            nameOf={nameOf} onExplain={onExplain} isLive={isLive} onOpenConvo={onOpenConvo} />}
          {doc && grand > 0 && periodState && <PeriodCard state={periodState} cap={periodCap(spend?.budget, periodState.period.id)} doc={periodDoc} res={periodRead}
            refusal={periodSpan && "refusal" in periodSpan ? periodSpan.refusal : null} now={periodNow} />}
          </div>

          {/* ── The span filter, pinned: it reaches EVERYTHING below ──────
              One span, the metric and the form — two short rows, so it costs the screen little.
              Stepping back through past windows is the Totals box's stepper and heat grids. */}
          {doc && grand > 0 && (
            <div className="ts-global">
              <div className="ts-filter" role="group" aria-label="span">
                {SPANS.filter((x) => !isLiveSpan(x.id) || scopable.some((w) => w.id === x.id)).map((x) => (
                  <Button key={x.id} className={effId === x.id ? "active" : undefined}
                    onClick={() => setSpan({ id: x.id, back: 0 })}>{x.label}</Button>
                ))}
              </div>
              <div className="ts-filter" role="group" aria-label="count in">
                <span className="ctx-stackpick-lab">count in</span>
                <Button className={!money ? "active" : undefined} onClick={() => setMetric("tokens")}>tokens</Button>
                <Button className={money ? "active" : undefined} onClick={() => setMetric("cost")}>cost</Button>
                <span className="ts-seg-sep" aria-hidden="true" />
                <span className="ctx-stackpick-lab">show as</span>
                <Button className={!table ? "active" : undefined} onClick={() => setTable(false)}>chart</Button>
                <Button className={table ? "active" : undefined} onClick={() => setTable(true)}>values</Button>
              </div>
            </div>
          )}

          {/* The scope sentence, drawn only where the switch is — with one
              source there is nothing for "only" to be exclusive of. */}
          {showSource && (
            <div className="empty ts-caveat">
              {claudeOnlyText(shown)}
            </div>
          )}
          {/* Which models this view counts. Drawn only when the logs hold a
              model that is not Anthropic's; the button is the clear way to see
              every model, and back. */}
          {split && "refused" in split && <div className="empty ts-caveat">{split.refused}</div>}
          {daysRefused && <div className="empty ts-caveat">{daysRefused} So this shows all time.</div>}
          {cut && (
            <div className="ts-filter ts-models" role="group" aria-label="models">
              <span className="ts-caveat">{allModels ? allNoteText(cut, fmtCount) : splitNoteText(cut, fmtCount)}</span>
              <Button onClick={() => setAllModels((v) => !v)}>
                {allModels ? `Anthropic’s ${cut.shown} only` : `show all ${cut.all} models`}
              </Button>
            </div>
          )}
          {cut && !allModels && <details className="hint-more ts-models-more">
            <summary>which models, and what still counts them</summary>
            {splitNoteMore(cut, localTab).map((t) => <p key={t}>{t}</p>)}
          </details>}

          <Empty res={res} empty={!doc || !grand} thing="the token statistics" noun="scan"
            note="These are read out of the CLI’s own conversation logs, so a machine that has not run it yet has nothing to count.">
            {cut && !allModels
              ? "Every token in Claude Code’s logs is from a model that is not Anthropic’s — nothing to count on this view."
              : "No conversation logs on this desktop yet — nothing to count."}
          </Empty>

          {doc && grand > 0 && (
            <div className="list ts-list">
              {findingsLine}

              <TotalsCard doc={doc} money={money} table={table} active={active}
                dcut={dcut && calDays != null ? { cut: dcut, calendarDays: calDays, caption: rangeCaption } : null}
                scope={scope} setScope={setScope} grids={grids} hist={hist} shownTotals={shownTotals} shownCost={shownCost}
                shownTok={shownTok} coldNote={coldNote} scopeWords={scopeWords} bands={bands} canModel={canModel}
                days={days} nameOf={nameOf} onExplain={onExplain} isLive={isLive} canOpen={canOpen} onOpenConvo={onOpenConvo}
                scopeRepos={scopeRepos} scopeRes={scopeRes} reposRefusal={reposRefusal} top={topCut.top}
                topBar={topCut.bar ? <div className="section filter-bar"><span className="filter-bar-txt">{topCut.bar}</span><button className="filter-bar-clear" onClick={() => setTopIds(null)}><X size={14} /> clear</button></div> : null}
                weekTwin={ss === "week" && !!weekDoc}
                pts={(usd, c) => (convoInWeek(c, wk?.from) ? ptsText(usd, weekCal) : null)} />

              <div data-ev="hostspend">{doc.own ? <OwnSpendCard own={doc.own} range={range} /> : <HostSpendLine meter={hostSpend} />}</div>

              <OverTimeCard doc={doc} money={money} table={table} dayCharts={effId !== "session"} narrow={days.length <= 14}
                rangeCaption={rangeCaption} rangeWords={rangeWords} clock={clock} hourNote={hourNote}
                reqSpan={range ? { from: dayKeyOf(range.from), to: dayKeyOf(Math.max(range.from, range.to - 1)) } : null}
                undatedNote={effId === "all" ? allTimeUndatedText(doc) : null}
                boxRef={boxRef} width={width}
                span={range ? { ...range, lastDay: new Date((active && active.back === 0 ? active.resetAt : range.to) - 1).setHours(0, 0, 0, 0) } : null} hoursWhole={hoursWhole}
                dayView={dayView} setDayView={setDayView} canModel={canModel} mixBy={mixBy}
                setMixBy={setMixBy} dayArea={dayArea} setDayShape={setDayShape} dayAreaOk={dayAreaOk}
                dailyFilled={dailyFilled} daily={daily} trend={trend} mixFilled={mixFilled} mixRows={mixRows} launchRows={launchRows} edges={!active ? null : hoursWhole ? "cut" : "whole"}
                bands={bands} days={days} agentDays={agentDays} young={youngWeek(active, Date.now())} hourWords={hourWords} hourRows={hourRows}
                hourArea={hourArea} setHourShape={setHourShape} hourlyFilled={hourlyFilled} hourly={hourly} />
              <PageBands.Provider value={bands}>{afterOverTime}</PageBands.Provider>

              <div className="empty ts-foot">
                {doc.scannedAt
                  ? <>Scanned {doc.logs.toLocaleString()} conversation logs{doc.reread ? `, ${doc.reread.toLocaleString()} re-read` : ""} at {clockText(doc.scannedAt)}. </>
                  : null}
                Counts every log currently on this desktop, including {doc.subagentLogs.toLocaleString()} subagent
                transcripts — a conversation deleted from the archive stops counting.
              </div>
            </div>
          )}
        </> : guest ? (
          <guest.def.View doc={guest.doc ?? null} res={guest.res} table={table} onTable={setTable} backend={guest.backend} parts={PARTS} />
        ) : null}
      </div>
    </>
  );
}
