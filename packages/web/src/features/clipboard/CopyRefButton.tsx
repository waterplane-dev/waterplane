/** "copy + ref": the picked words with this session's reference, answered on the button (R-ui-149). */
import { AtSign, Check } from "lucide-react";
import { Button, useFlash } from "../../kit";
import { copySessionRef } from "./actions";

export function CopyRefButton({ picked, icon = 16 }: { picked: () => string | undefined; icon?: number }) {
  const [copied, flash] = useFlash();
  return (
    <Button title={copied ? "copied" : "copy with this session's reference — to paste into another session"}
      onClick={() => void copySessionRef(picked(), true).then((ok) => { if (ok) flash(); })}>
      {copied ? <><Check size={icon} /> copied</> : <><AtSign size={icon} /> copy + ref</>}
    </Button>
  );
}
