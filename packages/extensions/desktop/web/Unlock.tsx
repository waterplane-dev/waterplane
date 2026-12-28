/**
 * On a locked Linux desktop: the button that lifts the lock screen, or, while the phone may only watch,
 * what to do first. Behind a second tap, because the machine's own screen opens for whoever stands at it.
 * The picture then comes by itself; a refusal is said under the button.
 */
import { useState } from "react";
import { Loader, LockOpen } from "lucide-react";
import { ConfirmButton, RowSub, useBusy } from "@waterplane/kit";
import { client } from "./state.ts";
import { UNLOCK, UNLOCK_NEEDS_CONTROL, UNLOCK_SURE } from "./words.ts";

export function Unlock({ control }: { control: boolean }) {
  const [busy, run] = useBusy();
  const [why, setWhy] = useState<string | null>(null);
  if (!control) return <RowSub as="div">{UNLOCK_NEEDS_CONTROL}</RowSub>;
  const unlock = () => void run(async () => {
    setWhy(null);
    const r = await client.call("unlock", {});
    const note = r.ok ? (r.result.ok ? null : r.result.note ?? "The desktop did not unlock.") : r.error;
    setWhy(note);
  });
  return (
    <>
      <ConfirmButton className="key primary" confirm={UNLOCK_SURE} title="unlock the desktop, at the machine too" onConfirm={unlock}>
        {busy !== null ? <><Loader size={16} className="spin" /> unlocking…</> : <><LockOpen size={16} /> {UNLOCK}</>}
      </ConfirmButton>
      {why && <RowSub as="div">{why}</RowSub>}
    </>
  );
}
