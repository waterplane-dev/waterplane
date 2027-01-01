/**
 * The round buttons under a box somebody writes a prompt in: earlier, newer, clear, dictate, photo, window, attach,
 * snippets. ONE row for the session's message box (`ComposeBar.tsx`) and the start page's (`core/start/StartBox.tsx`),
 * so a button never means two things. It draws and says why nothing moved; what each tap DOES is the box's.
 */
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { AppWindow, ArrowDown, ArrowUp, Camera, Paperclip, Quote, Trash2 } from "lucide-react";
import { VoiceButton } from "../../VoiceButton";
import { showToast } from "../../toast";
import type { Voice } from "../../useVoice";
import { canPickWindow, pickWindowShot } from "./windowShot";

/** Stop a tap from blurring the compose box (which would dismiss the keyboard). */
export const keepFocus = (e: ReactPointerEvent) => e.preventDefault();

export interface ComposeToolsProps {
  history: { count: number; idx: number; step(dir: -1 | 1): void };
  /** `empty`: nothing in the box. `run` is asked twice, `armed` between the two taps. */
  clear: { armed: boolean; empty: boolean; run(): void };
  voice: Voice;
  /** Why a file cannot go anywhere from this box, said by the tap; absent: it can. */
  noFiles?: string;
  onPhoto(): void;
  onAttach(): void;
  onWindow(shot: File): void;
  snippets: { open: boolean; toggle(): void };
  titles: { photo: string; attach: string; window: string };
  /** The box's own buttons, after the shared ones. */
  children?: ReactNode;
}

export function ComposeTools({ history, clear, voice, noFiles, onPhoto, onAttach, onWindow, snippets, titles, children }: ComposeToolsProps) {
  const withFiles = (run: () => void) => () => (noFiles ? showToast(noFiles) : run());
  return (
    <div className="compose-scroll">
      {/* Never greyed (CLAUDE.md): at an end of the history, or with an
          empty box, the tap says why nothing moved instead. */}
      <button className="mic" onPointerDown={keepFocus}
        onClick={() => history.count === 0 ? showToast("nothing sent yet — no earlier message to recall") : history.step(-1)}
        aria-label="Earlier" title="Previous sent command"><ArrowUp size={18} /></button>
      <button className="mic" onPointerDown={keepFocus}
        onClick={() => history.idx === -1 ? showToast("this is your draft — there is nothing newer") : history.step(1)}
        aria-label="Newer" title="Next sent command"><ArrowDown size={18} /></button>
      <button className={`mic ${clear.armed ? "on" : ""}`} onPointerDown={keepFocus}
        onClick={() => clear.empty ? showToast("the message box is already empty") : clear.run()}
        aria-label="Clear" title={clear.armed ? "Tap again to clear" : "Clear message box"}><Trash2 size={18} /></button>
      {/* Voice input: the one control every dictation surface draws
          (`VoiceButton.tsx`, where its states are argued). */}
      <VoiceButton voice={voice} onPointerDown={keepFocus} />
      <button className="mic" onPointerDown={keepFocus} onClick={withFiles(onPhoto)} aria-label="Photo" title={titles.photo}><Camera size={18} /></button>
      {/* Desktop browsers only (macOS/Windows web app): any window or screen,
          through the browser's own picker, attached exactly like a Cmd/Ctrl+V.
          Not drawn where the browser cannot capture (phone, the APK). */}
      {canPickWindow() && (
        <button className="mic" onPointerDown={keepFocus}
          onClick={withFiles(() => void pickWindowShot().then((r) => {
            if ("file" in r) onWindow(r.file);
            else if ("error" in r) showToast(r.error);
          }))}
          aria-label="Window" title={titles.window}><AppWindow size={18} /></button>
      )}
      <button className="mic" onPointerDown={keepFocus} onClick={withFiles(onAttach)} aria-label="Attach" title={titles.attach}><Paperclip size={18} /></button>
      <button className={`mic ${snippets.open ? "on" : ""}`} onPointerDown={keepFocus} onClick={snippets.toggle}
        aria-label="Snippets" title="Insert a saved snippet"><Quote size={18} /></button>
      {children}
    </div>
  );
}
