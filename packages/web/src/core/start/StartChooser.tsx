/** One short list per chip of the start page's box: repo, session, time, model, or "an agent instead". One tap answers
 *  and closes it; Back and a tap beside it change nothing. */
import { whenAt } from "../../waiting";
import { useMemo, useState, type ReactNode } from "react";
import { Check, SlidersHorizontal } from "lucide-react";
import { isWorkspaceTarget, repoShown, type LaunchOpts } from "@waterplane/shared";
import { LaunchPicker, launchOf } from "../../LaunchPicker";
import { orderRepos, repoBranchLine, repoTitle } from "../../RepoPicker";
import { askRepoRows } from "../../askRepoRows";
import { useDialogStep } from "../../backStep";
import { launchWords, previewOf, quickTimes, toLocalInput, windowIn } from "../../sendIntent";
import { STATUS_LABEL, sessionStatus } from "../../sessionFacts";
import { Button } from "../../kit/Button";
import { Row, RowSub, RowTitle } from "../../kit/Row";
import { SearchBox } from "../../kit/SearchBox";
import { openSettingsAt } from "../../settingsFocus";
import { track } from "../../usage";
import type { StartDeps } from "./types";
import { atWhen, pickChoice, pickRepos, sessionIn, type StartChoices, type StartWhen } from "./startLogic.ts";
import { glyphOf } from "./startGlyph.ts";
import { screenName, sessionName, whenLabel } from "./startPlan.ts";
import { setStartChoices, startChoices } from "./startStore.ts";
import type { Choosing, StartBoxState } from "./useStartBox";

type What = Exclude<Choosing, null>;
interface Props { what: What; s: StartBoxState; deps: StartDeps }

// closed: a chip of this box opens it
const TITLE: Record<What, string> = { repo: "Which repo?", session: "Which session?", when: "When?", model: "Which model?", act: "What should happen?", ways: "More ways to start" };

/** `put`: the person's answer. The repo on the button becomes chosen with it (`pickChoice`). */
export function StartChooser({ what, s, deps }: Props) {
  const close = (): void => s.choose(null);
  useDialogStep(true, close);
  const title = what === "repo" && s.byUse.some(isWorkspaceTarget) ? "Which repo or workspace?" : TITLE[what];
  const put = (next: Partial<StartChoices>): void => {
    track(`action:start.${what}`);
    setStartChoices(pickChoice(startChoices.get(), next, s.choices.repos));
    close();
  };
  return (
    <div className="bl-modal-backdrop confirm-backdrop" onClick={close}>
      <div className="bl-modal start-choose" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="bl-modal-title">{title}</div>
        {what === "repo" ? <Repos s={s} put={put} /> : what === "session" ? <Sessions s={s} deps={deps} put={put} />
          : what === "when" ? <Whens s={s} put={put} /> : what === "model" ? <Models s={s} deps={deps} put={put} /> : what === "ways" ? <Ways s={s} /> : <Acts s={s} put={put} />}
      </div>
    </div>
  );
}
type Put = (next: Partial<StartChoices>) => void;

function Pick({ on, title, sub, onClick }: { on: boolean; title: ReactNode; sub?: ReactNode; onClick(): void }) {
  return (
    <Row as="button" aria-pressed={on} onClick={onClick}>
      <RowTitle>{title}</RowTitle>{on && <Check size={16} aria-hidden />}{sub && <RowSub>{sub}</RowSub>}
    </Row>
  );
}

function Repos({ s, put }: { s: StartBoxState; put: Put }) {
  const [q, setQ] = useState("");
  const noun = s.byUse.some(isWorkspaceTarget) ? "repo or workspace" : "repo";
  // Typed: the finder's order. Not typed: workspaces first, as in every picker (`orderRepos`), then last used first.
  const rows = useMemo(() => (q.trim() ? askRepoRows(s.byUse, q) : orderRepos(s.byUse)), [q, s.byUse]);
  return (
    <>
      <SearchBox className="start-find" value={q} placeholder={`find a ${noun}`} autoCapitalize="off" autoComplete="off" spellCheck={false} onChange={(e) => setQ(e.target.value)} />
      {/* Raw: kit Button has no link look. */}
      <button className="link-btn start-words" onClick={() => { s.choose(null); openSettingsAt("route-words"); }}>words that pick a {noun}…</button>
      <div className="start-list">
        {rows.map((r) => (
          <Pick key={r.id} on={s.choices.repos.v.includes(r.id)} title={r.isPrimary ? repoTitle(r) : r.branch} sub={repoBranchLine(r)}
            onClick={() => { const c = pickRepos(startChoices.get(), [r.id], s.facts); put({ repos: c.repos, session: c.session }); }} />
        ))}
        {!rows.length && <RowSub as="div" className="start-none">{s.byUse.length ? `No ${noun} or branch matches “${q.trim()}”.` : s.facts.noRepos}</RowSub>}
      </div>
    </>
  );
}

function Sessions({ s, deps, put }: { s: StartBoxState; deps: StartDeps; put: Put }) {
  const repo = deps.repos.find((r) => r.id === s.choices.repos.v[0]);
  const list = deps.sessions.filter((x) => x.running && !!repo && sessionIn(deps.repos, repo, x)).sort((a, b) => (b.lastTurnAt ?? 0) - (a.lastTurnAt ?? 0));
  return (
    <div className="start-list">
      <Pick on={!s.choices.session.v} title="new session" onClick={() => put({ session: { v: null, by: "you" } })} />
      {list.map((x) => <Pick key={x.id} on={s.choices.session.v === x.id} title={sessionName(x, deps.repos)} sub={STATUS_LABEL[sessionStatus(x, deps.backends)]}
        onClick={() => put({ session: { v: x.id, by: "you" } })} />)}
      {!list.length && repo && <RowSub as="div" className="start-none">No session is open in {repoShown(repo)}.</RowSub>}
    </div>
  );
}

function Whens({ s, put }: { s: StartBoxState; put: Put }) {
  const cur = s.choices.when.v, times = quickTimes(), curAt = cur.kind === "at" ? previewOf(cur, s.facts.resets) : null;
  const [own, setOwn] = useState(cur.kind === "time");
  const [at, setAt] = useState(() => toLocalInput(curAt ?? times[0]?.at ?? Date.now()));
  const reset = windowIn(true), resetAt = previewOf(reset, s.facts.resets);
  const pick = (v: StartWhen) => () => put({ when: { v, by: "you" } });
  const quick = (key: string): ReactNode => {
    const t = times.find((x) => x.key === key);
    return t && <Pick on={curAt === t.at} title={t.label} onClick={pick(atWhen(t.at))} />;
  };
  const ownAt = new Date(at).getTime();
  const isOwn = curAt !== null && curAt !== resetAt && !times.some((t) => t.at === curAt);
  return (
    <div className="start-list">
      <Pick on={cur.kind === "now"} title={whenLabel({ kind: "now" })} onClick={pick({ kind: "now" })} />
      <Pick on={cur.kind === "idle"} title={whenLabel({ kind: "idle" })} sub="nothing else runs there" onClick={pick({ kind: "idle" })} />
      {quick("1h")}{quick("eve")}{quick("tom")}
      <Pick on={own || isOwn} title="another time…" sub={isOwn && !own ? whenAt(curAt, Date.now()) : undefined} onClick={() => setOwn(true)} />
      {own && (
        <div className="start-own">
          <input className="search" type="datetime-local" aria-label="Start at" value={at} min={toLocalInput(Date.now())} onChange={(e) => setAt(e.target.value)} />
          {ownAt > Date.now() ? <Button variant="primary" onClick={pick(atWhen(ownAt))}>{whenAt(ownAt, Date.now())}</Button>
            : <RowSub as="div">Pick a time that is still ahead.</RowSub>}
        </div>
      )}
      <Pick on={cur.kind === "at" && curAt !== null && curAt === resetAt} title="before the weekly reset" sub={resetAt ? whenAt(resetAt, Date.now()) : "when the desktop knows the time"} onClick={pick(reset)} />
      <Pick on={cur.kind === "backlog"} title={whenLabel({ kind: "backlog" })} sub="on the repo's list, nothing starts" onClick={pick({ kind: "backlog" })} />
    </div>
  );
}

function Models({ s, deps, put }: { s: StartBoxState; deps: StartDeps; put: Put }) {
  const [v, setV] = useState<LaunchOpts>(s.choices.launch.v ?? deps.launch);
  return (
    <>
      <div className="start-model">
        <LaunchPicker brief backends={deps.backends} value={v} defaults={deps.launch} nowLead="Starts on" onChange={(p) => setV(launchOf(deps.launch, p))} />
      </div>
      <Button variant="primary" className="start-use" onClick={() => put({ launch: { v, by: "you" } })}>use {v.model || v.effort || v.backend ? launchWords(v) : "the default model"}</Button>
    </>
  );
}

/** What the message box has under its chevron. Each line acts at once and says what it does. */
function Ways({ s }: { s: StartBoxState }) {
  return (
    <div className="start-list">
      {s.ways.map((w) => { const Icon = glyphOf(w.plan); return <Row as="button" key={w.label} onClick={w.run}><Icon size={16} aria-hidden /><RowTitle>{w.label}</RowTitle></Row>; })}
      <Row as="button" onClick={() => { s.choose(null); s.more(); }}><SlidersHorizontal size={16} aria-hidden /><RowTitle>more choices…</RowTitle><RowSub>repeats, a chain of prompts, several repos, a budget</RowSub></Row>
    </div>
  );
}

function Acts({ s, put }: { s: StartBoxState; put: Put }) {
  const { act, screen } = s.choices;
  return (
    <div className="start-list">
      {act.v === "open" && screen && <Pick on title={`Open ${screenName(screen)}`} sub="your words only named the screen" onClick={() => put({ act: { v: "open", by: "you" } })} />}
      {act.v === "build" && <Pick on title="Start a build" sub="with the repo's build button" onClick={() => put({ act: { v: "build", by: "you" } })} />}
      <Pick on={false} title="Give the words to an agent" sub="in a session of a repo" onClick={() => put({ act: { v: "run", by: "you" } })} />
    </div>
  );
}
