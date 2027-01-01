/**
 * Where the prompt pad's notes went (R-queue-030): one card on the launcher that stays until it is
 * answered, with a way to exactly those rows in each repo. Notes that could not leave are the line
 * under it (`features/padleft`), which opens them.
 */
import { NotebookPen } from "lucide-react";
import { repoShown } from "@waterplane/shared";
import { core, useStore } from "../../sdk";
import { baseName } from "../../format";
import { Button, RowTitle } from "../../kit";
import { PadLeftLine, padLeft } from "../../features/padleft";
import { answerPadMoved, padMoved } from "../queue/usePadMove";
import { movedByRepo, padMovedWords } from "../queue/padMove";

export function PadMovedRow() {
  const doc = useStore(padMoved), left = useStore(padLeft);
  const nameOf = (dir: string): string => { const r = core().world.repoForCwd(dir); return r ? repoShown(r) : baseName(dir); };
  return (
    <>
      {doc.rows.length > 0 && (
        <div className="wn-row">
          <div className="wn-head"><NotebookPen size={16} /><RowTitle>{padMovedWords(doc.rows.length, left.notes.length > 0 || left.unread !== null)}</RowTitle></div>
          <div className="wn-acts">
            {movedByRepo(doc).map((g) => (
              <Button key={g.repoDir} title={`opens the backlog on ${g.ids.length === 1 ? "this one" : `these ${g.ids.length}`}`}
                onClick={() => core().nav.openBacklogCut(g.repoDir, g.ids, "from the Pad")}>{g.ids.length} in {nameOf(g.repoDir)}</Button>
            ))}
            <Button variant="primary" title="puts this away; the notes stay in the backlogs" onClick={answerPadMoved}>ok</Button>
          </div>
        </div>
      )}
      <PadLeftLine />
    </>
  );
}
