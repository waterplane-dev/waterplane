/**
 * THE copy button: it answers on itself, "copied" with a check for a moment. Never a toast alone, and never nothing: the eye is on the
 * button, and one that looks the same after the tap reads as broken (R-ui-149, skill ux §3). A refused clipboard is a toast that says how
 * to get the words anyway, since then nothing on the button did change.
 *
 * `useCopied` is the same answer for a button that is not a kit `Button`; for any other tap see `tapState.ts`.
 * `tools/tapshows.test.mjs` refuses a copy anywhere else.
 */
import { useCallback, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { copyText } from "../webapi/webapiClipboard.ts";
import { showToast } from "../toast.ts";
import { Button, type ButtonProps } from "./Button";
import { useFlash } from "./tapState.ts";

export const COPY_REFUSED = "The clipboard refused it here. Press and hold the words to select them.";

/** `[copied, copy]`: `copied` is true for a moment after a copy that landed. */
export function useCopied(refused = COPY_REFUSED): [boolean, (text: string) => Promise<boolean>] {
  const [copied, flash] = useFlash();
  const copy = useCallback(async (text: string) => {
    const ok = await copyText(text);
    if (ok) flash(); else showToast(refused);
    return ok;
  }, [flash, refused]);
  return [copied, copy];
}

export type CopyButtonProps = Omit<ButtonProps, "onClick" | "children"> & {
  /** What is copied; a function when it is put together at the tap. */
  text: string | (() => string);
  /** The words beside the icon ("copy link"). Absent: an icon alone, which needs a `title`. */
  label?: ReactNode;
  /** The label for the moment after ("copied"): say what else went along, when the button's own words do not. */
  done?: ReactNode;
  /** Said when the clipboard refused. */
  refused?: string;
  /** Icon size. `null`: words alone until it is copied, for a bar with no room to spare. */
  icon?: number | null;
  /** Runs at the tap, for the usage count. */
  onTap?: () => void;
};

export function CopyButton({ text, label, done = "copied", refused, icon = 16, onTap, title, ...rest }: CopyButtonProps) {
  const [copied, copy] = useCopied(refused);
  return (
    <Button {...rest} title={copied ? "copied" : title} onClick={() => { onTap?.(); void copy(typeof text === "function" ? text() : text); }}>
      {copied ? <Check size={icon ?? 16} /> : icon != null && <Copy size={icon} />}{label != null && <>{(copied || icon != null) && " "}{copied ? done : label}</>}
    </Button>
  );
}
