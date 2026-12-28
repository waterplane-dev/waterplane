/**
 * The decisions taken in a repo, newest first: what was decided, by whom, and (one tap) why and what was
 * turned down. Cut by who decided and by kind; `decisionCut.ts` is the one predicate behind every number.
 */
import { useEffect } from "react";
import { ChevronDown, ChevronRight, Scale } from "lucide-react";
import { useStore } from "@waterplane/sdk";
import { Button, CountChips, FilterBar, Hint, SearchBox, StaleHead, useBusy } from "@waterplane/kit";
import { DECIDERS, DECISION_KINDS, type Decision } from "../shared/decisions.mts";
import { bucket, cutWords, deciderWord, headWords, matches } from "./decisionCut.ts";
import { clearCut, closeDecisions, decisionLists, decisionView, focusDecision, jumped, readDecisions, setCut, setSearch, setUpDecisions, toggleOpen } from "./decisions.ts";
import { ReqTabs } from "./ReqTabs.tsx";

export function DecisionsSheet() {
  const { repo, cut, q, open, jump } = useStore(decisionView);
  const [busy, run] = useBusy();
  const read = useStore(decisionLists).get(repo?.id ?? "");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-read only when the repo CHANGES (by id); `repo` is a fresh object on every store update
  useEffect(() => { if (repo) void readDecisions(repo); }, [repo?.id]);
  useEffect(() => {
    // Only a jump scrolls: an expand tap is under the thumb already and must not move the list.
    if (!jump || !open) return;
    document.querySelector(`[data-decision="${open}"]`)?.scrollIntoView({ block: "center" });
    jumped();
  }, [jump, open]);

  const head = (
    <StaleHead title={<><Scale size={16} /> decisions · {repo?.repoName ?? ""}</>} onClose={closeDecisions}
      onRefresh={() => { if (repo) void readDecisions(repo); }} refreshTitle="read the decisions again" at={read?.at ?? null} />
  );
  const top = <>{head}{repo && <ReqTabs on="decisions" repo={repo} />}</>;
  const only = (words: string) => <div className="sheet">{top}<div className="empty">{words}</div></div>;
  if (!repo) return only("No repo chosen — open this from a repo’s menu.");
  if (!read) return only("Reading the decisions…");
  if (!read.res.ok) return only(`The decisions could not be read: ${read.res.error}`);
  const { items } = read.res.result;
  if (!items.length && read.res.result.setUp === false) {
    return (
      <div className="sheet">{top}
        <div className="empty">
          Decision records are not set up in {repo.repoName}, so its agent is not told to write any. Setting them up writes two
          files — a skill that tells the agent when and how to record a decision, and docs/decisions/README.md — and
          spends nothing. Decisions taken from then on are listed here.
        </div>
        <div className="annot-tools wrap"><Button onClick={() => void run(() => setUpDecisions(repo))}>{busy === null ? "set up" : "setting up…"}</Button></div>
      </div>
    );
  }
  if (!items.length) return only(`No decisions are recorded in ${repo.repoName} yet. The agent writes them to docs/decisions/ as it works.`);

  const shown = items.filter((d) => matches(d, cut, q));
  const words = cutWords(cut, q, shown.length, items.length);
  return (
    <div className="sheet">
      {top}
      <div className="sheet-scroll">
        <div className="search-row">
          <SearchBox placeholder="search decisions (ADRs, BDRs)" value={q} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {/* A chip row scrolls sideways, so this column would squeeze it to nothing. */}
        <div style={{ flex: "none" }}>
          <CountChips keys={DECIDERS} bucket={bucket(items, cut, q, "by")} label={deciderWord} active={cut.by as typeof DECIDERS[number] | null}
            onPick={(by) => setCut({ by })} />
          <CountChips keys={DECISION_KINDS} bucket={bucket(items, cut, q, "kind")} label={(k) => k} active={cut.kind as typeof DECISION_KINDS[number] | null}
            onPick={(kind) => setCut({ kind })} />
        </div>
        {words && <FilterBar section onClear={clearCut}>{words}</FilterBar>}
        {shown.length === 0
          ? <div className="empty">Nothing matches this cut — {items.length} decisions are hidden by it.</div>
          : (
            <ul className="check-list">
              {shown.map((d) => (
                <DecisionRow key={d.id} d={d} all={items} open={open === d.id}
                  onFocus={(id) => focusDecision(id, shown.some((s) => s.id === id))} />
              ))}
            </ul>
          )}
      </div>
    </div>
  );
}

function DecisionRow({ d, all, open, onFocus }: { d: Decision; all: readonly Decision[]; open: boolean; onFocus: (id: string) => void }) {
  const Chev = open ? ChevronDown : ChevronRight;
  const by = d.fields["superseded-by"];
  const next = by ? all.find((x) => x.id === by) : undefined;
  return (
    <li className="check-row" style={{ borderLeft: 0 }} data-decision={d.id}>
      <Button style={{ textAlign: "left", justifyContent: "flex-start", gap: 6, width: "100%" }}
        aria-expanded={open} onClick={() => toggleOpen(d.id)}>
        <Chev size={14} /> {headWords(d)}
      </Button>
      <div>{plain(d.title ?? d.id)}</div>
      {open && (
        <>
          <Part name="Why" text={d.prose.Why} />
          <Part name="Rejected" text={d.prose.Rejected} />
          <Part name="Revisit when" text={d.prose["Revisit when"]} />
          {d.fields.affects && <Hint style={{ padding: 0, marginTop: 8, overflowWrap: "anywhere" }}>affects: {d.fields.affects}</Hint>}
          {by && (next
            ? <Button style={{ textAlign: "left", justifyContent: "flex-start" }} onClick={() => onFocus(next.id)}>replaced by: {plain(next.title ?? next.id)}</Button>
            : <Hint style={{ padding: 0 }}>replaced by {by}, which is not in this list</Hint>)}
        </>
      )}
    </li>
  );
}

/** The records are Markdown; code marks are the only markup they use, and here they are only noise. */
const plain = (s: string) => s.replaceAll("`", "");

const Part = ({ name, text }: { name: string; text: string | undefined }) =>
  (text ? <div style={{ marginTop: 8, overflowWrap: "anywhere" }}><b>{name}:</b> {plain(text)}</div> : null);
