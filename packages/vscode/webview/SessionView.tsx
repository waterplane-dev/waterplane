import {
  coldStartText, compactionReading, fmtCount, sessionCostOfSeries,
  type CostBreakdown,
} from "@waterplane/shared";
import { axisNote } from "../../web/src/contextPlot";
import type { SessionNumbers } from "../../web/src/contextPlot/cplotSession";
import { SessionCharts } from "../../web/src/SessionCharts";
import { CompactionPanel } from "../../web/src/CompactionPanel";
import { NextTurnCost } from "../../web/src/NextTurnCost";
import type { PromptDef, SessionDoc, ToExtension } from "../src/protocol";
import { Absent } from "./Absent";
import { Loading } from "./Loading";
import { sessionTotal, type SessionTotal } from "../src/data/sessiontotal";
import { TurnList } from "./TurnList";
import { PromptActions } from "./Actions";
import { TabLinks } from "./TabLinks";
import { CarriedSection } from "../../web/src/CarriedSection";

const NO_COST: CostBreakdown = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };

/** This doc in the shape the phone's charts read. Dollars only where `sessionTotal` has a figure: never a partial one. */
function numbersOf(doc: SessionDoc, total: SessionTotal): SessionNumbers {
  const a = doc.agents;
  return {
    samples: doc.samples, events: doc.events, models: doc.models, windowTok: doc.windowTok, truncated: doc.truncated,
    autoCompactTok: doc.autoCompactTok ?? undefined,
    usageTok: doc.usageTok + (a?.tok ?? 0), split: doc.split, unpricedTok: total.unpricedTok || undefined,
    ...(a ? { agents: a.runs, agentCum: a.cum ?? undefined, agentTok: a.tok, agentSplit: a.split } : {}),
    ...(total.cost ? { cost: doc.cost ?? NO_COST, ...(a?.cost ? { agentCost: a.cost } : {}) } : {}),
  } as SessionNumbers;
}

/** Why there is no dollar figure, where there is none. */
function noDollars(total: SessionTotal): string {
  if (total.withheld) return `${total.withheldWhy ?? "There is no dollar figure."} Tokens only.`;
  return total.unpricedTok > 0
    ? `${fmtCount(total.unpricedTok)} tokens ran on a model with no published rate, so there is no dollar figure: tokens only.`
    : "Nothing in this log could be priced, so there is no dollar figure: tokens only.";
}

export function SessionView({ doc, why, prompts, terminal, selectedTurn, onSelectTurn, post }: {
  doc: SessionDoc | null;
  why?: string;
  prompts: PromptDef[];
  terminal: string | null;
  selectedTurn: number | null;
  onSelectTurn: (n: number | null) => void;
  post: (m: ToExtension) => void;
}) {
  // No reading and no reason is a reading that has not arrived; an absence always carries its why.
  if (!doc) return why ? <Absent>{why}</Absent> : <Loading>Reading this session’s log…</Loading>;

  const { samples, windowTok } = doc;
  // Money: the conversation plus its subagents — the status bar's rule, from the same function.
  const total = sessionTotal(doc);
  const agentTok = doc.agents ? doc.agents.tok : 0;

  // The phone's context-sheet reading off the same inputs; no doors (nothing here can start a session or send).
  const nextTurn = sessionCostOfSeries(samples, doc.truncated, doc.turns,
    { usageTok: doc.usageTok + agentTok, agentTok },
    samples.length ? { lastTurnAt: samples[samples.length - 1].t, now: Date.now() } : null);
  const coldNote = coldStartText(doc.coldStarts, "session");
  const cr = compactionReading(doc.compaction);
  const anyHappened = cr.count > 0 || cr.unmeasured > 0 || !!coldNote;
  // The latest RAW reading — `samples` is downsampled, its last point can be an earlier bucket's max.
  const lastTok = doc.lastTok;

  return (
    <>
      {/* The phone's own charts, on one time axis: cost, what it went to, the window, the subagents. No doors: nothing
          here can start a session or send. */}
      {!total.cost && <Absent>{noDollars(total)}</Absent>}
      {samples.length === 0 && <Absent>No requests with a context reading in this log yet.</Absent>}
      {samples.length > 0 && samples.every((s) => s.used == null) && <Absent>This log does not record the output of each request, so what it cost cannot be drawn over time.</Absent>}
      <SessionCharts key={doc.id} doc={numbersOf(doc, total)} tap="click"
        priceNote={`List price, not your bill. Prices as of ${doc.pricesAsOf}.`}
        windowNote={axisNote(doc.windowFrom, windowTok, doc.model ?? undefined)} />
      <div className="ctx-summary">
        {fmtCount(doc.turns)} {doc.turns === 1 ? "turn" : "turns"}
        {doc.agents && <>, and {fmtCount(doc.agents.logs)} subagent {doc.agents.logs === 1 ? "log" : "logs"} read</>}.
      </div>
      {nextTurn && <NextTurnCost cost={nextTurn} noDoors />}

      <CarriedSection carried={doc.carried ?? undefined} />
      <TabLinks tabs={["always-on", "all"]} post={post} />

      {anyHappened && (
        <>
          <div className="ctx-chart-title">What happened to the window</div>
          <CompactionPanel l={doc.compaction} windowTok={windowTok} tok={lastTok} />
          {coldNote && <div className="empty ctx-note">{coldNote}</div>}
        </>
      )}

      {prompts.some((p) => p.id === "handoff-fresh-session") && (
        <section className="prompt-card" aria-labelledby="pr-handoff">
          <h3 id="pr-handoff">Hand off to a fresh session</h3>
          <p>Asks the current session to write a handoff note, so a fresh session can start light. Copied or typed into the terminal, never sent.</p>
          <PromptActions id="handoff-fresh-session" terminal={terminal} post={post} />
        </section>
      )}

      <TurnList turns={doc.turnCosts} windowTok={windowTok} updatedAt={doc.updatedAt} selected={selectedTurn} onSelect={onSelectTurn}
        prompts={prompts} terminal={terminal} post={post} />
    </>
  );
}
