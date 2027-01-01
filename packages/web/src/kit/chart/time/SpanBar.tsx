/** Above every chart of the desktop's history: how much time, and back and forward through it. */
import { ChevronLeft, ChevronRight } from "lucide-react";
import { datePattern, dayTimeText } from "@waterplane/shared";
import { Button } from "../../Button";
import { FilterChip } from "../../FilterChip";
import type { TimeSpan } from "./timeGeom.ts";
import { stretchWords } from "./timeWords.ts";
import { AGENT_SPANS } from "../../../agentCount";
import type { HistoryDoubt, TimeView } from "./useTimeView";

export const spanWords = (s: TimeSpan): string => stretchWords(s);

/** What was asked for and did not come: the charts still show something, and this says what. */
export function HistoryNote({ doubt, again }: { doubt: HistoryDoubt; again: () => void }) {
  if (!doubt) return null;
  return (
    <div className="tc-doubt"><p>
      {doubt === "span" ? "The stretch you picked could not be read. The charts still show the one before it."
        : "This stretch could not be read in finer steps, so the charts show the coarse ones."}
    </p><Button onClick={again}>try again</Button></div>
  );
}

export function SpanBar({ view, whole, older, oldest, busy = false }: { view: TimeView; whole: TimeSpan | null; older: boolean; oldest: number | null; busy?: boolean }) {
  return (
    <div className="tc-span">
      <div className="fchips tc-span-chips" role="group" aria-label="how much time the charts show">
        {AGENT_SPANS.map((s) => (
          <FilterChip key={s.key} on={view.key === s.key} clears={false} busy={busy && view.key === s.key} onClick={() => view.setKey(s.key)}>{s.label}</FilterChip>
        ))}
      </div>
      {whole && (
        <div className="tc-span-nav">
          <span className="tc-span-now">
            {spanWords(view.zoom ?? whole)}
            {!older && oldest != null && <> · recorded since {dayTimeText(oldest, datePattern())}</>}
          </span>
          {older && <Button onClick={() => view.step(-1)} title="the stretch before this one"><ChevronLeft size={14} aria-hidden="true" /> older</Button>}
          {view.end !== null && <Button onClick={() => view.step(1)} title="the stretch after this one">newer <ChevronRight size={14} aria-hidden="true" /></Button>}
          {view.end !== null && <Button onClick={view.now}>now</Button>}
        </div>
      )}
    </div>
  );
}
