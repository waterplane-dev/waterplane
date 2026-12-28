/** "Keep my things first" (`keepThings.ts`): the button for a screen that asks to have this app's storage cleared, with what became of it and what clearing still ends. */
import { useState } from "react";
import { Check, Loader, Save } from "lucide-react";
import { Button, Explain, Hint } from "../kit/index.ts";
import { heldDictationIds, pumpDictations } from "../dictateQueue.ts";
import { STAYS_LOST } from "./clearing.ts";
import { keepThings, type KeepResult } from "./keepThings.ts";

const clips = async (): Promise<number> => { await pumpDictations().catch(() => {}); return heldDictationIds().size; };
export const KEEP_VERB = "Keep my things first";
/** The receipt. Pure, for its test. "There was none" only when nothing else is said to have stayed. */
export const keptWords = (r: KeepResult): string => [
  r.words ? `${r.words} ${r.words === 1 ? "unsent text is" : "unsent texts are"} now on the desktop, in the backlogs as rescued or on the pad.` : r.still.length ? "" : "There was no unsent text.",
  r.choices ? `${r.choices} settings of this phone wait there for its next pairing.` : "",
].filter(Boolean).join(" ");

export function KeepThings() {
  const [busy, setBusy] = useState(false), [said, setSaid] = useState<KeepResult | string | null>(null);
  const tap = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try { setSaid(await keepThings(clips)); } catch (e) { setSaid(`Not everything was kept: ${(e as Error).message}. Tap again.`); } finally { setBusy(false); }
  };
  const done = said !== null && typeof said !== "string" && !said.still.length;
  return (
    <div className="keep-things">
      <Hint>Before you clear the storage: what is only on this phone can go to the desktop.</Hint>
      {busy ? <Hint><Loader size={14} className="spin" /> moving it to the desktop…</Hint> : <Button onClick={() => void tap()}><Save size={14} /> {done ? "Keep them once more" : KEEP_VERB}</Button>}
      <div role="status">
        {typeof said === "string" && <Hint tone="warn">{said}</Hint>}
        {said && typeof said !== "string" && <>
          {keptWords(said) && <Hint>{done && <Check size={14} />} {keptWords(said)}</Hint>}
          {said.still.map((t) => <Hint key={t} tone="warn">{t}</Hint>)}
        </>}
      </div>
      <Explain of="clearing the storage" label="What clearing still ends">
        {STAYS_LOST.map((t) => <Hint key={t}>{t}</Hint>)}
      </Explain>
    </div>
  );
}
