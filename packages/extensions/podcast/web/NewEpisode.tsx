/**
 * "New episode", a step of its own over the list: what it is about, which projects, since when and how long; the rest is folded away under
 * one line that says how it stands. It opens on what the last one was made with. The key that pays stays in sight at the foot.
 */
import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Sparkles } from "lucide-react";
import { useStore } from "@waterplane/sdk";
import { Button, FilterChip, Hint, PromptComposer, RadioRows, VoiceButton, useBusy, useVoice } from "@waterplane/kit";
import { ASPECTS, MINUTES, type Choices, type Status } from "../shared/wire.mts";
import { VoiceDoor } from "./EpisodeCard.tsx";
import { spanOf, spansFor, tickedRepos, toggleAspect, toggleRepo, whyNot } from "./formLogic.ts";
import { choices, draftStore, lookForWork, make, makeWhy, setChoices, work } from "./state.ts";
import { SPAN_LINE, SPAN_WORDS, canWrite, footLine, moreLine, sumOf, workWords, writerOf } from "./words.ts";

const set = (to: Partial<Choices>): void => setChoices({ ...choices(), ...to });

/** Reads and writes the note's own store, so dictated words land behind what stands there. */
function NoteMic() {
  return <VoiceButton voice={useVoice({ read: () => choices().note, write: (note) => set({ note }), home: "podcast-note" })} />;
}

function More({ s, c }: { s: Status; c: Choices }) {
  const [open, setOpen] = useState(false), writers = s.writers.filter(canWrite);
  return (
    <>
      {/* Raw: a row of two lines, not a key. */}
      <button className="pc-fold" aria-expanded={open} title={open ? "fold these away" : "change who speaks, who writes, or add your own words"} onClick={() => setOpen(!open)}>
        <span className="pc-ch-text"><span className="pc-ch-title">More</span><span className="pc-ch-sub">{open ? "who speaks, who writes, your own words" : moreLine(c, writerOf(s, c.writer))}</span></span>
        {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
      </button>
      {open && (
        <>
          <h3 className="pc-label">Who speaks</h3>
          <div className="fchips wrap">
            <FilterChip clears={false} on={c.voices === "two"} onClick={() => set({ voices: "two" })}>one explains, one asks</FilterChip>
            <FilterChip clears={false} on={c.voices === "one"} onClick={() => set({ voices: "one" })}>one voice</FilterChip>
          </div>
          {writers.length > 0 && <><h3 className="pc-label">Who writes</h3>
            <RadioRows label="who writes" value={c.writer} onChange={(writer) => set({ writer })} options={writers.map((w) => ({ key: w.choice, label: w.name, note: w.price ?? "what it costs is not known" }))} /></>}
          <h3 className="pc-label">In your own words, if you like</h3>
          <div className="pc-ask-row">
            <div className="pc-ask-box"><PromptComposer inline rows={2} prompts={[c.note]} onChange={(p) => set({ note: p[0] ?? "" })} placeholder="For example: only the login, and why it works that way" /></div>
            <NoteMic />
          </div>
        </>
      )}
    </>
  );
}

export function EpisodeForm({ s, linked }: { s: Status; linked: boolean }) {
  const c = useStore(draftStore) ?? s.last, w = useStore(work), some = s.episodes.length > 0, span = spanOf(c, some);
  const here = w?.span === span ? w : null, rows = here?.projects ?? null, ticked = rows ? tickedRepos(c, rows) : [];
  useEffect(() => { if (linked) void lookForWork(); }, [span, linked]);
  return (
    <div className="pc-card pc-fields">
      {s.voiceWhy && <><Hint tone="warn">It will be there to read, without a sound. {s.voiceWhy}</Hint><VoiceDoor /></>}
      <h3 className="pc-label">What it is about</h3>
      <div className="fchips wrap">{ASPECTS.map((a) => <FilterChip key={a.id} clears={false} on={c.aspects.includes(a.id)} onClick={() => setChoices(toggleAspect(choices(), a.id))}>{a.name}</FilterChip>)}</div>
      <h3 className="pc-label">Projects with work {SPAN_LINE[span]}</h3>
      {here?.why ? <><Hint tone="warn" role="status">{here.why}</Hint><Button onClick={() => void lookForWork(true)}>look again</Button></>
        : !rows ? <Hint>{linked ? "Looking…" : "The desktop knows them, and there is no connection to it."}</Hint>
        : rows.length > 0 && <div>{rows.map((p) => (
          <label key={p.id} className="pc-check">
            <input type="checkbox" checked={ticked.includes(p.id)} onChange={() => setChoices(toggleRepo(choices(), rows, p.id))} />
            <span className="pc-check-text"><span>{p.name}</span><span className="pc-ch-sub">{workWords(p)}</span></span>
          </label>
        ))}</div>}
      <h3 className="pc-label">From when on</h3>
      <div className="fchips wrap">{spansFor(some).map((id) => <FilterChip key={id} clears={false} on={span === id} onClick={() => set({ span: id })}>{SPAN_WORDS[id]}</FilterChip>)}</div>
      <h3 className="pc-label">How long</h3>
      <div className="fchips wrap">{MINUTES.map((m) => <FilterChip key={m} clears={false} on={c.minutes === m} onClick={() => set({ minutes: m })}>{m} minutes</FilterChip>)}</div>
      <More s={s} c={c} />
    </div>
  );
}

/** The foot of the form: where the words go, and the key that pays for it with the sum on it; or why it cannot be made. */
export function MakeFoot({ s, linked }: { s: Status; linked: boolean }) {
  const c = useStore(draftStore) ?? s.last, w = useStore(work), refused = useStore(makeWhy), [busy, run] = useBusy();
  const span = spanOf(c, s.episodes.length > 0), writer = writerOf(s, c.writer), sum = writer && sumOf(writer), not = whyNot(c, w?.span === span ? w.projects : null, s, linked);
  return (
    <div className="pc-foot">
      {refused && <Hint tone="warn" role="status">{refused}</Hint>}
      {not ? <Hint tone="warn">{not}</Hint> : <>
        {writer && <Hint>{footLine(writer)}</Hint>}
        <Button variant="primary" onClick={() => void run(make)}>{busy !== null ? <Loader2 size={18} className="spin" /> : <Sparkles size={18} />} {busy !== null ? "starting…" : `make the episode${sum ? `, ${sum}` : ""}`}</Button>
      </>}
    </div>
  );
}
