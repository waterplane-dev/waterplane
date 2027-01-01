/** The way to throw the words away, in the sheet's head. Not while changing a time: that has no words of its own. */
import { X } from "lucide-react";
import { ConfirmButton } from "../Confirm";
import { Button } from "../kit/Button";
import { track } from "../usage";
import type { SendSheetModel } from "./useSendSheet";

export function HeadActions({ m }: { m: SendSheetModel }) {
  const { retime, onDiscard, onClose, parts, resend } = m;
  if (!onDiscard || retime) return null;
  const discard = () => { track("action:send.discard"); onDiscard(); onClose(); };
  // Open on something that waits, the slot's footer has its own, except where cancel and Send stand in its place.
  if (parts) {
    return !resend ? null : (
      <ConfirmButton className="key danger" confirm="Delete these words? They were not sent." onConfirm={discard}>
        <X size={16} /> delete
      </ConfirmButton>
    );
  }
  return <Button variant="danger" title="throw this message away — the words go too" onClick={discard}><X size={16} /> discard</Button>;
}
