/** The Podcast screen: a new episode or what is being made, the newest one, one every morning, and the older ones. The player stands at its foot. */
import { useEffect, useLayoutEffect } from "react";
import { AudioLines, Podcast } from "lucide-react";
import { dateText, useBackStep, useConnStatus, useDateFmt, useStore } from "@waterplane/sdk";
import { Button, Empty, Hint, Sheet, useNow } from "@waterplane/kit";
import type { EpisodeHead } from "../shared/wire.mts";
import { Daily } from "./Daily.tsx";
import { EpisodeCard, PlayButton, RemoveButton, RowWhy } from "./EpisodeCard.tsx";
import { EpisodeForm, MakeFoot } from "./NewEpisode.tsx";
import { PlayerPanel } from "./PlayerPanel.tsx";
import { playing } from "./player.ts";
import { closePodcast, formOpen, onScreen, opened, refresh, status, trouble } from "./state.ts";
import { Top } from "./Top.tsx";
import { olderLine } from "./words.ts";
import "./podcast.css";

function Older({ rows }: { rows: readonly EpisodeHead[] }) {
  const now = useNow(60_000), on = useStore(playing)?.id;
  useDateFmt();
  return (
    <section className="pc-older" aria-label="older episodes">
      <h2 className="pc-head">Older episodes</h2>
      {rows.map((e) => (
        <div key={e.id}>
          <div className="pc-old">
            <button className="pc-ch-main" title="open this episode" onClick={() => opened.set(e.id)}>
              <span className="pc-ch-text"><span className="pc-ch-title">{e.title}</span><span className="pc-ch-sub">{olderLine(e, now, dateText)}</span></span>
            </button>
            {e.id === on ? <span className="pc-inplayer" role="img" aria-label="in the player"><AudioLines size={18} /></span> : e.ms !== null && <PlayButton head={e} />}
            <RemoveButton head={e} />
          </div>
          <RowWhy head={e} />
        </div>
      ))}
    </section>
  );
}

export function PodcastSheet() {
  const s = useStore(status), why = useStore(trouble), linked = useConnStatus() === "open", openId = useStore(opened), p = useStore(playing);
  useEffect(() => { if (linked) void refresh(); }, [linked]);
  const old = openId ? s?.episodes.find((e) => e.id === openId) : undefined, back = (): void => opened.set(null);
  useBackStep(!!old, back);
  const newest = s?.episodes[0], step = useStore(formOpen) && !!newest && !old, closeForm = (): void => formOpen.set(false);
  useBackStep(step, closeForm);
  // With no episode yet the form is the screen itself, not a step.
  const form = step || (!!s && !newest && s.job.state !== "running");
  // Before paint: the strip at the top and the player at the foot change places in one frame.
  useLayoutEffect(() => { onScreen.set(!form); return () => onScreen.set(false); }, [form]);
  const foot = form ? <MakeFoot s={s!} linked={linked} /> : p ? <PlayerPanel p={p} /> : undefined;
  return (
    <Sheet className="pc-sheet" title={old ? "Older episode" : step ? "New episode" : "Podcast"} icon={<Podcast size={18} />} onClose={old ? back : step ? closeForm : closePodcast} footer={foot}>
      <div className="sheet-scroll pc-body" key={step ? "new" : old?.id ?? ""}>
        {!linked && s && <Hint tone="warn">No connection to the desktop. This is what it said last.</Hint>}
        {!s && (why ? <><Hint tone="warn" role="status">{why}</Hint>{linked && <Button className="pc-again" onClick={() => void refresh()}>ask again</Button>}</>
          : <Empty>{linked ? "Asking the desktop…" : "The episodes are on the desktop, and there is no connection to it."}</Empty>)}
        {s && old && <EpisodeCard head={old} s={s} linked={linked} />}
        {s && !old && !step && <Top s={s} />}
        {s && !old && !step && !newest && <p className="pc-intro">An episode tells you what your agents built, why it was built that way, and what was hard. You listen; nothing has to be read.</p>}
        {s && form && <EpisodeForm s={s} linked={linked} />}
        {s && !old && !step && (
          <>
            {newest && <EpisodeCard head={newest} s={s} linked={linked} underTop />}
            <Daily s={s} linked={linked} />
            {s.episodes.length > 1 && <Older rows={s.episodes.slice(1)} />}
          </>
        )}
      </div>
    </Sheet>
  );
}
