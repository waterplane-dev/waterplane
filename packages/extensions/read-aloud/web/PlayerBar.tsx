/**
 * What is being read, in one row at the top of every screen (a dock): the sentence on now, whose tap opens the player
 * screen, and the keys. On the player screen it steps aside, because the same keys stand there.
 */
import { useEffect, useState } from "react";
import { Loader2, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { useStore } from "@waterplane/sdk";
import { Button } from "@waterplane/kit";
import { isGoing, type Reading } from "./playerLogic.ts";
import { onPlayerScreen, player, reading } from "./player.ts";
import { openPlayer } from "./state.ts";
import { SHORT_OFFER, barKeys, lineOf, waitOf } from "./words.ts";
import "./readaloud.css";

/** A wait shorter than this is not worth a word. */
const WAIT_MS = 500;

/** `waitOf`, with the clock it needs. */
export function useWait(r: Reading | null): string | null {
  const waits = r?.status === "loading";
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!waits) return;
    const t = setTimeout(() => setLong(true), WAIT_MS);
    return () => { clearTimeout(t); setLong(false); };
  }, [waits]);
  return waitOf(r, waits && long);
}

/** `size`: of its sign. */
interface KeyProps { size?: number }
export const BackKey = ({ size = 18 }: KeyProps) => <Button title="back: this sentence again, or the one before" onClick={() => player.back()}><SkipBack size={size} /></Button>;
/** `rap-next`, like its empty place: the narrowest phones have no room for it in the strip. */
export const NextKey = ({ size = 18 }: KeyProps) => <Button className="rap-next" title="next sentence" onClick={() => player.tell({ t: "next" })}><SkipForward size={size} /></Button>;
/** A key's place while it leads nowhere: nothing is drawn, and no other key moves. */
export const NoKey = ({ next }: { next?: boolean }) => <span className={next ? "rap-nokey rap-next" : "rap-nokey"} />;
/** `wait`: what it waits for, from `useWait`. While it does, its sign turns; a tap still pauses. */
export function PlayKey({ r, wait, size = 18 }: KeyProps & { r: Reading; wait: string | null }) {
  const going = isGoing(r);
  return (
    <Button className="rap-play" title={going ? "pause" : r.status === "ended" ? "play it again" : "play"} onClick={() => player.toggle()}>
      {going && wait ? <Loader2 size={size} className="spin" /> : going ? <Pause size={size} /> : <Play size={size} />}
    </Button>
  );
}

export const useBarShown = (): boolean => {
  const on = useStore(reading) !== null, screen = useStore(onPlayerScreen);
  return on && !screen;
};

export function PlayerBar() {
  const r = useStore(reading), wait = useWait(r);
  if (!r) return null;
  const { back, next, full } = barKeys(r, wait), offer = r.offers[0];
  return (
    <div className="rap-bar" role="region" aria-label="read aloud">
      {/* Raw: it is the line itself, not a key; the whole width left of the keys is its target. */}
      <button className="rap-now" title="open the player: all the words, the speed and the voice" onClick={openPlayer}>
        {r.why ? <span className={r.tell ? "rap-why rap-news" : "rap-why"}>{r.why}</span>
          : <span className={`rap-line${wait ? " rap-quiet" : ""}`}>{r.status === "ended" ? "finished" : wait ?? lineOf(r)}</span>}
      </button>
      {r.status === "problem"
        ? offer && <Button className="rap-word" onClick={() => (r.tell ? openPlayer() : player.take(offer))}>{SHORT_OFFER[offer]}</Button>
        : (
          <>
            {full && <Button className="rap-word" title="read all of it, as it is written" onClick={() => player.pick("written")}>full text</Button>}
            {back && <BackKey />}
            <PlayKey r={r} wait={wait} />
            {next ? <NextKey /> : <NoKey next />}
          </>
        )}
      <Button className="rap-stopkey" title="stop reading aloud" onClick={() => player.tell({ t: "close" })}><X size={18} /></Button>
    </div>
  );
}
