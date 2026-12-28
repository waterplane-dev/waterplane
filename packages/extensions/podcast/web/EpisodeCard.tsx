/** One episode: what it covers, one big play, its chapters, and what is left for the person to decide. The newest one stands on top of the
 *  screen; an older one is the same card on a page of its own. */
import { useEffect } from "react";
import { Check, Loader2, Play, Trash2 } from "lucide-react";
import { core, dateText, featureSheetId, isExtensionEnabled, useDateFmt, useStore } from "@waterplane/sdk";
import { Button, Hint, useBusy, useNow } from "@waterplane/kit";
import type { EpisodeHead, Status } from "../shared/wire.mts";
import { ChapterRow } from "./ChapterRow.tsx";
import { JobLine } from "./JobLine.tsx";
import { onChapter } from "./formLogic.ts";
import { playOrder } from "./playerLogic.ts";
import { places, playEpisode, playing } from "./player.ts";
import { deeperAsk, justMade, loadEpisode, readings, remove, rowWhy, speak, speakWhy, unfolded } from "./state.ts";
import { sinceLine } from "./words.ts";

/** Read aloud speaks the episodes, so its settings are where a voice comes from. */
const VOICES = "read-aloud";
export function VoiceDoor() {
  const on = isExtensionEnabled(VOICES);
  return on ? <Button onClick={() => core().nav.open(featureSheetId(VOICES, "voice"))}>set up the voice</Button>
    : <Button onClick={() => core().nav.open("settings")}>open Settings, to switch on Read aloud</Button>;
}

/** Play it, or go on where it was left. Once it is in the player its keys are there, and this one is not drawn. */
export function PlayButton({ head, big }: { head: EpisodeHead; big?: boolean }) {
  const place = useStore(places)[head.id], [busy, run] = useBusy(), waits = busy !== null, size = big ? 22 : 18;
  const word = waits ? "getting the sound…" : place ? "go on" : "play";
  const sign = waits ? <Loader2 size={size} className="spin" /> : <Play size={size} />;
  const tap = (): void => void run(() => playEpisode(head.id));
  return big ? <Button variant="primary" className="pc-bigplay" onClick={tap}>{sign} {word}</Button>
    : <Button className="pc-rowkey" title={`${word}: ${head.title}`} onClick={tap}>{sign}</Button>;
}

export function RemoveButton({ head }: { head: EpisodeHead }) {
  const [busy, run] = useBusy();
  return <Button className="pc-rowkey" title={busy !== null ? "removing…" : `remove this episode from the desktop: ${head.title}`} onClick={() => void run(() => remove(head))}>{busy !== null ? <Loader2 size={18} className="spin" /> : <Trash2 size={18} />}</Button>;
}
export function RowWhy({ head }: { head: EpisodeHead }) {
  const w = useStore(rowWhy);
  return w?.id === head.id ? <Hint tone="warn" role="status">{w.why}</Hint> : null;
}

/** Why some of it has no sound, and what gives it one: a voice first where there is none, else a tap. */
function NoSound({ head, why, s, linked }: { head: EpisodeHead; why: string; s: Status; linked: boolean }) {
  const refused = useStore(speakWhy), [busy, run] = useBusy();
  return (
    <>
      <Hint tone="warn">{why}</Hint>
      {s.voiceWhy ? <VoiceDoor /> : linked && s.job.state !== "running" && <Button onClick={() => void run(() => speak(head.id))}>{busy !== null ? "starting…" : "make the sound"}</Button>}
      {refused?.id === head.id && <Hint tone="warn" role="status">{refused.why}</Hint>}
    </>
  );
}

/** `underTop`: `Top` stands above it, and says what is being made. */
export function EpisodeCard({ head, s, linked, underTop = false }: { head: EpisodeHead; s: Status; linked: boolean; underTop?: boolean }) {
  const inPlayer = useStore(playing)?.id === head.id, made = useStore(justMade) === head.id, open = useStore(unfolded);
  const reading = useStore(readings).get(head.id), asked = useStore(deeperAsk), e = reading?.episode ?? null, now = useNow(60_000);
  useDateFmt();
  useEffect(() => { void loadEpisode(head.id); }, [head.id, head.chapters, head.ms, linked]);
  const job = s.job, here = job.state === "running" && job.episodeId === head.id;
  return (
    <section className="pc-card" aria-label={head.title}>
      <div className="pc-card-head">
        <div className="pc-card-text">{made && <p className="pc-fresh" role="status"><Check size={16} /> It is ready</p>}<h2 className="pc-title">{head.title}</h2><p className="pc-sub">{sinceLine(head, now, dateText)}</p></div>
        <RemoveButton head={head} />
      </div>
      <RowWhy head={head} />
      {head.ms !== null && !inPlayer && <PlayButton head={head} big />}
      {here && !underTop && !onChapter(job, asked, open, head.id) && <JobLine job={job} />}
      {e?.soundWhy && !here && <NoSound head={head} why={e.soundWhy} s={s} linked={linked} />}
      {!e && (reading?.why ? <Hint tone="warn" role="status">{reading.why}</Hint> : <Hint>{linked ? "Reading the chapters…" : "The chapters are on the desktop, and there is no connection to it."}</Hint>)}
      {e && <div className="pc-chapters">{playOrder(e.list).map((i) => <ChapterRow key={i} e={e} index={i} s={s} linked={linked} />)}</div>}
      {e && e.open.length > 0 && <div className="pc-open"><h3 className="pc-label">Waiting for you</h3><ul>{e.open.map((o) => <li key={o}>{o}</li>)}</ul></div>}
      {e && <Hint>Written by {e.writtenBy}.{e.leftOut ? ` ${e.leftOut}` : ""}</Hint>}
    </section>
  );
}
