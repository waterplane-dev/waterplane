/** The re-time banner and the past-the-budget verb. Split from `SendSheet.tsx` (docs/notes/send-architecture.md). */
import { Play } from "lucide-react";
import { ConfirmButton } from "../Confirm";
import { track } from "../usage";
import { pastBudgetConfirm, pastBudgetLabel, pastBudgetNote, retimeHeldWords, retimeReleases } from "../sendIntent";
import type { SendSheetModel } from "./useSendSheet";
import { Hint } from "../kit/Hint";

export function RetimeHint({ m }: { m: SendSheetModel }) {
  const {
    budgetHeld, onPastBudget, intents,
  } = m;
  const retime = m.retime as NonNullable<typeof m.retime>;
  const held = retimeReleases(retime.ids.filter((id) => intents.find((i) => i.id === id)?.manual).length, retime.ids.length);
  return (
    <Hint>
      A new time for {retime.ids.length === 1 ? "this item. It keeps its" : `these ${retime.ids.length} items. Each keeps its`} words,
      where it goes and its place in the list.
      {held && <div style={{ marginTop: 6 }}>{held}</div>}
      {budgetHeld && budgetHeld.ids.length > 0 && (<>
        <div style={{ marginTop: 6 }}>{retimeHeldWords(budgetHeld.note, budgetHeld.resumeAt, budgetHeld.ids.length)}</div>
        {onPastBudget && (
          <div style={{ marginTop: 6 }}>
            {pastBudgetNote(budgetHeld.ids.length, retime.ids.length)}
            <div className="annot-tools wrap" style={{ marginTop: 6 }}>
              <ConfirmButton confirm={pastBudgetConfirm(budgetHeld.ids.length)} title={pastBudgetNote(budgetHeld.ids.length, retime.ids.length)}
                onConfirm={() => { track("action:send.retime.pastbudget"); onPastBudget(budgetHeld.ids); }}>
                <Play size={14} /> {pastBudgetLabel(budgetHeld.ids.length)}
              </ConfirmButton>
            </div>
          </div>
        )}
      </>)}
    </Hint>
  );
}
