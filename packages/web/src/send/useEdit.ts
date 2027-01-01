/** The half of the sheet that depends on what it was opened ON (`sendIntent/editOpened.ts`): whether anything changed, why it can't be saved, the button's words, the way out, and what `itemSlot.ts` adds. */
import type { Intent } from "@waterplane/shared";
import { itemEdits } from "../core/send/editReceipt";
import { dropParkedEdit } from "../core/send/parkedEdit.ts";
import { resendable, unsentBlocker, unsentLabel } from "../core/send/unsentEdit.ts";
import { footVerbs, useItemSlot, type ItemParts, type ItemRef, type ItemVerb } from "../itemSlot";
import { useStore } from "../sdk/store";
import { editBlocker, editChanges, editLabel, editTouched, ruleBlocker, sendBlocker, sendLabel, type SendEdit, type SendIntent, type SendNames } from "../sendIntent";
import type { SendSheetProps } from "./sendSheetTypes";
import { useLeaveEdit } from "./useLeaveEdit";

const refOf = (e: SendEdit): ItemRef => ({ kind: e.kind, id: e.kind === "item" ? e.row.id : e.id });

export interface EditModel {
  blocker: string | null; label: string; touched: boolean;
  leave(): void;
  item: ItemRef | null; parts: ItemParts | null;
  /** The footer while nothing was changed. */
  verbs: ItemVerb[];
  /** Open on a message only a tap here sends again: cancel and Send stand in the verbs' place from the start. */
  resend: boolean;
}

export function useEdit({ seed, outbox, online, onClose }: SendSheetProps, intent: SendIntent, editing: Intent | null, preview: number | null, names: SendNames, draftKey: string, busy: boolean): EditModel {
  const edit = seed.edit, parts = useItemSlot(), edits = useStore(itemEdits);
  const touched = !!edit && editTouched(editChanges(intent, edit)), item = edit ? refOf(edit) : null;
  const resend = edit?.kind === "unsent" && resendable(edit, outbox, Date.now());
  return {
    blocker: edit?.kind === "item" ? editBlocker(intent, edit, editing, preview, { online, edits })
      : edit?.kind === "rule" ? ruleBlocker(intent, editing, preview, online)
        : edit ? unsentBlocker(intent, edit, outbox, preview, editing) : sendBlocker(intent, preview, editing),
    label: edit?.kind === "unsent" ? unsentLabel(intent, edit, outbox, names, preview) : edit ? editLabel(intent, edit, preview) : sendLabel(intent, names, preview),
    // Leaving is the person's answer: what was changed is thrown away, on disk too.
    leave: useLeaveEdit(!!edit, touched, draftKey, () => { if (edit) dropParkedEdit(edit); onClose(); }),
    item, parts: item && parts, verbs: footVerbs(parts, item, touched || resend, busy), resend, touched: touched || (!!edit && busy),
  };
}
