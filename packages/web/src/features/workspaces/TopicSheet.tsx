/**
 * "Which topic?" — asked when a session starts in a workspace. Each topic is its own folder, so the
 * files of unrelated tasks never mix (R-workspaces-004). One text field (never a second prompt box:
 * the first prompt is typed on the session screen as always) and the recent topics under it, newest
 * first. A count on the list's chip is a filter: the chip and the rows it opens share `topicsIn`.
 */
import { useEffect } from "react";
import { FolderOpen, GitBranchPlus, Play } from "lucide-react";
import { api } from "../../api";
import { Button, CountChips, Empty, FilterBar, Hint, Row, RowSub, RowTitle, Sheet, Unavailable, useRemoteResource } from "../../kit";
import { useStore } from "../../sdk";
import { answerTopicAsk, askPromote, closeTopicAsk, cutTopics, typeTopic } from "./actions";
import { NO_TOPICS, cutWords, startWords, topicSub, topicVerdict, topicsIn } from "./logic";
import { promotedCount, topicAsk, topicDraft } from "./store";

const ICON = 16;

export function TopicSheet() {
  const ask = useStore(topicAsk);
  const { typed, cut } = useStore(topicDraft);
  const res = useRemoteResource(`workspaceTopics:${ask?.workspace ?? ""}`, async () => {
    const r = await api.workspaceTopics(ask?.workspace ?? "");
    if (r.error) throw new Error(r.error);
    return r.topics ?? [];
  }, { enabled: !!ask });
  // A topic that just became a repo is gone from this list; re-read it quietly when the sheet above closes.
  const promoted = useStore(promotedCount);
  useEffect(() => { if (promoted) res.reload({ quiet: true }); }, [promoted]); // eslint-disable-line react-hooks/exhaustive-deps -- reload only when a topic was promoted; `res` is a new object each render
  if (!ask) return null;
  const all = res.data ?? [];
  const rows = topicsIn(all, cut);
  const verdict = topicVerdict(typed, all);
  const start = answerTopicAsk;
  return (
    <Sheet title={`New session in ${ask.shown}`} icon={<FolderOpen size={ICON} />} onClose={closeTopicAsk}>
      <div className="sheet-scroll">
        <div className="form">
          <input className="search" autoFocus autoCapitalize="sentences" spellCheck placeholder="Topic — what is this about?"
            aria-label="Topic" value={typed} maxLength={80}
            onChange={(e) => typeTopic(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && verdict.kind !== "empty") start(verdict.kind === "reuse" ? verdict.name : verdict.typed); }} />
          {verdict.kind !== "empty" && <Hint>{startWords(verdict)}</Hint>}
          {verdict.kind === "empty"
            ? <Unavailable cants={[{ label: "Start", reason: "type a topic first, or pick one below" }]} />
            : <button className="send" onClick={() => start(verdict.kind === "reuse" ? verdict.name : verdict.typed)}><Play size={14} /> Start</button>}
        </div>
        <div className="section">Recent topics</div>
        {all.some((t) => t.outboxCount > 0) && (
          <CountChips keys={["new"] as const} active={cut} onPick={cutTopics} label={() => "with new files"}
            bucket={(k) => ({ count: topicsIn(all, k).length })} />
        )}
        {cut && cutWords(rows.length, all.length) && (
          <FilterBar onClear={() => cutTopics(null)}>{cutWords(rows.length, all.length)}</FilterBar>
        )}
        <Empty res={res} empty={all.length === 0} thing="the topics">{NO_TOPICS}</Empty>
        {rows.map((t) => (
          <Row key={t.name} kind="wrap" data-slot="topic">
            <Row kind="grow">
              <RowTitle>{t.name}</RowTitle>
              <RowSub>{topicSub(t)}</RowSub>
            </Row>
            {/* The verb sits on the topic it moves; its sheet asks once and says what happens. */}
            <Button onClick={() => askPromote(ask.workspace, t.name)} title={`move ${t.name} out of the workspace into a repo of its own`}><GitBranchPlus size={14} /> Make it a repo</Button>
            <Button onClick={() => start(t.name)} title={`start a session in ${t.name}`}><Play size={14} /> Continue</Button>
          </Row>
        ))}
      </div>
    </Sheet>
  );
}
