/** The player at the foot of the Podcast screen: the line that is spoken now, the keys under it where a thumb finds them, and the box to ask the
 *  voices something. Low, so that the chapters above it stay in reach; where in the chapter it is stands on the chapter's own row. */
import { useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play, RotateCcw, SkipBack, SkipForward, X } from "lucide-react";
import { useConnStatus, useStore } from "@waterplane/sdk";
import { Button, Hint } from "@waterplane/kit";
import { AskBox } from "./AskBox.tsx";
import { hasNext, isGoing, lineAt, msLeft, partOf, soundMs, soundOf, type Playing } from "./playerLogic.ts";
import { press, setSpeed, speed } from "./player.ts";
import { askBoxOnChapter, HERE, status } from "./state.ts";
import { GETTING, SPEEDS, WAITING, minutesWord, questionCall, writerOf, writerWhy } from "./words.ts";

/** Is a sound waited for so long that it needs a word? Between two chapters, or two lines of an answer, it is only a moment. */
export function useSlow(p: Playing | null): boolean {
  const waits = p?.status === "loading", [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waits) return;
    const t = setTimeout(() => setSlow(true), 500);
    return () => { clearTimeout(t); setSlow(false); };
  }, [waits]);
  return waits && slow;
}

export function PlayKey({ p, size }: { p: Playing; size: number }) {
  const going = isGoing(p);
  return (
    <Button className="pc-playkey" title={going ? "pause" : p.status === "ended" ? "play it again" : "play"} onClick={() => press({ t: "toggle" })}>
      {p.status === "loading" || p.status === "waiting" ? <Loader2 size={size} className="spin" /> : going ? <Pause size={size} /> : <Play size={size} />}
    </Button>
  );
}
export const BackKey = ({ size }: { size: number }) => <Button className="pc-back15" title="15 seconds back" aria-label="15 seconds back" onClick={() => press({ t: "back" })}><RotateCcw size={size} /><span>15</span></Button>;
export const StopKey = () => <Button className="pc-stopkey" title="close the player; it goes on from here next time" onClick={() => press({ t: "close" })}><X size={18} /></Button>;

/** What is said now. A long line scrolls along with the voice, so its end is seen when it is heard. */
function Now({ p }: { p: Playing }) {
  const part = soundOf(p), ms = soundMs(p), i = part ? lineAt(part.lines, ms) : -1, line = part?.lines[i], box = useRef<HTMLParagraphElement>(null);
  const from = line?.ms ?? 0, to = part?.lines[i + 1]?.ms ?? part?.ms ?? 0, through = to > from ? (ms - from) / (to - from) : 0;
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = (el.scrollHeight - el.clientHeight) * Math.min(1, Math.max(0, through * 1.4 - 0.2));
  }, [through, i]);
  if (p.status === "problem") return <Hint tone="warn" role="status">{p.why}</Hint>;
  if (p.status === "ended") return <p className="pc-now">That was all of it.</p>;
  if (p.aside && !line) return <p className="pc-now" role="status">{WAITING}</p>;
  return line ? <p className="pc-now" ref={box}>{line.text}</p> : null;
}

export function PlayerPanel({ p }: { p: Playing }) {
  const rate = useStore(speed), s = useStore(status), linked = useConnStatus() === "open", elsewhere = useStore(askBoxOnChapter), part = partOf(p), a = p.aside, slow = useSlow(p);
  if (!part) return null;
  const writer = s ? writerOf(s, s.last.writer) : undefined, two = p.parts.some((c) => c.lines.some((l) => l.who === "B"));
  const sounds = soundOf(p), nobody = s ? writerWhy(s, s.last.writer) : null;
  return (
    <div className="pc-player" role="region" aria-label="player">
      <div className="pc-player-head">
        <span className="pc-player-title">{a ? `You asked: ${a.question}` : part.title}</span>
        <span className="pc-left" role="status">{slow ? GETTING : p.status === "ended" || a ? "" : `${minutesWord(msLeft(p, rate))} left`}</span>
        <StopKey />
      </div>
      <Now p={p} />
      <div className="pc-bar" aria-hidden><i style={{ width: `${sounds ? Math.min(100, (soundMs(p) / sounds.ms) * 100) : 0}%` }} /></div>
      <div className="pc-keys">
        <select className="pc-speed" aria-label="speed" value={rate} onChange={(e) => setSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
        </select>
        <Button title={a ? "the answer again" : "this chapter again, or the one before"} onClick={() => press({ t: "step", by: -1 })}><SkipBack size={22} /></Button>
        <PlayKey p={p} size={24} />
        {/* The last chapter has none after it: its place stays, so that no other key moves. */}
        {hasNext(p) ? <Button title={a ? "back to the episode" : "next chapter"} onClick={() => press({ t: "step", by: 1 })}><SkipForward size={22} /></Button> : <span className="pc-nokey" />}
        <BackKey size={22} />
      </div>
      {nobody ? <Hint tone="warn">No questions right now: {nobody}</Hint>
        : writer && !elsewhere && <AskBox on={HERE} id={p.id} about={null} linked={linked} placeholder={two ? "Ask the two of them…" : "Ask about it…"} says={`${a ? "A new question ends this answer. " : ""}${questionCall(writer)}`} />}
    </div>
  );
}
