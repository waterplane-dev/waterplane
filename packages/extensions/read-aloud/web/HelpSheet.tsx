/**
 * "How read aloud works": one page to read, opened from the player and from the settings. What it says of this
 * desktop is the last status, looked at once more on opening; the words are `helpWords.ts`'s.
 */
import { useEffect } from "react";
import { CircleHelp } from "lucide-react";
import { useConnStatus, useStore } from "@waterplane/sdk";
import { Button, Sheet } from "@waterplane/kit";
import { helpWords } from "./helpWords.ts";
import { closeHelp, helpOverVoice } from "./state.ts";
import { openVoice, refreshVoice, voiceStatus } from "./voice/state.ts";
import "./readaloud.css";

export function HelpSheet() {
  const s = useStore(voiceStatus), online = useConnStatus() === "open", overVoice = useStore(helpOverVoice);
  useEffect(() => { if (online) void refreshVoice(); }, [online]);
  return (
    <Sheet title="How read aloud works" icon={<CircleHelp size={18} />} onClose={closeHelp}>
      <div className="sheet-scroll rap-help">
        {helpWords(s).map(({ title, lines, door }) => (
          <section key={title}>
            <h2 className="section">{title}</h2>
            {lines.map(({ lead, text }) => <p key={lead ?? text}>{lead && <strong>{lead}:</strong>} {text}</p>)}
            {door && <Button onClick={overVoice ? closeHelp : openVoice}>{door}</Button>}
          </section>
        ))}
      </div>
    </Sheet>
  );
}
