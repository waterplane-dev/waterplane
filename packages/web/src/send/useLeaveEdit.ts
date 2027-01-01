/**
 * Leaving an item's edit without saving. Untouched, it just closes; touched, it asks first, from the arrow, from
 * *cancel* and from the phone's Back alike. Either way the draft goes with it: left behind, the item's words would
 * be somebody's half-written NEW message the next time the sheet opens.
 */
import { useEffect, useState } from "react";
import { askConfirm } from "../Confirm";
import { clearSheetDraft } from "../outbox";
import { useBackStep } from "../backStep";
import { useLatest } from "../sdk/hooks.ts";
import { EDIT_LEAVE_ASK } from "../sendIntent";

export function useLeaveEdit(on: boolean, touched: boolean, draftKey: string, onClose: () => void): () => void {
  /** A Back has taken the step already, and the question is up. "Keep editing" arms it again. */
  const [popped, setPopped] = useState(false);
  const leave = (): void => {
    if (!on) { onClose(); return; }
    const go = (): void => { clearSheetDraft(draftKey); onClose(); };
    if (!touched) { go(); return; }
    void askConfirm(EDIT_LEAVE_ASK).then((yes) => { if (yes) go(); else setPopped(false); });
  };
  // One commit after the sheet: a step armed as it mounts lands UNDER the sheet's own entry, and the Back that returns
  // from the annotator would pop it at once.
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(true), []);
  // Armed untouched as well: a Back that closed the sheet by the route alone would leave the draft.
  useBackStep(on && shown && !popped, () => setPopped(true));
  // After the pop has landed, never inside it: the pop goes on to name the screen it landed on, which is this sheet, and
  // a close made before that is undone (Back from an edit opened over "3 start together" left an empty screen).
  const leaveRef = useLatest(leave);
  useEffect(() => { if (popped) leaveRef.current(); }, [popped, leaveRef]);
  return leave;
}
