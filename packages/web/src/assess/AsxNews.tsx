/**
 * The proposed new items.
 * Part of `AssessSheet.tsx`, the facade every caller imports; map and rules: docs/notes/assess-architecture.md.
 */
import { Check, Plus, X } from "lucide-react";
import { LEAVE_WORDS, NEW_ITEM_WORDS, assessNewItemNote } from "../assessRows";
import { track } from "../usage";
import { ICON } from "./asxConst";
import { NameHead, ItemFiles } from "./AsxParts";
import type { AssessModel } from "./useAssessSheet";
import { Button } from "../kit/Button";

export function AsxNews({ m }: { m: AssessModel }) {
  const { p, proposal, pickedNews, setPickedNews, rejected, toggleNew, toggleReject } = m;
  return (
    <>
      {proposal && proposal.news.length ? (
        <>
          <div className="section section-head">
            <span>missing pieces it proposes</span>
            <span className="section-hint">prose and a position, and nothing else — these are new items, not verdicts on yours</span>
          </div>
          {/* What accepting one of these does, in the same voice the strips
              use, because `accept` here means the opposite of `accept` twelve
              rows above: nothing is retired, one new item is POSTED. */}
          <div className="act-verdict assess-effect">{assessNewItemNote(p.repoName)}</div>
          {proposal.news.map((n, i) => (
            <div key={i} className={`q-card${rejected.has(`new:${i}`) ? " act-filed" : ""}`}>
              <div className="q-head">
                <Plus size={14} />
                <span className="bl-group-title">a new item</span>
                {n.rank != null ? <span className="act-count">position {n.rank}</span> : null}
              </div>
              {/* Same as a merge's, and for the same reason: a new item's
                  title is part of the row being posted, not a decision about
                  words somebody else wrote. */}
              {n.headline || n.category ? (
                <div className="act-head asr-namehead">
                  <NameHead headline={n.headline} suggested={!!n.headline} category={n.category} />
                </div>
              ) : null}
              <div className="act-text act-text-full">{n.prompt}</div>
              {/* A proposed prompt may name a file too — usually one it
                  inherited from the items it was written out of. */}
              <ItemFiles text={n.prompt} repoId={p.repoId} outbox={p.outbox} online={p.online} />
              <div className="act-acts">
                <Button className={pickedNews.has(i) ? "primary" : undefined}
                  title={pickedNews.has(i) ? NEW_ITEM_WORDS.pickedTitle : NEW_ITEM_WORDS.title}
                  onClick={() => { track("action:assess.accept.new"); toggleNew(i); }}>
                  <Check size={ICON} /> {pickedNews.has(i) ? NEW_ITEM_WORDS.picked : NEW_ITEM_WORDS.label}
                </Button>
                <Button className={rejected.has(`new:${i}`) ? "active" : undefined}
                  title={rejected.has(`new:${i}`)
                    ? LEAVE_WORDS.pickedTitle
                    : "do not add this"}
                  onClick={() => { track("action:assess.leave"); toggleReject(`new:${i}`, () => setPickedNews((s) => { const x = new Set(s); x.delete(i); return x; })); }}>
                  <X size={ICON} /> {rejected.has(`new:${i}`) ? LEAVE_WORDS.picked : LEAVE_WORDS.label}
                </Button>
              </div>
            </div>
          ))}
        </>
      ) : null}
    </>
  );
}
