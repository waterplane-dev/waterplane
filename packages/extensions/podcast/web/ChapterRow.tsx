/**
 * One chapter: a tap plays from there, and the row itself then says that it plays; the key to stop it is the player's alone. Unfolded
 * (also by a tap on the one that plays) it has its words, the sessions it was told from, and the two ways to hear more: "go deeper" with one tap, or a question in one's own words, which the voices answer at once. Either is a chapter of its own in the end, under this one.
 */
import { AudioLines, Check, ChevronDown, ChevronRight, ChevronUp, FileText, Loader2, Play } from "lucide-react";
import { conversationWay, dateText, useCore, useDateFmt, useStore } from "@waterplane/sdk";
import { Button, Hint, useBusy, useNow } from "@waterplane/kit";
import { ASPECTS, DEEPER_DEFAULT, type Chapter, type Episode, type Source, type Status } from "../shared/wire.mts";
import { AskBox } from "./AskBox.tsx";
import { deeperFailure } from "./formLogic.ts";
import { JobLine } from "./JobLine.tsx";
import { isGoing, keyOf, lineAt, partOf } from "./playerLogic.ts";
import { places, playFrom, playing } from "./player.ts";
import { askingOn, askWhy, chapterId, deeperAsk, goDeeper, unfolded } from "./state.ts";
import { chapterCall, clockWord, facts, minWord, questionCall, sourceLine, writerOf, writerWhy } from "./words.ts";

const aspectName = (id: string): string => ASPECTS.find((a) => a.id === id)?.name ?? id;

function More({ e, index, on, s, linked }: { e: Episode; index: number; on: string; s: Status; linked: boolean }) {
  const asked = useStore(deeperAsk), box = useStore(askingOn) === on, inPlayer = useStore(playing)?.id === e.id, unasked = useStore(askWhy), [busy, run] = useBusy();
  const { job, talk } = s, key = keyOf(e.list[index]!), mine = asked?.on === on, runs = job.state === "running";
  if (!linked) return <Hint tone="warn">Asking for more needs the desktop, and there is no connection to it.</Hint>;
  // A tap the desktop did not take is newer than a job that failed.
  const why = (mine && asked.why) || deeperFailure(job, e.id, key)?.why, writer = writerOf(s, s.last.writer), nobody = writerWhy(s, s.last.writer);
  if (nobody) return <>{why && why !== nobody && <Hint tone="warn" role="status">{why}</Hint>}<Hint tone="warn">{nobody}</Hint></>;
  // In the player it is heard there.
  const mineNow = !inPlayer && talk?.episodeId === e.id && talk.key === key ? talk : null, answer = mineNow?.state === "done" ? mineNow.chapter : null;
  return (
    <div className="pc-more">
      {why && !runs && <Hint tone="warn" role="status">{why}</Hint>}
      {runs && job.what === "deeper" && mine ? <JobLine job={job} />
        : runs ? <Hint>{job.what === "episode" ? "An episode is being made" : "Another chapter is being explained"}: going deeper has to wait for that. A question is answered now.</Hint>
        : <Hint>Going deeper adds a chapter under this one.{writer ? ` ${chapterCall(writer)}` : ""} A question is answered in a few seconds.</Hint>}
      {mineNow && (mineNow.state === "thinking" || mineNow.state === "answering") && <p className="pc-step" role="status"><Loader2 size={18} className="spin" /><span>Writing the answer to “{mineNow.question}”</span></p>}
      {answer && <p className="pc-step" role="status"><Check size={18} /><span>Answered: “{mineNow!.question}”</span></p>}
      {!box && unasked?.on === on && <Hint tone="warn" role="status">{unasked.why}</Hint>}
      <div className="pc-acts">
        {!runs && <Button onClick={() => void run(() => goDeeper(on, e.id, index))}>{busy !== null ? "asking…" : why ? "try again" : "go deeper"}</Button>}
        {answer && <Button onClick={() => unfolded.set(chapterId(e.id, answer))}>read the answer</Button>}
        <Button aria-expanded={box} onClick={() => askingOn.set(box ? null : on)}>{box ? "close the question" : "ask about this"}</Button>
      </div>
      {box && <AskBox on={on} id={e.id} about={{ id: e.id, index, key }} autoFocus placeholder="What do you want to know about it?" says={writer ? questionCall(writer, runs) : ""} />}
    </div>
  );
}

/** The sessions behind it. A tap opens one that still runs in its tab, a closed one in the archive's reader; the sound goes on. */
function Sources({ list }: { list: readonly Source[] }) {
  const now = useNow(60_000);
  useCore(); // sessions open and close while this is on screen
  useDateFmt();
  return (
    <div className="pc-from">
      <h3 className="pc-label">{list.length === 1 ? "The session it was told from" : "The sessions it was told from"}</h3>
      {list.map((s) => {
        const way = conversationWay(s), text = (
          <span className="pc-ch-text"><span className="pc-ch-title">{s.title || "a session without a name"}</span><span className="pc-ch-sub">{sourceLine(s, way && (way.live ? "open" : "closed"), now, dateText)}</span></span>
        );
        // Raw: a row that leads somewhere, like the chapter above it. Asked again at the tap: the session may have closed since.
        return way ? <button key={s.id} className="pc-src" onClick={() => conversationWay(s)?.open()}>{text}<ChevronRight size={18} /></button>
          : <div key={s.id} className="pc-src">{text}</div>;
      })}
    </div>
  );
}

function Words({ e, c, index, at }: { e: Episode; c: Chapter; index: number; at: number }) {
  return (
    <div className="pc-words">
      {c.lines.map((l, i) => {
        if (l.next) return null; // "Next: …" is for the ear: on the screen the chapter's own title says it
        const cls = `pc-line${l.who === "B" ? " pc-asks" : ""}${i === at ? " on" : ""}`;
        // Raw: it is a paragraph that can be tapped, not a key.
        return c.ms && l.ms !== undefined
          ? <button key={i} className={cls} aria-current={i === at || undefined} onClick={() => playFrom(e.id, { index, ms: l.ms! })}>{l.text}</button>
          : <p key={i} className={cls}>{l.text}</p>;
      })}
    </div>
  );
}

export function ChapterRow({ e, index, s, linked }: { e: Episode; index: number; s: Status; linked: boolean }) {
  const p = useStore(playing), place = useStore(places)[e.id], open = useStore(unfolded), unasked = useStore(askWhy);
  const c = e.list[index];
  if (!c) return null;
  const key = keyOf(c), on = chapterId(e.id, key), isOpen = open === on;
  const part = p?.id === e.id ? partOf(p) : null, here = part?.key === key && p?.status !== "ended", going = here && isGoing(p);
  const failed = deeperFailure(s.job, e.id, key)?.why ?? (unasked?.on === on ? unasked.why : null);
  const flip = (): void => unfolded.set(isOpen ? null : on);
  const tap = (): void => { if (!c.ms) flip(); else if (going) flip(); else if (here) playFrom(e.id); else playFrom(e.id, { index, ms: 0 }); };
  const time = !c.ms ? (s.talk?.chapter === key && s.talk.why === null ? "its sound is being made" : "") // else its sign says that it is to be read, and the card says why
    : here && p!.aside ? `stopped at ${clockWord(p!.ms)} for your question`
    : here ? `${going ? "playing" : "paused"}, ${clockWord(p!.ms)} of ${clockWord(c.ms)}`
    : p?.id !== e.id && place?.key === key ? `stopped at ${clockWord(place.ms)} of ${clockWord(c.ms)}` : minWord(c.ms);
  const what = c.deeper ? [c.deeper.question === DEEPER_DEFAULT ? "in more depth" : `you asked: ${c.deeper.question}`] : [c.project, aspectName(c.aspect)];
  const does = !c.ms || going ? (isOpen ? "hide the words" : "read this chapter") : here ? "go on" : "play from here";
  return (
    <div className={`pc-ch${here ? " on" : ""}${c.deeper ? " pc-nested" : ""}`}>
      <div className="pc-ch-head">
        <button className="pc-ch-main" title={does} aria-current={here || undefined} onClick={tap}>
          <span className="pc-ch-sign">{!c.ms ? <FileText size={18} /> : going ? <AudioLines size={18} /> : <Play size={18} />}</span>
          <span className="pc-ch-text"><span className="pc-ch-title">{c.title}</span><span className="pc-ch-sub">{facts([time, ...what])}</span></span>
        </button>
        <Button className="pc-ch-more" aria-expanded={isOpen} title={isOpen ? "hide the words" : "the words, and ask for more"} onClick={flip}>{isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}</Button>
      </div>
      {failed && !isOpen && <div className="pc-ch-body"><Hint tone="warn" role="status">{failed}</Hint></div>}
      {isOpen && (
        <div className="pc-ch-body">
          <More e={e} index={index} on={on} s={s} linked={linked} />
          {c.sources && c.sources.length > 0 && <Sources list={c.sources} />}
          <Words e={e} c={c} index={index} at={here && p && !p.aside ? lineAt(c.lines, p.ms) : -1} />
        </div>
      )}
    </div>
  );
}
