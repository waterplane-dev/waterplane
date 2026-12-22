/**
 * Time travel in the enlarged tile (R-plugins-068, owner 2026-12-05): the scrub control under the picture (a slider from
 * the oldest past picture to "now", with older/newer steps), the line saying when the shown past picture was on
 * screen, and "back to live". `useTileHistory` holds the view's state (component state, not a store: nothing else
 * reads it); `tileHistoryActions.ts` asks the desktop; the words and the index↔entry mapping are `tileHistoryLogic.ts`'s.
 *
 * While looking back the 2 s auto loop waits (`setTileLookingBack`), so no reading replaces what the person scrubbed
 * to; the status lines and the buttons below stay the live ones and the line says so. The list is re-read when the
 * sheet opens, on a live reading while at "now" that brought a new picture (or after 10 s), and when the person starts scrubbing.
 *
 * R-plugins-070: red marks under the slider say how much of the screen changed at each picture, and two hops
 * jump to the previous / next EVENT (a run of change, `tileEventsLogic.ts`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, SkipForward } from "lucide-react";
import type { PluginTileHistoryEntry } from "@waterplane/shared";
import { ago } from "../../format";
import { Button, Hint } from "../../kit";
import { setTileLookingBack } from "./tileActions";
import { cachedPicture, historyPicture, loadTileHistory, prefetchPictures } from "./tileHistoryActions";
import {
  SCRUB_REST_MS, canScrub, entriesFor, entryAt, secClock, historyEmptyWords, historyWhenWords, listStale, livePos, lookBackWords, neighbourIds, pictureLoading, stepPos,
} from "./tileHistoryLogic";
import { changeLegendWords, changeMarks, eventAt, eventJoinMs, eventWords, nextEventPos, prevEventPos, tileEvents, type Mark } from "./tileEventsLogic";

const NO_ENTRIES: PluginTileHistoryEntry[] = [];

interface History { entries: PluginTileHistoryEntry[]; recording: { everyMs: number } | null }

export interface TileHistoryView {
  /** The last good list (null = none yet); a refusal keeps it and says so in `listError`. */
  hist: History | null;
  listError: string | null;
  /** The past entry the slider rests on; null = "now". */
  viewing: PluginTileHistoryEntry | null;
  /** The slider's position (oldest 0 … now `entries.length`). */
  pos: number;
  /** The last past picture fetched (shown while the next one loads); null = none yet. */
  src: string | null;
  /** The picture the slider rests on is still on its way: `src` is an earlier one (R-plugins-072). */
  loading: boolean;
  frameError: string | null;
  go: (pos: number, rest: boolean) => void;
  live: () => void;
  startScrub: () => void;
  /** A finger went down on / came off the slider. */
  grab: () => void;
  release: () => void;
}

/**
 * `liveAt`: when the last live reading landed; `liveKey`: its picture (null = none): only a changed picture asks for the list
 * again. `shows`: the label of the simulator the tile shows now (null = no choices): the slider runs over its pictures only.
 */
export function useTileHistory(id: string, liveAt: number | null, liveKey: string | null, shows: string | null = null): TileHistoryView {
  const [all, setHist] = useState<History | null>(null);
  const hist = useMemo(() => (all ? { ...all, entries: entriesFor(all.entries, shows) } : null), [all, shows]);
  const [listError, setListError] = useState<string | null>(null);
  const [view, setView] = useState<PluginTileHistoryEntry | null>(null);
  const [got, setGot] = useState<{ id: string; src: string } | null>(null);
  const [frameError, setFrameError] = useState<string | null>(null);
  const seq = useRef(0);
  const want = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  // While a finger is on the slider a list that lands is held back (its max would move under the finger) until release.
  const dragging = useRef(false);
  const held = useRef<History | null>(null);
  // The picture the list was last asked for under, and when (`listStale`); null = not loaded for this tile.
  const loaded = useRef<{ key: string | null; at: number } | null>(null);
  const keyNow = useRef<string | null>(liveKey);
  keyNow.current = liveKey;

  const reload = useCallback(() => {
    if (!id) return;
    loaded.current = { key: keyNow.current, at: Date.now() };
    const n = ++seq.current;
    void loadTileHistory(id).then((a) => {
      if (n !== seq.current) return; // a newer read is out
      if (!a.ok) { setListError(a.error); return; }
      const next = { entries: a.entries, recording: a.recording };
      if (dragging.current) held.current = next; else setHist(next);
      setListError(null);
    });
  }, [id]);

  // A new tile (or the sheet opening): start at "now" with a fresh list.
  useEffect(() => {
    setHist(null); setListError(null); setView(null); setGot(null); setFrameError(null); want.current = null; loaded.current = null;
    return () => { window.clearTimeout(timer.current); setTileLookingBack(id, false); };
  }, [id]);
  // Each live reading while at "now" (and the first): the list follows. Looking back, nothing moves under the finger.
  useEffect(() => { if (view === null && listStale(loaded.current, keyNow.current, Date.now())) reload(); }, [liveAt, reload]); // eslint-disable-line react-hooks/exhaustive-deps -- a step back must not re-read: only a live reading (or "back to live") moves the list, and only one with a new picture (`listStale`)
  useEffect(() => { setTileLookingBack(id, view !== null); }, [id, view]);
  // Another simulator picked: its own timeline, from "now".
  useEffect(() => { window.clearTimeout(timer.current); want.current = null; setView(null); setGot(null); setFrameError(null); }, [shows]);

  const entries = hist?.entries ?? NO_ENTRIES;
  // An entry that aged out under the finger keeps its picture and its words; the slider rests at the oldest end.
  const at = view === null ? -1 : entries.findIndex((e) => e.id === view.id);
  const pos = view === null ? livePos(entries) : at >= 0 ? entries.length - 1 - at : 0;

  const fetchShown = useCallback((entryId: string, at: number) => {
    void historyPicture(id, entryId).then((r) => {
      if (want.current !== entryId) return; // the finger moved on
      if ("src" in r) { setGot({ id: entryId, src: r.src }); setFrameError(null); } else setFrameError(r.error);
    });
    prefetchPictures(id, neighbourIds(entries, at));
  }, [id, entries]);

  const go = useCallback((to: number, rest: boolean) => {
    const e = entryAt(entries, to);
    window.clearTimeout(timer.current);
    if (!e) { want.current = null; setView(null); setGot(null); setFrameError(null); return; }
    want.current = e.id;
    setView(e);
    const have = cachedPicture(id, e.id);
    if (have) { setGot({ id: e.id, src: have }); setFrameError(null); prefetchPictures(id, neighbourIds(entries, to)); return; }
    setFrameError(null); // the last one's failure is not this one's
    if (rest) timer.current = window.setTimeout(() => fetchShown(e.id, to), SCRUB_REST_MS);
    else fetchShown(e.id, to);
  }, [entries, id, fetchShown]);

  const live = useCallback(() => { go(livePos(entries), false); reload(); }, [go, entries, reload]);

  const refresh = useCallback(() => { if (listStale(loaded.current, keyNow.current, Date.now())) reload(); }, [reload]);
  const grab = useCallback(() => { dragging.current = true; refresh(); }, [refresh]);
  const release = useCallback(() => {
    dragging.current = false;
    if (held.current) { setHist(held.current); held.current = null; }
  }, []);

  const loading = pictureLoading(view?.id ?? null, got?.id ?? null, frameError);
  return { hist, listError, viewing: view, pos, src: got?.src ?? null, loading, frameError, go, live, startScrub: refresh, grab, release };
}

/** The slider with its two steps; at either end the step gives way to the end's name ("oldest", "now"). Nothing without a past. */
export function TileScrub({ v }: { v: TileHistoryView }) {
  const entries = v.hist?.entries ?? NO_ENTRIES;
  const marks = useMemo(() => changeMarks(entries), [entries]);
  const join = eventJoinMs(v.hist?.recording ?? null);
  const events = useMemo(() => tileEvents(entries, join), [entries, join]);
  if (!canScrub(v.hist)) return null;
  const n = entries.length;
  const from = v.viewing === null ? "now" : `${n - v.pos} of ${n} back`;
  const hop = (to: number) => { if (v.viewing === null) v.startScrub(); v.go(to, false); };
  const prev = prevEventPos(events, v.pos), next = nextEventPos(events, v.pos);
  return (
    <>
    <div className="tile-scrub">
      {v.pos > 0
        ? <Button className="tile-step" title="one picture older" aria-label="older picture" onClick={() => { if (v.viewing === null) v.startScrub(); v.go(stepPos(v.pos, -1, n), false); }}><ChevronLeft size={18} /></Button>
        : <span className="tile-scrub-end">oldest</span>}
      <div className="tile-range-wrap">
        <input type="range" className="set-range tile-range" min={0} max={n} step={1} value={v.pos}
          aria-label="go back through the past pictures" aria-valuetext={from}
          onPointerDown={v.grab} onPointerUp={v.release} onPointerCancel={v.release} onChange={(e) => v.go(Number(e.currentTarget.value), true)} />
        {marks.length > 0 && <ChangeMarks marks={marks} n={n} />}
      </div>
      {v.pos < n
        ? <Button className="tile-step" title="one picture newer" aria-label="newer picture" onClick={() => v.go(stepPos(v.pos, 1, n), false)}><ChevronRight size={18} /></Button>
        : <span className="tile-scrub-end">now</span>}
    </div>
    {events.length > 0 && (
      <div className="tile-events">
        {prev !== null
          ? <Button className="tile-hop" onClick={() => hop(prev)}><ChevronsLeft size={16} /> previous event</Button>
          : <span className="tile-hop-end">no older event</span>}
        {next !== null
          ? <Button className="tile-hop" onClick={() => hop(next)}>next event <ChevronsRight size={16} /></Button>
          : <span className="tile-hop-end">no newer event</span>}
      </div>
    )}
    </>
  );
}

/** The red marks under the slider's track: x = slider position (oldest left, now right), opacity = how much changed. */
function ChangeMarks({ marks, n }: { marks: Mark[]; n: number }) {
  return (
    <svg className="tile-marks" viewBox={`0 0 ${n} 1`} preserveAspectRatio="none" aria-hidden="true">
      {marks.map((m) => <rect key={m.from} x={m.from - 0.5} y={0} width={m.to - m.from + 1} height={1} fill="var(--dead)" fillOpacity={m.alpha} />)}
    </svg>
  );
}

/** Under the scrub control: when the shown past picture was on screen and "back to live"; or, with no past and no
 *  recording, the one line why; and a failed read as a sentence. */
export function TileLookBack({ v, auto, now }: { v: TileHistoryView; auto: boolean; now: number }) {
  const empty = historyEmptyWords(v.hist);
  const entries = v.hist?.entries ?? NO_ENTRIES;
  const join = eventJoinMs(v.hist?.recording ?? null);
  const events = useMemo(() => tileEvents(entries, join), [entries, join]);
  const inEvent = v.viewing ? eventAt(events, v.pos) : null;
  const legend = changeLegendWords(entries, events, secClock);
  return (
    <>

      {v.viewing && (
        <>
          <div className="tile-line">{historyWhenWords(v.viewing, now, ago)}</div>
          {inEvent && <div className="tile-line">{eventWords(inEvent, events.length)}</div>}
          {lookBackWords(auto) && <div className="tile-line tile-dim">{lookBackWords(auto)}</div>}
          <Button className="tile-live" onClick={v.live}><SkipForward size={14} /> back to live</Button>
        </>
      )}
      {legend && <div className="tile-line tile-dim">{legend}</div>}
      {v.viewing && v.frameError && <Hint tone="warn">{`Could not fetch that picture: ${v.frameError}`}</Hint>}
      {empty && <div className="tile-line tile-dim">{empty}</div>}
      {v.listError && v.hist === null && <Hint tone="warn">{`Could not list the past pictures: ${v.listError}`}</Hint>}
    </>
  );
}
