/**
 * The session's message box above the picture while marking, on a phone (wide draws the session beside
 * it: `useAnnBeside`). The SAME draft as the session's box, so Send & run submits what is typed here.
 * Folded: one line with the draft's start and a worded "type" (the line alone read as a caption, owner
 * 2026-12-13). The mic is on the row in both states, opening the box so dictated words are seen; it is
 * the shared `DictateButton` (appends, absent without speech). Open/folded is remembered per device.
 */
import { useRef, useState } from "react";
import { ChevronDown, ChevronRight, MessageSquareText } from "lucide-react";
import { DictateButton, PromptComposer } from "../PromptComposer";
import { LS, lsBool, lsSet } from "../storage";

export function AnnPrompt({ prompt }: { prompt: { value: string; onChange: (next: string) => void } }) {
  const [open, setOpen] = useState(() => lsBool(LS.annPrompt, false));
  const setOpenSaved = (next: boolean) => { lsSet(LS.annPrompt, next ? "1" : "0"); setOpen(next); };
  const promptsRef = useRef<string[]>([prompt.value]);
  promptsRef.current = [prompt.value];
  const first = prompt.value.trim().split("\n")[0];
  return (
    <div className="ann-prompt">
      <div className="ann-prompt-row">
        <button className="ann-prompt-fold" onClick={() => setOpenSaved(!open)} aria-expanded={open}
          title={open ? "fold the message box away" : "show the session's message box — typed here, sent with the picture on Send & run"}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <MessageSquareText size={14} />
          <span className="ann-prompt-gist">{open ? "message for the session" : first || "message for the session — empty"}</span>
          <span className="ann-prompt-act">{open ? "hide" : "type"}</span>
        </button>
        <span className="ann-prompt-mic" onClickCapture={() => { if (!open) setOpenSaved(true); }}>
          <DictateButton boxKey="ann" prompts={promptsRef} onPrompts={(next) => prompt.onChange(next[0] ?? "")} />
        </span>
      </div>
      {open && (
        <PromptComposer inline rows={2} prompts={[prompt.value]} onChange={(next) => prompt.onChange(next[0] ?? "")}
          placeholder="Message for the session — Send & run sends it with the picture" />
      )}
    </div>
  );
}
