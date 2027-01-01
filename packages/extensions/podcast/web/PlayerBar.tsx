/** What is playing, in one row at the top of every other screen (a dock). A tap on the words opens the Podcast screen. */
import { useStore } from "@waterplane/sdk";
import { BackKey, PlayKey, StopKey, useSlow } from "./PlayerPanel.tsx";
import { lineAt, partOf, soundMs, soundOf } from "./playerLogic.ts";
import { playing } from "./player.ts";
import { onScreen, openPodcast } from "./state.ts";
import { GETTING, WAITING } from "./words.ts";
import "./podcast.css";

/** An episode that came to its end leaves the strip. */
export const useBarShown = (): boolean => {
  const p = useStore(playing), screen = useStore(onScreen);
  return p !== null && p.status !== "ended" && !screen;
};

export function PlayerBar() {
  const p = useStore(playing), part = partOf(p), slow = useSlow(p);
  if (!p || !part) return null;
  const on = soundOf(p), line = on ? on.lines[lineAt(on.lines, soundMs(p))]?.text : WAITING;
  return (
    <div className="pc-strip" role="region" aria-label="podcast">
      {/* Raw: it is the line itself, not a key; the whole width left of the keys is its target. */}
      <button className="pc-strip-now" title="open the podcast" onClick={openPodcast}>
        <span className={p.status === "problem" ? "pc-strip-why" : undefined}>{p.why ?? (slow ? GETTING : line ?? part.title)}</span>
      </button>
      <BackKey size={18} />
      <PlayKey p={p} size={18} />
      <StopKey />
    </div>
  );
}
