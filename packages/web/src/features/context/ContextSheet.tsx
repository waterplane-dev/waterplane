/**
 * The context window, as a shape — with the walls and the compactions on it.
 *
 * ── The question this answers ───────────────────────────────────────────────
 *
 * "Context 43% free" is a badge, and a badge can only say where you are. The
 * three questions a person actually has are about the SHAPE: is this
 * conversation climbing fast enough that it will compact before the task is
 * done, did the last compaction happen where the previous ones did, and was
 * that four-hour gap a usage wall or just me not typing. None of those is
 * answerable from a number that is overwritten in place.
 *
 * ── Where the data comes from, and why it is not the screen ─────────────────
 *
 * The CLI's own conversation log, which is DATED — the same argument
 * `limitlog.ts` makes. A series accumulated from the scraped meter would start
 * empty on every host restart, hold only what one daemon lifetime saw, and be
 * full of holes wherever the indicator was not on screen; and it could not
 * place a compaction in time at all. The log carries every reading, every
 * compaction (with both sides of the drop) and every rejection, each with its
 * own timestamp. Host `ctxlog.ts` parses it; nothing here re-derives anything.
 *
 * ── Two rules it holds to ───────────────────────────────────────────────────
 *
 *  - **A cached curve says how old it is.** Read through `useRemoteResource`
 *    with the IndexedDB copy seeded FIRST, because this is read at exactly the
 *    moment the link is the thing misbehaving, and a spinner is a worse answer
 *    than a curve labelled "from 20 min ago".
 *  - **Nothing is gated behind a tap.** Every headline is a sentence above its
 *    chart, and what a tap reads is text under it. The charts are
 *    `sessionCharts/`, shared with VS Code.
 */
import { BarChart3, Bot, Check, ChevronRight, Coins, ListChecks, Loader, RefreshCw, RotateCcw, Scissors, SearchCheck, SlidersHorizontal, TriangleAlert, Wallet } from "lucide-react";
import type { ContextSeriesDoc } from "@waterplane/shared";
import {
  coldStartText, sessionCostOfSeries,
} from "@waterplane/shared";
import { SheetHead } from "../../Sheet";
import { Empty } from "../../Empty";
import { Unavailable } from "../../Unavailable";
import { CompactionPanel } from "../../CompactionPanel";
import { NextTurnCost } from "../../NextTurnCost";
import { api } from "../../api";
import { useRemoteResource } from "../../useRemoteResource";
import { getContextSeriesAt, putContextSeries } from "../../offlineCache";
import { Button, Hint, Tag } from "../../kit";
import { autoCompactSetText, axisNote } from "../../contextPlot";
import { SessionCharts } from "../../SessionCharts";
import { compactOverdue, compactOverdueWords, compactSaid } from "./logic";
import type { CmdState } from "../../sdk";
import { AgentWarnLine } from "../../AgentTopList";
import { SkillSection } from "../../SkillLanes";
import { CarriedSection } from "../../CarriedSection";

export function ContextSheet({ sessionId, title, openLine, online, liveAgentNote, onReplan, replanCant, replanNote, agentWarn, budget, onFresh, onCompact, compactState, replanSent, compactCant, onCompactSettings, onExplainCost, unmeasured, backendLabel, onOpenSetup, setupCant, onOpenSkills, skillsCant, onOpenAllSessions, onClose }: {
  sessionId: string;
  /** The session's own name, so the sheet says WHICH conversation this is. */
  title: string;
  /** How long it has been open and its share of the week (`logic.ts` `openLine`). */
  openLine?: string | null;
  /**
   * The backend's own label, or absent for claude.
   *
   * Used by exactly one sentence: the axis caption for `windowFrom: "config"`,
   * which must ATTRIBUTE the window to whoever's configuration stated it
   * (`contextPlot.ts`'s `axisNote`). Absent falls back to a neutral noun, so a
   * host that never described a backend reads correctly and a third backend
   * needs no edit here.
   */
  backendLabel?: string;
  /** The socket's verdict, not `navigator.onLine` — see `useRemoteResource`. */
  online: boolean;
  /**
   * `liveAgentText` for the subject, when a subagent under it is running on a
   * huge window right now — the row chip's sentence in full. Off the session's
   * SPARK, not this sheet's document, which has no notion of "now running".
   * Absent/null ⇒ nothing drawn.
   */
  liveAgentNote?: string | null;
  /**
   * "Interrupt and re-plan" on the large-agent card: Esc, then a queued prompt
   * (the caller owns both sends, aimed at the SUBJECT). Absent means this
   * backend cannot take it, and `replanCant` is the sentence drawn instead.
   */
  onReplan?: () => void;
  replanCant?: string;
  /** The line under the button: what Esc does and what is lost. */
  replanNote?: string;
  /**
   * The large-agent line (tokens) and how to change it. Drawn on the budget
   * card whether or not a budget is set; the caller persists it (synced, so the
   * desktop's push uses the same number). Absent means no control.
   */
  agentWarn?: { value: number; onChange: (tok: number) => void };
  /**
   * The session's own budget, already worded (`features/sessionBudget`'s
   * `budgetStateLine` over shared's sentences — this file words nothing about
   * it): spend against the cap with the subagent split, where it stands, and a
   * door to the sheet that sets it. `label` null is "no budget"; the door is
   * drawn either way, because setting one is the point of the panel. `line`
   * null is nothing to add to the title (no budget, spend unknown): the card is
   * then its title and its door, never the title said again as a body.
   */
  budget?: { label: string | null; line: string | null; onOpen: () => void };
  /**
   * Open a new session in the same repo, if the caller can.
   *
   * The cost panel's whole argument is "this would be cheaper somewhere new",
   * and an argument with no door next to it is a lecture. Optional because the
   * sheet is reachable for a session whose repo the caller cannot resolve —
   * and then the panel simply makes its point without the button, rather than
   * offering one that would do nothing.
   */
  onFresh?: () => void;
  /**
   * Type `/compact` into THIS conversation — the other door, and the one the
   * ledger under the panel can already put a figure on.
   *
   * It is not the same offer as `onFresh` and is deliberately drawn first —
   * once, on the Context window chart's name, above the cost panel: a
   * compaction keeps the thread and re-reads a summary of it, so it answers the
   * common case (this work still needs what is here) that a fresh session
   * cannot. `costDoorsText` is the sentence that says so.
   *
   * The caller owns the send, because the subject of this sheet is not
   * necessarily the attached session (`ctxSid` — a launcher row's cost tile
   * opens the graph without attaching), and a command typed into the wrong
   * conversation is the one failure this would have.
   */
  /** `newest`: the last compaction on the chart at the tap (0 = none yet), by the desktop's clock. */
  onCompact?: (newest?: number) => void;
  /** What became of the last tap on `/compact`: said on the button until the chart shows the compaction. */
  compactState?: CmdState;
  /** "interrupt and re-plan" went a moment ago. */
  replanSent?: boolean;
  /**
   * Why `/compact` is not offered — passed when this session's backend takes no
   * slash commands (`backendCaps.ts`'s `slash`).
   *
   * Exactly the `headerCmds.ts` bug, which was a `/compact` chip two rows above
   * three sentences saying this backend has no slash commands: tapped, it asked
   * the binary in English to compact itself. So the button is ABSENT and the
   * reason is a line of text — never a dimmed control, and never silence.
   */
  compactCant?: string;
  /**
   * Open the auto-compact settings for this session's repo and for every repo (`features/compactSettings`):
   * the window `/compact`'s neighbour sets for the next conversations. Absent where the caller has no
   * directory to aim it at, or the backend is not claude (it reads none of these settings).
   */
  onCompactSettings?: () => void;
  /**
   * Start a NEW session whose prompt explains what made this one expensive and
   * outlines how it could be cheaper — a reading that implements nothing until
   * the person picks an idea. Absent when there is no conversation id for the
   * prompt to name, and then the sheet says so in text.
   */
  onExplainCost?: () => void;
  /**
   * Why there is nothing to plot — passed only when this session's backend has
   * no context SERIES to draw (`backendCaps.ts`'s derived `contextSeries`, not
   * the live gauge). The two came apart the moment a backend turned up that
   * prints no gauge on its screen and still keeps a record history can be read
   * out of: gating this on `contextMeter` would have refused the graph to a
   * session that has one.
   *
   * It is a claim of NON-MEASUREMENT and it replaces the whole sheet: no
   * read, no axis, no 0%. The empty state below would otherwise say "this
   * conversation has not completed a turn", which is a statement about the
   * conversation — and for a backend that never writes a readable log it is
   * simply false. `docs/notes/web.md`: a heuristic degrades to absent, never
   * to a wrong number.
   */
  unmeasured?: string;
  /**
   * The repo readings sheet (Setup region) of this session's repo: what the repo and this desktop
   * WILL put in every turn, beside what this one's first request DID carry. Navigation, not a
   * body-changing choice, so a door row and not a `.ts-filter`. Absent ⇒ `setupCant` in text.
   */
  onOpenSetup?: () => void;
  setupCant?: string;
  /** The skill-listing card's door to the skills & plugins switch, or the sentence that stands in for it. */
  onOpenSkills?: () => void;
  skillsCant?: string;
  /** The all-sessions token screen. */
  onOpenAllSessions?: () => void;
  onClose: () => void;
}) {
  const res = useRemoteResource<ContextSeriesDoc>(
    `ctx:${sessionId}`,
    // No `since`: the hook has no previous document to compare against, and a
    // 204 here would resolve `null` and blank a curve that was on screen.
    async () => {
      const doc = await api.contextSeries(sessionId);
      if (!doc) throw new Error("no context series");
      return doc;
    },
    {
      // Not asked for at all when there is no gauge behind it: a refusal from
      // the host would render as "error", which is a different sentence.
      enabled: !unmeasured,
      offline: !online,
      fromCache: () => getContextSeriesAt(sessionId),
      toCache: putContextSeries,
    },
  );

  const doc = res.data;
  const samples = doc?.samples ?? [];
  const events = doc?.events ?? [];
  const lastSample = samples[samples.length - 1];
  const windowTok = doc?.windowTok ?? null;
  const compacting = compactSaid(compactState ?? null, events);
  const overdue = doc ? compactOverdue(doc) : null;
  const overdueWords = overdue && compactOverdueWords(overdue, !!onCompact);
  // The same rule the chip on the row reads, off the FULL series rather than
  // the sixteen-point spark — same function, better input.
  // The last argument is the HOST's measurement of what was spent: the output
  // side and the subagent logs are not in `samples` and cannot be derived from
  // them, so an older host simply leaves the sentence off.
  // The last sample's own timestamp is when the newest REQUEST in this
  // conversation was recorded, which is what the cache's clock runs from — a
  // better input than the row's `lastTurnAt` and one this sheet already holds,
  // so no prop and no wire field is added for it. `now` is read here, on the
  // phone, for the reason `sessionCostPill` states.
  // What the expired-cache re-writes in THIS conversation came to — the one
  // wording, shared with the launcher row's title and the all-sessions screen.
  const coldNote = coldStartText(doc?.coldStarts, "session");
  const cost = sessionCostOfSeries(samples, doc?.truncated ?? false, doc?.turns ?? null,
    doc ? { usageTok: doc.usageTok, agentTok: doc.agentTok } : null,
    lastSample ? { lastTurnAt: lastSample.t, now: Date.now() } : null);
  // What 100% is, and whose word that is; then the limit line that is set. The measured one's sentence is the chart's own.
  const windowNote = doc && [
    axisNote(doc.windowFrom, windowTok, doc.model, backendLabel),
    doc.autoCompactSet && autoCompactSetText(doc.autoCompactSet),
  ].filter(Boolean).join(" ");

  const doorsRow = (onOpenSetup || onOpenAllSessions) && <div className="sheet-actions ctx-doors">
        {onOpenSetup && (
          <Button onClick={onOpenSetup} title="What this repo and this desktop put in every turn, file by file">
            <ListChecks size={12} /> repo readings
          </Button>
        )}
        {onOpenAllSessions && (
          <Button onClick={onOpenAllSessions} title="Every conversation on this desktop, with its token split">
            <Coins size={12} /> all sessions
          </Button>
        )}
      </div>;

  /* The session's own budget and the large-agent line, right under the doors (owner, 2026-11-18:
     the first thing to reach on this sheet, not a scroll past both charts). A readout and a door —
     nothing here sets or clears. Unknown says why and holds nothing. "No budget" is the TITLE's to
     say: the line under it is only what was spent, and absent when there is nothing to add. Drawn
     with or without samples: a budget is worth setting before the first turn. */
  /* Folded by default (owner, 2026-11-18: the card took a third of the screen above the charts).
     The summary keeps the title, so the budget (or its absence) still reads at a glance; the spend
     line, the door and the warn chips open in place. */
  const budgetCard = (budget || agentWarn) && (
    <details className="ctx-cost ctx-budget-fold">
      <summary className="ctx-cost-head">
        {budget ? <Wallet size={14} /> : <Bot size={14} />}
        <span>{budget ? (budget.label ? `budget ${budget.label}` : "no budget on this session") : "large subagents"}</span>
        <ChevronRight size={14} className="ctx-budget-chev" />
      </summary>
      {budget && <>
        {budget.line ? <div className="ctx-cost-note">{budget.line}</div> : null}
        <div className="sheet-actions">
          <Button onClick={budget.onOpen}>
            <Wallet size={14} /> {budget.label ? "change or clear the budget" : "set a budget"}
          </Button>
        </div>
      </>}
      {/* The second row: the line that calls a running agent large. The
          summary names it only when no budget row stands above it. */}
      {agentWarn && <AgentWarnLine value={agentWarn.value} onChange={agentWarn.onChange} lit={!budget || !!budget.label} />}
    </details>
  );

  if (unmeasured) {
    return (
      <div className="sheet">
        <SheetHead title={<><BarChart3 size={16} style={{ verticalAlign: "-3px", marginRight: 4 }} />Context window &amp; cost</>} onClose={onClose} />
        {doorsRow}
        <Unavailable cants={[{ label: "context graph", reason: unmeasured }]} />
        <Hint>
          {title} — nothing on this screen is a measurement of it. The terminal is still the whole story.
        </Hint>
      </div>
    );
  }

  /**
   * ── The grammar this screen is arranged by ─────────────────────────────────
   *
   * Four rules, and every one of them was a bug here before it was a rule.
   *
   *  1. **`.sheet-head` holds chrome only** — the way back, and verbs about the
   *     DOCUMENT (re-read it). Nothing in the head changes what the body SHOWS.
   *  2. **A choice that changes the body is a `.ts-filter` row of labelled
   *     `.key` chips**, lit with `.key.active`, placed DIRECTLY ABOVE the first
   *     thing it changes — the same vocabulary as the all-sessions screen.
   *  3. **A verb that cannot run is not drawn**; its reason is a sentence
   *     (`Unavailable.tsx`). A verb that is RUNNING says so in its own glyph.
   *  4. **`.key.on` is never written on this screen** (no CSS rule outside
   *     `.bl-modal-seg`); `.key.active` is the accent fill.
   *
   * And the ORDER: **the charts sit together, then the panels.** Cost → what it
   * went to → context window → subagents → skills (`sessionCharts/`: one width,
   * one time axis, one zoom) → what every turn carries → the cost panel and its
   * door → expired cache → compactions. Each panel leads with a sentence or
   * two; method prose folds into `details.hint-more`, and an ABSENCE never folds.
   */
  return (
    <div className="sheet">
      {/* ONE scroller from the head down: the charts are tall and the phone is short, so the head,
          the name and the doors leave with the first swipe. A desktop side panel pins its head
          inside this scroller (R-ui-075). */}
      <div className="sheet-scroll">
      <SheetHead title={<><BarChart3 size={16} style={{ verticalAlign: "-3px", marginRight: 4 }} />Context window &amp; cost</>} onClose={onClose}>
        {/* Chrome: re-reads the DOCUMENT. While a read is in flight the glyph
            SAYS so and the handler returns early — never `disabled`. Keyed on
            `inflight`, never `state === "loading"`, which a quiet reload never
            enters. */}
        <Button onClick={() => { if (res.inflight) return; res.reload({ quiet: true }); }}
          title="re-read — this is a point-in-time answer, not a live feed">
          {res.inflight ? <Loader size={14} className="spin" /> : <RefreshCw size={14} />}
        </Button>
      </SheetHead>

      {/* WHICH conversation, and nothing else — the method caption is at the foot. */}
      <Hint className="ctx-name">{title}{openLine && <><br />{openLine}</>}</Hint>
      {doorsRow}
      {!onOpenSetup && setupCant && <Unavailable cants={[{ label: "repo readings", reason: setupCant }]} />}
      {budgetCard}

      <Empty res={res} empty={!samples.length} thing="the context history" noun="graph"
        note={res.state === "error" ? "A session that has not run a turn yet has no log to read." : undefined}>
        Nothing to plot yet — this conversation has not completed a turn.
      </Empty>

      {/* Attachments are written before the first answer: measured without a single sample. */}
      {!samples.length && doc && <CarriedSection carried={doc.carried} onSkills={onOpenSkills} skillsCant={skillsCant} />}

      {samples.length > 0 && (
        <div className="list">
          {/* ── THE CHARTS, together ─────────────────────────────────────────
              One width, one time axis, one zoom. The doors stand on the window's own card: the
              window is what they change, and this is the sheet's ONE `/compact`. Absent with its
              reason in TEXT. */}
          <SessionCharts key={doc!.claudeSessionId ?? doc!.sessionId} doc={doc!}
            windowNote={windowNote}
            doors={(onCompactSettings || onCompact) && <>
              {onCompactSettings && (
                <Button onClick={onCompactSettings}>
                  <SlidersHorizontal size={14} /> auto-compact
                </Button>
              )}
              {onCompact && (compacting ? <Tag style={{ whiteSpace: "nowrap" }}><Check size={12} /> /compact {compacting}</Tag> : (
                <Button onClick={() => onCompact(Math.max(0, ...events.filter((e) => e.kind === "compact").map((e) => e.t)))}>
                  <Scissors size={14} /> /compact
                </Button>
              ))}
            </>}
            besideDoors={<>
              {!onCompact && compactCant && (
                <Unavailable cants={[{ label: "/compact from here", reason: compactCant }]} />
              )}
              {/* The one panel allowed on a chart: it is about the button right above it. */}
              {overdueWords && (
                <div className="ctx-cost ctx-cost-heavy">
                  <div className="ctx-cost-head">
                    <TriangleAlert size={14} />
                    <span>{overdueWords.head}</span>
                  </div>
                  <div className="ctx-cost-note">{overdueWords.note}</div>
                </div>
              )}
            </>}
            more={(ctl) => <SkillSection ctl={ctl} />} />

          {/* What the FIRST request carried, part by part (after the skills, owner D). */}
          {doc && <CarriedSection carried={doc.carried} onSkills={onOpenSkills} skillsCant={skillsCant} />}

          {/* ── What the next turn costs, and the fresh-session door ─────────
              A reading, never a gate. The lead is the note and the advice; the
              doors' difference and the mechanism fold. */}
          {liveAgentNote && (
            <div className="ctx-cost ctx-cost-heavy">
              <div className="ctx-cost-head">
                <Bot size={14} />
                <span>a subagent is running on a large window</span>
              </div>
              <div className="ctx-cost-note">{liveAgentNote}</div>
              {replanSent ? <Hint><Check size={12} /> Esc and the re-plan prompt sent. This card goes when the desktop reads that the agent stopped.</Hint> : onReplan ? <>
                <div className="sheet-actions">
                  <Button onClick={onReplan}>
                    <RotateCcw size={14} /> interrupt and re-plan
                  </Button>
                </div>
                {replanNote && <Hint>{replanNote}</Hint>}
              </> : replanCant ? (
                <Unavailable cants={[{ label: "interrupt and re-plan", reason: replanCant }]} />
              ) : null}
            </div>
          )}
          {cost && <NextTurnCost cost={cost} onFresh={onFresh} onCompact={onCompact} />}

          {/* The third door, a question rather than a move: a new session reads
              this transcript and says what made it dear — then stops and asks. */}
          <div className="ctx-cost">
            <div className="ctx-cost-head">
              <SearchCheck size={14} />
              <span>why it cost this much</span>
            </div>
            {onExplainCost ? <>
              <div className="ctx-cost-note">
                A new session in this directory measures this conversation's
                transcript, names what made it expensive and lists ideas to
                make it cheaper — it changes nothing until you pick one.
              </div>
              <div className="sheet-actions">
                <Button onClick={onExplainCost}>
                  <SearchCheck size={14} /> explain the cost of this session
                </Button>
              </div>
            </> : (
              <Unavailable cants={[{
                label: "explain the cost of this session",
                reason: "this session has no conversation id yet, so there is no transcript to point a new session at",
              }]} />
            )}
          </div>

          {/* What the GAPS cost — money no prompt asked for, drawn only when it
              happened. On no chart: the window does not move when a cache
              expires, which the fold says for a reader looking for the event. */}
          {coldNote && (
            <div className="ctx-panel">
              <div className="ctx-summary">Expired cache</div>
              <Hint>{coldNote}</Hint>
              <details className="hint-more ctx-method">
                <summary>why a cold cache costs more</summary>
                <p>
                  A conversation resumed inside the hour re-reads its window out of the cache at a
                  tenth of the write rate. After that the window has to be written again before it can
                  answer anything — the same tokens, up to twenty times the price, and the chart
                  does not move when it happens.
                </p>
              </details>
            </div>
          )}

          {/* What the compactions on the context chart DID. Outside the switch:
              words and numbers in both halves. */}
          {doc?.compaction && (
            <CompactionPanel l={doc.compaction} windowTok={windowTok}
              tok={lastSample ? lastSample.tok : null} />
          )}

          <details className="hint-more ctx-method">
            <summary>where these numbers come from</summary>
            <p>
              How many tokens each request carried, read off the CLI’s own
              conversation log and each subagent’s own log. Both are dated, which
              is what lets a compaction, a usage wall and every agent sit on the
              same time axis as the curve.
            </p>
          </details>
        </div>
      )}
      </div>
    </div>
  );
}
