/**
 * Settings › Tools, "Read aloud": which voice reads, and the way to the voice screen. The look at the desktop
 * starts nothing there. No row while the extension is off: its switch, with what it is, stands under Plugins.
 */
import { useEffect } from "react";
import { ChevronRight, Headphones } from "lucide-react";
import { useConnStatus, useExtensionEnabled, useStore } from "@waterplane/sdk";
import { SetCustom, SetNote } from "@waterplane/kit";
import { openVoice, refreshVoice, voiceProblem, voiceStatus } from "./voice/state.ts";
import { rowLine } from "./voice/voiceLogic.ts";

export function VoiceRow() {
  const s = useStore(voiceStatus), problem = useStore(voiceProblem);
  const online = useConnStatus() === "open", on = useExtensionEnabled("read-aloud");
  useEffect(() => { if (on && online) void refreshVoice(); }, [on, online]);
  if (!on) return null;
  return (
    <SetCustom id="read-aloud" label="">
      {/* Raw on purpose: the kit lends no such row; this is SetAction's own markup, so it looks and reads like one. */}
      <button className="set-act" onClick={openVoice}>
        <Headphones size={16} className="set-ico" />
        <span className="set-lbl">Read aloud</span>
        <ChevronRight size={16} className="set-go" />
      </button>
      <SetNote>{rowLine(s, online, problem)}</SetNote>
    </SetCustom>
  );
}
