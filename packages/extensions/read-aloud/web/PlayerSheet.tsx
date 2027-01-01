/**
 * The player's screen: all the words of the reading with the sentence on now marked, the three ways to read them, and
 * the keys with the speed. A tap on a sentence goes there. The marked sentence is kept in view, but never pulled away
 * from somebody who is scrolling.
 */
import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { CircleHelp, Headphones } from "lucide-react";
import { useStore } from "@waterplane/sdk";
import { Button, Empty, Hint, Sheet, ViewTabs } from "@waterplane/kit";
import { BackKey, NextKey, NoKey, PlayKey, useWait } from "./PlayerBar.tsx";
import { onPlayerScreen, player, reading, setSpeed, speed } from "./player.ts";
import { msLeft, paragraphsOf, type Reading } from "./playerLogic.ts";
import { closePlayer, openHelp } from "./state.ts";
import { openVoice } from "./voice/state.ts";
import { MODE_WORDS, OFFER_WORDS, SPEEDS, leftWords, moves, speedWords } from "./words.ts";
import { ONCE, byLine, tellLines } from "./tellWords.ts";
import type { Writer } from "../shared/writerName.mts";
import { READ_MODES } from "../shared/wire.mts";
import "./readaloud.css";

/** After a hand moved the text it stays where it is for this long. */
const HANDS_MS = 4000;

function Sentence({ r, i }: { r: Reading; i: number }) {
  const s = r.segments[i];
  if (!s?.show) return null;
  // An announcement has no words of its own on screen: what it announces is marked for it.
  const on = i === r.index || (i === r.index + 1 && !r.segments[r.index]?.show);
  const go = () => player.tell({ t: "jump", index: i });
  const key = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
  // A span, not a button: sentences run on in one paragraph, and a button does not break across lines.
  return <><span role="button" tabIndex={0} className={`rap-s${on ? " on" : ""}`} aria-current={on || undefined} onClick={go} onKeyDown={key}>{s.show}</span>{" "}</>;
}

function Words({ r }: { r: Reading }) {
  const box = useRef<HTMLDivElement>(null), hands = useRef(-HANDS_MS);
  useEffect(() => {
    if (performance.now() - hands.current < HANDS_MS) return;
    box.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [r.id, r.index, r.segments]);
  const moved = () => { hands.current = performance.now(); };
  return (
    <div className="rap-text" ref={box} data-scroll-own onTouchMove={moved} onWheel={moved}>
      {r.by && <p className="rap-by">{byLine(r.by.who, r.by.calls)}</p>}
      {paragraphsOf(r.segments, r.question).map((p) => (
        <div key={p.from}>
          {p.from === r.question && <h3 className="rap-label">The question</h3>}
          <p>{Array.from({ length: p.to - p.from }, (_, k) => <Sentence key={k} r={r} i={p.from + k} />)}</p>
        </div>
      ))}
    </div>
  );
}

/** Before the first summary: nothing was sent yet, and the first button sends it. */
function Tell({ who }: { who: Writer }) {
  return (
    <div className="rap-tell">
      {tellLines(who).map((l) => <p key={l.lead}><b>{l.lead}:</b> {l.text}</p>)}
      <Button variant="primary" onClick={() => player.take("agree")}>{OFFER_WORDS.agree}</Button>
      <Button onClick={() => player.take("written")}>{OFFER_WORDS.written}</Button>
      <Button onClick={() => player.take("writer")}>{OFFER_WORDS.writer}</Button>
      <Hint>{ONCE}</Hint>
    </div>
  );
}

function Foot({ r }: { r: Reading }) {
  const rate = useStore(speed), wait = useWait(r), { back, next } = moves(r);
  return (
    <div className="rap-foot">
      <div className="rap-how">
        <select className="rap-speed" aria-label="speed" value={rate} onChange={(e) => setSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => <option key={s} value={s}>{speedWords(s)}</option>)}
        </select>
        {/* Before there are words, what is waited for stands in their place. */}
        <span className="rap-left">{r.status === "ended" ? "finished" : r.segments.length ? wait ?? leftWords(msLeft(r, rate)) : ""}</span>
      </div>
      <div className="rap-keys">
        {back ? <BackKey size={22} /> : <NoKey />}
        <PlayKey r={r} wait={wait} size={28} />
        {next ? <NextKey size={22} /> : <NoKey />}
      </div>
    </div>
  );
}

export function PlayerSheet() {
  const r = useStore(reading), wait = useWait(r);
  // Before paint: the strip's room at the top and this screen change places in one frame.
  useLayoutEffect(() => { onPlayerScreen.set(true); return () => onPlayerScreen.set(false); }, []);
  const words = !!r?.segments.length;
  return (
    <Sheet
      className="rap-player" title="Player" icon={<Headphones size={18} />} onClose={closePlayer}
      actions={<>
        <Button title="how read aloud works" onClick={() => openHelp(false)}><CircleHelp size={18} /></Button>
        <Button title="the voice, and who writes the summaries" onClick={openVoice}>settings</Button>
      </>}
      head={r && r.turnId !== null ? (
        <ViewTabs label="how it is read" on={r.mode} onPick={(mode) => player.pick(mode)}
          tabs={READ_MODES.map((key) => ({ key, label: MODE_WORDS[key], busy: r.status === "preparing" }))} />
      ) : undefined}
      footer={r && r.status !== "problem" ? <Foot r={r} /> : undefined}
    >
      {!r && <Empty>Nothing is being read. Tap the headphones on an answer in the reader, or pick "Listen to the last answer" in a session's ☰ menu.</Empty>}
      {r?.tell && <Tell who={r.tell} />}
      {r?.why && !r.tell && (
        <div className="rap-stop" role="status">
          <Hint tone="warn">{r.why}</Hint>
          {r.offers.length > 0 && <div className="rap-offers">{r.offers.map((o) => <Button key={o} onClick={() => player.take(o)}>{OFFER_WORDS[o]}</Button>)}</div>}
        </div>
      )}
      {r && !words && !r.why && <Empty>{wait}</Empty>}
      {r && words && <Words r={r} />}
    </Sheet>
  );
}
