/** One every morning: a switch and its time. It pays by itself, so it says so, and it is off until somebody switches it on. */
import { useState } from "react";
import { useStore } from "@waterplane/sdk";
import { Hint } from "@waterplane/kit";
import type { Status } from "../shared/wire.mts";
import { dailyWanted, dailyWhy, setDaily } from "./state.ts";
import { episodeCall, writerOf, writerWhy } from "./words.ts";

export function Daily({ s, linked }: { s: Status; linked: boolean }) {
  const why = useStore(dailyWhy), d = useStore(dailyWanted) ?? s.daily;
  /** The time while it is being typed; null = the one that is kept. */
  const [typed, setTyped] = useState<string | null>(null);
  const writer = writerOf(s, s.last.writer), nobody = writerWhy(s, s.last.writer);
  const keep = (): void => {
    if (typed !== null && /^\d\d:\d\d$/.test(typed) && typed !== d.at) void setDaily({ at: typed });
    setTyped(null);
  };
  return (
    <section className="pc-card" aria-label="every morning">
      <h2 className="pc-head">Every morning</h2>
      {nobody ? <Hint tone="warn">{nobody}</Hint> : <Hint>With the last episode's picks, on days with work.{writer ? ` ${episodeCall(writer)}` : ""}</Hint>}
      {linked ? (
        <div className="pc-daily">
          <label className="pc-check"><input type="checkbox" checked={d.on} onChange={(e) => void setDaily({ on: e.target.checked })} /><span className="pc-check-text">make one by itself at</span></label>
          <input className="search pc-time" type="time" aria-label="at what time" value={typed ?? d.at} onChange={(e) => setTyped(e.target.value)} onBlur={keep} />
        </div>
      ) : <Hint>{d.on ? `One is made by itself at ${d.at}.` : "It is off."} To change that, the desktop has to be there.</Hint>}
      {why && <Hint tone="warn" role="status">Not saved: {why}</Hint>}
    </section>
  );
}
