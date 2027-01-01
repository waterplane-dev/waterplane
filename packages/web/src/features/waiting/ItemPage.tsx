/**
 * The page of one item that cannot be opened as its own draft: running, finished, did not run, a build, several repos,
 * a job on another desktop. It follows its item: one that starts while the page is open says Running.
 */
import { useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, FileText } from "lucide-react";
import type { BuildArtifact, FanoutTarget } from "@waterplane/shared";
import { AttachStrip } from "../../AttachStrip";
import { DownloadButton } from "../../DownloadButton";
import { fmtSize } from "../../format";
import { Button, RowSub, RowTitle, Sheet, useNow } from "../../kit";
import { useCore, prefRef, useQueueEntries } from "../../sdk";
import type { WaitingItem, WaitingVerbId } from "../../waiting";
import { openBuildRun, openSessionById, setAtEnd } from "./actions";
import { READING, UNKNOWN, heardNow, repoNameOf, useWaiting } from "./data";
import { atEndOf, atEndWords, detailWords, footOf, itemOn, moreWords, placeTitle, ranWords, saysMore, sentence, targetWord, wordsOf } from "./facts";
import { MoreBody, STARTS, TopLine, VerbKey, factWorld, useStarting } from "./More";
import { backFromPage } from "./nav";

/** After these the item is somewhere else, and so is the person's next tap. */
const LEAVES: ReadonlySet<WaitingVerbId> = new Set(["remove", "putAway", "bringBack", "callOff", "done", "discard", "confirmDone", "sendNow"]);

const settle = (id: WaitingVerbId): void => { if (LEAVES.has(id)) backFromPage(); };

function Gone({ title, online }: { title: string | undefined; online: boolean }) {
  return (
    <Sheet title="Backlog" onClose={backFromPage}>
      <div className="sheet-scroll wi-page">
        <div className="wi-top" role="status">
          {!title && !heardNow() ? (online ? READING : UNKNOWN) : <>{title ? `‘${title.length > 60 ? `${title.slice(0, 59)}…` : title}’ is` : "This is"}{online ? " not in the list any more: it was removed." : " not in the last list this phone has."}</>}
        </div>
        <div className="wi-verbs"><Button onClick={backFromPage}>back</Button></div>
      </div>
    </Sheet>
  );
}

const Line = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="wi-line"><span className="wi-fact-k">{k}</span><span className="wi-fact-v">{children}</span></div>;

function Targets({ targets }: { targets: readonly FanoutTarget[] }) {
  const { world } = useCore();
  return (
    <div className="wi-rows">
      {targets.map((t) => {
        const s = t.sessionId ? world.sessions.find((x) => x.id === t.sessionId) : undefined;
        const say = `${targetWord(t.status)}${t.error ? `: ${t.error}` : ""}${t.sessionId && !s ? ", its session is closed" : ""}`;
        const text = <span className="wi-row-open"><RowTitle>{world.repoForCwd(t.dir) ? repoNameOf(t.dir) : t.title}</RowTitle><RowSub>{say}</RowSub></span>;
        return s ? <button key={t.dir} className="wi-row" onClick={() => openSessionById(s.id)}>{text}<ChevronRight size={16} /></button>
          : <div key={t.dir} className="wi-row">{text}</div>;
      })}
    </div>
  );
}

function Made({ files }: { files: readonly BuildArtifact[] }) {
  return (
    <div className="wi-rows">
      {files.map((f) => (
        <div key={f.relPath} className="wi-row">
          <div className="wi-row-open"><RowTitle>{f.name}</RowTitle><RowSub>{fmtSize(f.size)}</RowSub></div>
          {/* One file is the footer's own button. */}
          {files.length > 1 && <DownloadButton compact target={f} />}
        </div>
      ))}
    </div>
  );
}

/** What was chosen for its end. It is about the session, which is open right now, so it can still be changed. */
function WhenDone({ it, online }: { it: WaitingItem; online: boolean }) {
  const end = atEndOf(it, prefRef("closeWhenDone").current);
  if (!end) return null;
  return (
    <>
      <Line k="When done">{atEndWords(end)}</Line>
      {online && <div className="wi-verbs">
        <Button onClick={() => setAtEnd(it.id, { closeWhenDone: !end.closes })}>{end.closes ? "leave its session open" : "close its session when done"}</Button>
        <Button onClick={() => setAtEnd(it.id, { flagWhenDone: !end.flags })}>{end.flags ? "no follow-up flag" : "flag for follow up when done"}</Button>
      </div>}
    </>
  );
}

export function ItemPage({ itemKey }: { itemKey: string }) {
  const list = useWaiting(), c = useCore(), entries = useQueueEntries(), now = useNow(10_000);
  const outbox = useMemo(() => [...entries], [entries]);
  const [open, setOpen] = useState(false), last = useRef<WaitingItem | null>(null);
  const it = itemOn([...list.items, ...list.unsent, ...list.aside], itemKey, last.current?.id);
  const starting = useStarting(it), online = c.conn.status === "open";
  if (it) last.current = it;
  if (!it) return <Gone title={last.current?.title} online={online} />;

  const i = it.row?.subject.source === "intent" ? it.row.subject.intent : null;
  const foot = footOf(it, "page").filter((v) => !(starting && STARTS.has(v.id)));
  const words = wordsOf(it), repo = it.repo ? c.world.repoForCwd(it.repo) : null, files = i?.result?.artifacts ?? [];
  const session = it.facts.sessionOpen ? c.world.sessions.find((s) => s.id === it.facts.sessionId) : undefined;
  const where = it.peer ? `${it.peer.peer}${it.repo ? `, from ${repoNameOf(it.repo)}` : ""}`
    : it.repo ? `${repoNameOf(it.repo)}${session ? `, ${c.world.sessionRowTitle(session)}` : ""}` : `${it.repos.length} repos`;
  const ran = ranWords(it, now), details = detailWords(it), more = moreWords(it, factWorld("page"));
  const said = it.kind === "build" && i?.result && !i.result.ok ? i.result.detail.trim() : it.peer?.detail?.trim() ?? "", broke = saysMore(said) ? said : "";

  return (
    <Sheet title={placeTitle(it)} onClose={backFromPage}
      footer={foot.length ? <div className="item-verbs">{foot.map((v) => <VerbKey key={v.id} it={it} v={v} foot after={settle} />)}</div> : undefined}>
      <div className="sheet-scroll wi-page">
        <TopLine it={it} surface="page" without={foot.map((v) => v.id)} />
        {words.length ? words.map((w, n) => (
          <div key={n}>
            {n > 0 && <div className="wi-note">then, once that is done</div>}
            <div className="wi-words">{w}</div>
          </div>
        )) : <div className="wi-words">{it.title}{i?.payload.kind === "build" && i.payload.cmd ? <span className="wi-cmd mono">{i.payload.cmd}</span> : null}</div>}
        {words.length > 0 && <AttachStrip text={words.join("\n")} repoId={repo?.id ?? null} outbox={outbox} online={online} compact />}
        {it.run && <Targets targets={it.run.targets} />}
        {files.length > 0 && <Made files={files} />}
        {broke && <div className="wi-words wi-broke mono">{it.peer ? sentence(broke) : broke}</div>}
        {i && it.kind === "build" && (i.startedAt || i.result) && <div className="wi-verbs"><Button onClick={() => openBuildRun(it)}><FileText size={16} /> see all it printed</Button></div>}
        <Line k={it.peer ? "On" : "In"}>{where}</Line>
        {ran && <Line k="Ran">{ran}</Line>}
        {details && <Line k="Details">{details}</Line>}
        <WhenDone it={it} online={online} />
        {it.peer?.cost && <Line k="Cost">{it.peer.cost}{it.peer.costNote ? `, ${it.peer.costNote}` : ""}</Line>}
        {it.peer?.tokens && <Line k="Tokens">{it.peer.tokens}</Line>}
        {more !== null && (
          <>
            <button className="send-sum" aria-expanded={open} onClick={() => setOpen(!open)}>
              <span className="send-sum-k">More</span><span className="send-sum-v">{more}</span>{open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {open && <div className="send-exp"><MoreBody it={it} surface="page" after={settle} /></div>}
          </>
        )}
      </div>
    </Sheet>
  );
}
