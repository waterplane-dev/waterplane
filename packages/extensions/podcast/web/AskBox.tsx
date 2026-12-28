/**
 * A question to the voices in one's own words, typed or spoken: at the foot of the player about what is on, and on a chapter about that one.
 * Spoken: tap the microphone, say it, tap again, and it is asked. While somebody asks, the episode is still; without a question it goes on.
 */
import { useEffect, useRef, useState } from "react";
import { Loader2, SendHorizontal } from "lucide-react";
import { useLatest, useStore } from "@waterplane/sdk";
import { Button, Hint, PromptComposer, VoiceButton, useBusy, useVoice, type Voice } from "@waterplane/kit";
import { QUESTION_MAX } from "../shared/wire.mts";
import { askNow, beginAsk, leaveAsk, micBusy, type About } from "./player.ts";
import { askBoxOnChapter, askWhy, HERE, questions, setQuestion } from "./state.ts";

/** Long enough for the tap that goes from the box to the microphone, and for the microphone to be asked for. */
const LEFT_MS = 300, MIC_MS = 1000;
/** A recording that could not be read for this long is no longer "now": its words stay in the box, to be asked with a tap. */
const SPOKEN_MS = 45_000;

/** `on` never changes while it is mounted, so a dictated word cannot land in another box. `says`: who answers and what that costs. */
export function AskBox({ on, id, about, placeholder, says, linked = true, autoFocus }: { on: string; id: string; about: About | null; placeholder: string; says: string; linked?: boolean; autoFocus?: boolean }) {
  const text = useStore(questions)[on] ?? "", why = useStore(askWhy), [busy, run] = useBusy();
  const [focused, setFocused] = useState(false), [near, setNear] = useState<false | "box" | "mic">(false);
  const voice = useVoice({ read: () => questions.get()[on] ?? "", write: (t) => setQuestion(on, t), key: () => on, ...(on === HERE ? { home: "podcast-ask" } : {}) });
  const begin = (by: "box" | "mic"): void => { beginAsk(id, by === "mic"); setNear(by); };
  const over = text.length - QUESTION_MAX, asking = focused || voice.pending || text.trim() !== "";

  useEffect(() => {
    if (!near || asking) return;
    // As long as the phone asks whether the app may use the microphone, nobody has left.
    const t = setInterval(() => { if (micBusy()) return; setNear(false); leaveAsk(); }, near === "mic" ? MIC_MS : LEFT_MS);
    return () => clearInterval(t);
  }, [near, asking]);
  // It opened, so the phone's question about it is answered: when it closes on nothing, the episode goes on at once.
  useEffect(() => { if (voice.listening) setNear((n) => (n === "mic" ? "box" : n)); }, [voice.listening]);
  const nearNow = useLatest(near);
  useEffect(() => () => { if (nearNow.current) leaveAsk(); }, [nearNow]);

  const send = async (): Promise<void> => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); // the keyboard goes: now it is listened to
    setNear(false);
    await askNow(on, about);
  };
  // Two boxes at once would be two microphones: the one at the foot steps aside for a chapter's.
  useEffect(() => { if (on === HERE) return; askBoxOnChapter.set(true); return () => askBoxOnChapter.set(false); }, [on]);
  const before = useRef("");
  /** The second tap sends what was said. Words that came to nothing send nothing, also not what was typed before. */
  const mic: Voice = { ...voice, toggle: () => {
    if (!voice.listening) { before.current = questions.get()[on] ?? ""; begin("mic"); voice.toggle(); return; }
    const since = Date.now();
    void voice.finish().then((whole) => { if (whole === true && Date.now() - since < SPOKEN_MS && (questions.get()[on] ?? "") !== before.current) void run(send); });
  } };

  return (
    <div className="pc-ask">
      {why && (why.on === on || (why.on === null && on === HERE)) && <Hint tone="warn" role="status">{why.why}</Hint>}
      {/* Above the box: below it a phone's keyboard could cover the price. */}
      {over > 0 ? <Hint tone="warn">The question is {over} characters too long.</Hint>
        : !linked ? (near || text.trim()) && <Hint tone="warn">Asking needs the desktop, and there is no connection to it.</Hint>
        : voice.listening ? <Hint role="status">Say your question, then tap the microphone again. {says}</Hint>
        : (near || text.trim()) && <Hint>{says}</Hint>}
      <div className="pc-ask-row">
        <div className="pc-ask-box" onFocus={() => { setFocused(true); begin("box"); }} onBlur={() => setFocused(false)}>
          <PromptComposer inline rows={1} autoFocus={autoFocus} prompts={[text]} onChange={(p) => setQuestion(on, p[0] ?? "")} placeholder={placeholder} />
        </div>
        <VoiceButton voice={mic} idleTitle="Ask by voice: tap, say it, tap again" />
        {text.trim() !== "" && over <= 0 && linked && !voice.listening
          && <Button className="pc-asknow" title="ask it now" onClick={() => void run(send)}>{busy !== null ? <Loader2 size={18} className="spin" /> : <SendHorizontal size={18} />}</Button>}
      </div>
    </div>
  );
}
