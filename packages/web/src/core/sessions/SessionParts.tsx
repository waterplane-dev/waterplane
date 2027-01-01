/**
 * The parts a person may put on a session, drawn once for the three places that list sessions (`rowFacts.ts`): the two
 * curves as the tile that opens *Context window & cost*, and the block a tab's row and an Agents card stack under
 * their line. Cockpit's card places each part in its own grid.
 */
import type { ReactNode } from "react";
import type { ContextSpark, FollowUp } from "@waterplane/shared";
import { ContextSparkline, SpendSparkline } from "../../ContextGraph";
import { sparkGeom, spendSparkGeom } from "../../contextPlot";
import { openContextFor } from "../../features/context";
import { PromptPair } from "../../PromptPair";
import { promptPairParts } from "../../promptPairParts";
import type { RowPick } from "../../rowFacts";
import { FollowUpLine } from "./followUp";
import { useSpendWarn } from "./spendWarn";

/** Do the curves have enough readings to be drawn? They carry the session's total, so a row says it beside them only when not. */
export const curvesDrawn = (spark: ContextSpark | undefined): spark is ContextSpark => !!spark && !!(sparkGeom(spark, 76, 20) || spendSparkGeom(spark, 76, 14));

/** `children`: what leads the tile (Cockpit's cost multiple). A span with a role, not a button: it can stand inside a row
 *  that is itself a tap target, so the tap and the press that arms a row's drag both end here. `before` puts away a list
 *  that lies over the screens (the open tabs), or the sheet would open under it. */
export function SessionCurves({ id, name, spark, before, children }: { id: string; name: string; spark: ContextSpark; before?: () => void; children?: ReactNode }) {
  const open = () => { before?.(); openContextFor({ id }); };
  const warn = useSpendWarn()({ contextSpark: spark });
  return (
    <span className="row-spark tappable" role="button" tabIndex={0}
      aria-label={`what this session has cost — open the context graph for ${name}`}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); open(); } }}
      onClick={(e) => { e.stopPropagation(); open(); }}>
      {children}
      <ContextSparkline spark={spark} value />
      {/* Absent on a host that sends no `usedPts`: then the total stands beside the first curve. */}
      <SpendSparkline spark={spark} warn={warn} />
    </span>
  );
}

export interface PartsOf { id: string; firstPrompt?: string; lastPrompt?: string; followUp?: FollowUp; contextSpark?: ContextSpark }

/** The picked parts this session has, stacked; nothing at all when it has none. `onOpen`: where the row around them is not
 *  itself the door (an Agents card, whose head is): a tap on the words opens the session as the head does. */
export function SessionParts({ s, name, picks, before, onOpen }: { s: PartsOf; name: string; picks: readonly RowPick[]; before?: () => void; onOpen?: () => void }) {
  const said = promptPairParts(s);
  const prompts = picks.includes("prompts") && !!(said.first || said.now), flag = picks.includes("flag") && s.followUp;
  const spark = picks.includes("curves") && curvesDrawn(s.contextSpark) ? s.contextSpark : null;
  if (!prompts && !flag && !spark) return null;
  return (
    <span className="sess-parts" onClick={onOpen}>
      {prompts && <PromptPair firstPrompt={s.firstPrompt} lastPrompt={s.lastPrompt} />}
      {flag && <FollowUpLine f={flag} />}
      {spark && <SessionCurves id={s.id} name={name} spark={spark} before={before} />}
    </span>
  );
}
