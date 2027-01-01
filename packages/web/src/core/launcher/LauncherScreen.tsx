/**
 * The launcher, called the start page on screen: what is up with no session open. Three views under one strip
 * (`startView.ts` decides which): **Sessions** (`SessionsView.tsx`), **Agents** (`AgentsView.tsx`), and **Cockpit**, which is this file:
 * topbar (brand, the nav menu, the readings that must be seen unprompted), the queue bars and banners, and the ONE list — every repo with its sessions and worktrees — then the
 * recently-closed, recent and hidden lists; or the external `claude`
 * processes, when that view is chosen.
 *
 * Props are what App owns (`types.ts`); a feature's state is read here through
 * its index; the launcher's own state is `useLauncherModel`'s.
 */
import { Fragment, type ReactNode } from "react";
import { ArrowDownUp, CalendarClock, Camera, ChevronsDownUp, ChevronsUpDown, Eraser, Flag, Hand, House, ListRestart, ListTodo, Loader, ScrollText, Search, Smartphone, Split, SquareTerminal, Star, Waypoints, X } from "lucide-react";
import { BRAND } from "@waterplane/shared";
import { Empty } from "../../Empty";
import { NetActivity } from "../../NetActivity";
import { HintToggle } from "../../HintLayer";
import { ago, baseName, repoAccentStyle } from "../../format";
import { STATUS_LABEL } from "../../sessionFacts";
import { listedBlockOf } from "../../attention";
import { flaggedChipTitle } from "../sessions/followUpFacts";
import { showToast } from "../../toast";
import { track } from "../../usage";
import { CliHealthChip } from "../../features/cliHealth";
import { LauncherChrome } from "./LauncherChrome";
import { BellButton } from "../../features/notifications";
import { openSearch } from "../../features/search";
import { openWaiting } from "../../waitingWork";
import { TITLE } from "../../sheetNames";
import { pickImageFor } from "../../features/images";
import { ElsewhereChip, HostSwitchKey } from "../../features/hosts";
import { Logo } from "../Logo";
import { useWide } from "../layout/layout";
import { useFirstRunWhich } from "../../features/onboard";
import { isDemo } from "../../demo/mode";
import type { LauncherProps } from "./types";
import { launcherScroll, useLauncherModel, type LauncherModel } from "./useLauncherModel";
import { noReposWords, unpinnedHeadAt } from "./model";
import { listRead } from "../../listRead";
import { RepoGroup } from "./RepoGroup";
import { UnpinnedHead } from "./UnpinnedHead";
import { ReposHead, WorkspacesHead } from "./WorkspacesHead";
import { ClosedRows } from "./ClosedRows";
import { PlainFolders } from "./PlainFolders";
import { CloseSheet } from "./CloseSheet";
import { LauncherItemKeys } from "./LauncherItems";
import { questionsWords } from "./homeWords";
import { AttentionChip } from "./AttentionChip";
import { Row, RowTitle, RowSub } from "../../kit/Row";
import { Hint } from "../../kit/Hint";
import { ViewTabs, type ViewTab } from "../../kit/ViewTabs";
import { DemoStartCue, useDemoCue } from "../../features/demoTour";
import { NavMenu, NoApprovals, OfflineCard, StandingRows, UsageKey } from "./LauncherHead";
import { SessionsView } from "./SessionsView";
import { AgentsView } from "./AgentsView";
import { SettingsKey, StartTop } from "./StartTop";
import { chooseStartView, cockpitAt, startViewOf, useLastStartView, type StartView } from "./startView";
import { useKeptScroll } from "./useKeptScroll";

export type { LauncherProps } from "./types";

const ICON = 16;

/**
 * The app mark in the topbar is `<Logo>`: the brand SVG inlined into the bundle,
 * not an `<img>`. (The old PNG existed because the Android shell's local server
 * could not serve an `.svg` it could not name; an inlined mark never asks.)
 */

/**
 * How old a repo listing may get before the launcher says so.
 *
 * `refreshRepos` runs on every socket state change and on every session switch,
 * so on a live link the answer is always seconds. Past this the listing is one
 * the host has not confirmed since — which is exactly the case where the rows
 * on screen are a memory, and the difference between "these are the repos" and
 * "these were the repos" is the difference between a tap that opens a session
 * and a tap that fails.
 */
const REPOS_STALE_MS = 60_000;

const VIEWS: ViewTab<StartView>[] = [
  { key: "sessions", label: "Sessions", title: "sessions — say what should be done, and every open tab" },
  { key: "advanced", label: "Cockpit", title: "cockpit — every repo with its sessions, branches and counts" },
  { key: "agents", label: "Agents", title: "agents — who is working, what waits for you, and how this desktop is" },
];

/** The start page: which of its three views, and what both keep (the model, the close sheet, the network mark). */
export function LauncherScreen(p: LauncherProps) {
  const m = useLauncherModel(p);
  const wide = useWide();
  const view = startViewOf({ used: useLastStartView(), wide, focus: !!p.route.focusRepo, cue: useDemoCue() });
  const pick = (v: StartView): void => {
    track(`action:launcher.view.${v}`);
    // Sessions and Agents are about every repo: a focus on one ends there, as with its own ×.
    if (v !== "advanced" && p.route.focusRepo) m.clearFocus();
    chooseStartView(v);
  };
  const tabs = <ViewTabs tabs={VIEWS} on={view} onPick={pick} label="start page views" />;
  return (
    <div className="screen">
      {view === "sessions"
        ? <SessionsView p={p} m={m} tabs={tabs} showList={() => chooseStartView("advanced")} />
        : view === "agents" ? <AgentsView p={p} m={m} tabs={tabs} showList={() => chooseStartView("advanced")} />
        : <>{wide && <div className="start-top">{tabs}</div>}<CockpitView p={p} m={m} tabs={tabs} />
          {/* The demo's first cue (features/demoTour), at a repo's button: nothing outside the demo's first minute. */}
          <DemoStartCue /></>}
      <CloseSheet p={p} m={m} />
      <NetActivity />
    </div>
  );
}

/** Today's whole page: every repo with its rows, its counts and its verbs. */
function CockpitView({ p, m, tabs }: { p: LauncherProps; m: LauncherModel; tabs: ReactNode }) {
  const { sessions, repos, reposAt, reposFailAt, launch } = p;
  // The first-run card already says what to do with no repos; the line under it would say it twice.
  const firstRunShown = useFirstRunWhich(isDemo()).which !== "none";
  const noReposText = firstRunShown ? null : noReposWords(listRead({ rows: repos, readAt: reposAt }));
  const { focusRepo, setOverlay, lastVisitedId } = p.route;
  const { openCwd, refreshRepos } = p.launchCore;
  const { clearExited } = p.verbs;
  const {
    tab, setTab, navMenu, workTotals, timedWork, visibleSessions, visibleExternal, clearFocus, repoGroups,
    sessionOrder, resetSessionOrder, waitingTotal, waitingRepliesTotal, blockedTotal, codingTotal, starredTotal, flaggedTotal, shellsTotal,
    statusFilter, setStatusFilter, statusFilterActive, toggleStatusFilter, shownSessions, sortedSessions,
    textQuery, setTextQuery, textOn, noRepoCollapsed, collapsedRepos, sessionRepoName,
    allReposCollapsed, persistCollapsedRepos, setCloseAllPick,
    repoForCwd,
  } = m;
  const wide = useWide();

  const list = useKeptScroll(launcherScroll, false, lastVisitedId, { ...cockpitAt, shown: m.shownOf });
  const focus = focusRepo ? (
    <div className="brand brand-focus" style={repoAccentStyle(focusRepo)}>
      {wide && <Logo size={32} label="" />}<span>{m.shownOf(focusRepo)}</span>
      <button className="focus-clear" title="exit repo focus — show all repos" onClick={clearFocus}><X size={14} /></button>
    </div>
  ) : null;

  return (
    <>
      <LauncherChrome off={navMenu}>
      {!wide ? <StartTop p={p} m={m} tabs={tabs} sessionsUp={false} showList={() => {}}>{focus}</StartTop> : (
        <header className="topbar launcher-top">
          {/* The mark without the wordmark, 40 = as tall as the buttons beside it. On a phone the logo is the
              top-left button of every screen (`HomeButton`). */}
          {focus ?? <div className="brand"><Logo size={40} /></div>}
          <NoApprovals mode={launch.permissionMode} setOverlay={setOverlay} />
          {/* Explain mode is global; gone once the one-time ask is answered "remove it". On a phone it is
              the ☰'s Help line, here and in a session. */}
          <HintToggle compact />
          <NavMenu m={m} sessionsUp={false} showList={() => {}} setOverlay={setOverlay} refreshRepos={refreshRepos} />
          <UsageKey sessions={sessions} setOverlay={setOverlay} />
          {/* The unprompted mark for Decision 8 — why it is here: features/cliHealth. */}
          <CliHealthChip />
          {/* An extension item with something waiting (the vault's asks), out of the ☰ menu while it waits. */}
          <LauncherItemKeys size={ICON} />
          <BellButton size={ICON} />
          <SettingsKey setOverlay={setOverlay} />
          {/* Another of your desktops waits on you: a tap opens exactly those rows. Then, with a second desktop
              saved, a split key: the next desktop / the switcher. */}
          <ElsewhereChip />
          <HostSwitchKey />
        </header>
      )}
      {p.banners}
      </LauncherChrome>

      {tab === "home" && (
        <div className="list" ref={list.ref} onScroll={list.onScroll}>
          <OfflineCard p={p} />
          <StandingRows repos={repos} />
          {repoGroups.length > 0 && (
            <div className="section section-head launcher-head">
              {/* One head for one list. It used to say "Live sessions" and a
                  second head further down said "Repos & worktrees"; the age of
                  the repo listing was stated there, and it is stated here now
                  for the same reason — a listing confirmed seconds ago needs no
                  sentence, one from before the tunnel died does. */}
              <span>Sessions &amp; repos <span className="section-hint">· {visibleSessions.length} live in {repoGroups.filter((g) => !g.workspace).length} repo{repoGroups.filter((g) => !g.workspace).length === 1 ? "" : "s"}{sessionOrder.length ? " · custom order" : ""}
                {/* Said only when a re-read FAILED after the listing landed: an old
                    listing on its own means nobody asked (the repos are re-read on
                    a connect, a turn's end, coming back here), and stating the
                    host's silence over a healthy link was a false alarm. */}
                {reposAt && reposFailAt > reposAt && Date.now() - reposAt > REPOS_STALE_MS
                  ? <> — repos as of {ago(reposAt)}, the host hasn’t answered since</>
                  // The drag hint only while two session rows are on screen: with
                  // every repo folded it pointed at rows nobody could see.
                  : shownSessions.filter((s) => statusFilter || textOn || !collapsedRepos.has(sessionRepoName(s))).length > 1 ? <> — hold a row to drag</> : null}</span></span>
              {/* Chips + actions in ONE .head-acts. The actions are ICON buttons
                  (.head-act), not text links: four 11.5px links wrapped this head
                  onto two rows on a phone and each was a sub-fingertip target. */}
              <span className="head-acts tight">
              {/* The two attention chips: one component, and each number is
                  `attentionCut`'s — the same call the sheet it opens lists
                  with, so a tap shows exactly the sessions counted. The
                  questions sheet answers offline; the blocked sheet groups
                  sign-in, network, spend and the usage limit's resume queue. */}
              <AttentionChip kind="wait" n={waitingTotal} replies={!!waitingRepliesTotal} noun={questionsWords(waitingTotal).replace(/^\d+ /, "")}
                onClick={() => { track("overlay:questions"); setOverlay("questions"); }} />
              <AttentionChip kind="blocked" n={blockedTotal} hint="limit.open"
                onClick={() => { track("overlay:limits"); setOverlay("limits"); }} />
              {/* What only a person moves, and what never left this phone: each number is the one on the page it opens. */}
              {workTotals.tap > 0 && (
                <button className="repo-group-stat queued" title={`${workTotals.tap} ${workTotals.tap === 1 ? "item" : "items"} nothing starts but you — tap to see ${workTotals.tap === 1 ? "it" : "them"}`}
                  onClick={() => openWaiting({ group: "tap" })}>
                  <Hand size={13} />{workTotals.tap} wait{workTotals.tap === 1 ? "s" : ""} for your tap
                </button>
              )}
              {workTotals.unsent > 0 && (
                <button className="repo-group-stat queued" title={`${workTotals.unsent} not sent from this phone yet — tap to see ${workTotals.unsent === 1 ? "it" : "them"}`}
                  onClick={() => openWaiting({ group: "unsent" })}>
                  <Smartphone size={13} />{workTotals.unsent} not sent yet
                </button>
              )}
              {codingTotal > 0 && (
                // Same filter as the group chips, unscoped: this count is over
                // every repo, so the rows it shows are too.
                <button className={`repo-group-stat coding${statusFilterActive("coding") ? " on" : ""}`}
                  title={`${codingTotal} session${codingTotal > 1 ? "s" : ""} working — tap to show only those`}
                  onClick={() => toggleStatusFilter("coding")}>
                  <Loader size={13} className="spin" />{codingTotal} working
                </button>
              )}
              {starredTotal > 0 && (
                // The one mark the user put there by hand, and until now the
                // only one you could not get back to: a star painted the row
                // and nothing else, so "show me the ones I flagged" meant
                // scrolling every repo looking for filled stars.
                <button className={`repo-group-stat starred${statusFilterActive("starred") ? " on" : ""}`}
                  title={`${starredTotal} starred session${starredTotal > 1 ? "s" : ""} — tap to show only those`}
                  onClick={() => toggleStatusFilter("starred")}>
                  <Star size={13} fill="currentColor" />{starredTotal} starred
                </button>
              )}
              {flaggedTotal && (
                // The follow-up flags, beside the star they sit beside on
                // every row: the tap is the cut (R-sessions-045), coloured by
                // who set them, or the text colour when that is several.
                <button className={`repo-group-stat fu-${flaggedTotal.tone}${statusFilterActive("followup") ? " on" : ""}`}
                  data-hint="session.followup" title={flaggedChipTitle(flaggedTotal.n)}
                  onClick={() => toggleStatusFilter("followup")}>
                  <Flag size={13} fill="currentColor" />{flaggedTotal.n} flagged
                </button>
              )}
              {shellsTotal > 0 && (
                // Sessions running background shells — a session with only
                // quiet ones reads `done` (`sessionStatus`), so this is its
                // own count for the same reason `starredTotal` is: orthogonal
                // to the working/idle badge, and not a sixth roll-up bucket.
                <button className={`repo-group-stat coding${statusFilterActive("shells") ? " on" : ""}`}
                  title={`${shellsTotal} session${shellsTotal > 1 ? "s" : ""} running background shells — tap to show only those`}
                  onClick={() => toggleStatusFilter("shells")}>
                  <SquareTerminal size={13} />{shellsTotal} with shells
                </button>
              )}
              {sessionOrder.length > 0 && <button className="head-act" aria-label="reset order" title="reset order — drop the custom order and go back to creation order" onClick={() => { track("action:session.order.reset"); resetSessionOrder(); showToast("order reset to oldest-first"); }}><ListRestart size={ICON} /></button>}
              {/* Two verbs, not one toggle: a single icon that flips between
                  ⇕ and ⇳ read as one control with a state nobody could see. */}
              <button className="head-act" aria-label="expand all repo groups"
                title={noRepoCollapsed ? "expand all — every repo group is already open" : "expand all — every repo group opens"}
                onClick={() => { track("action:repo.expand.all"); persistCollapsedRepos(new Set()); }}>
                <ChevronsUpDown size={ICON} />
              </button>
              <button className="head-act" aria-label="collapse all repo groups"
                title={allReposCollapsed ? "collapse all — every repo group is already folded" : "collapse all — headers stay, session and worktree rows hide"}
                onClick={() => { track("action:repo.collapse.all"); persistCollapsedRepos(new Set(repoGroups.map((g) => g.repoName))); }}>
                <ChevronsDownUp size={ICON} />
              </button>
              {/* The three verbs that are about the SET of repos, not one of
                  them — they headed the repos section that this list absorbed,
                  and there is nowhere else for them to be. */}
              {/* Icon keys (owner 2026-11-20: the words were noise once learned; the ☰
                  carries the same verbs worded). The aria-label keeps each key's name. */}
              <button className="head-act" aria-label="Fan out" title="fan out — run one prompt in several repos at once (a fresh session each)" onClick={() => { track("overlay:fanout"); setOverlay("fanout"); }}><Split size={ICON} /></button>
              <button className="head-act" aria-label={TITLE.waiting} title="backlog — every piece of work that waits, runs or ran, in every repo"
                onClick={() => openWaiting()}><ListTodo size={ICON} /></button>
              {/* What starts at a set time, and how soon: the two nearest spans that hold something, and its tap opens
                  exactly those items. Not drawn when nothing has a time. */}
              {timedWork && (
                <button className="head-act head-act-wide"
                  title={`start at a set time: ${timedWork.words}${timedWork.rest ? `, and ${timedWork.rest} later` : ""} — tap to see ${timedWork.keys.length === 1 ? "it" : `these ${timedWork.keys.length}`}`}
                  onClick={() => { track("action:launcher.timed"); openWaiting(timedWork); }}>
                  <CalendarClock size={ICON} /><span className="head-act-n">{timedWork.words}</span>
                </button>
              )}
              <button className="head-act" aria-label="sync repos" title="sync repos — pull, push or sync every repo at once" onClick={() => { track("overlay:reposync"); setOverlay("reposync"); }}><ArrowDownUp size={ICON} /></button>
              {visibleSessions.some((s) => !s.running && !listedBlockOf(s)) && <button className="head-act" aria-label="clear exited sessions" title="clear exited — drop the sessions that have already ended" onClick={clearExited}><Eraser size={ICON} /></button>}
              {visibleSessions.length > 0 && (
                <button className="head-act danger" data-hint="session.close.all" aria-label="Close sessions"
                  title={`close sessions — review the ${visibleSessions.length} listed, cut by state, idle time, what is still running underneath, or a repo`}
                  onClick={() => setCloseAllPick("*")}>
                  <X size={ICON} />
                </button>
              )}
              </span>
            </div>
          )}
          {(repoGroups.length > 0 || textOn) && (
            // The quick filter: always on screen, filters the rows by what they
            // SHOW. Searching what the sessions SAID is its second option, the
            // key at its end, carrying the typed words (owner 2026-11-20: the
            // head row's separate Search key folded in here — one place to search).
            <div className="section quick-filter">
              <Search size={14} className="quick-filter-icon" />
              <input type="search" value={textQuery} placeholder="filter sessions & repos"
                aria-label="filter sessions and repos by the text on their rows"
                onChange={(e) => setTextQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape" && textQuery) { e.preventDefault(); e.stopPropagation(); setTextQuery(""); } }} />
              {textOn && <span className="quick-filter-n">{shownSessions.length} of {sortedSessions.length}</span>}
              {textOn && (
                <button className="head-act" aria-label="clear the filter" title="clear the filter — every row again"
                  onClick={() => setTextQuery("")}><X size={ICON} /></button>
              )}
              <button className="head-act" aria-label="search what sessions said"
                title={textOn ? `search what the sessions SAID for “${textQuery.trim()}” — every transcript, on the desktop` : "search what the sessions SAID — every transcript, on the desktop"}
                onClick={() => { track("action:launcher.search"); openSearch(null, textQuery); }}><ScrollText size={ICON} /></button>
            </div>
          )}
          {statusFilter && (
            // Says what is being hidden and why, because the alternative
            // reading of a short list is "my sessions are gone". Counts come
            // from the unfiltered list, so "2 of 31" is the whole answer.
            <div className="section filter-bar">
              <span className="filter-bar-txt">
                showing {STATUS_LABEL[statusFilter.status]}{statusFilter.repo ? ` in ${statusFilter.repo}` : ""}
                {statusFilter.status === "worktrees" && statusFilter.repo
                  ? <>{" · "}{m.worktreesOf(statusFilter.repo).length} worktree{m.worktreesOf(statusFilter.repo).length === 1 ? "" : "s"}, {shownSessions.length} of {sortedSessions.length} sessions</>
                  : <>{" · "}{shownSessions.length} of {sortedSessions.length}</>}
                {shownSessions.length === 0 && statusFilter.status !== "worktrees" && (statusFilter.status === "starred" ? " — nothing is starred any more"
                  : statusFilter.status === "followup" ? " — nothing is flagged any more"
                  : statusFilter.status === "shells" ? " — no session is running one any more"
                  : " — nothing is in that state any more")}
              </span>
              <button className="filter-bar-clear" title="clear the filter — show every live session again"
                onClick={() => setStatusFilter(null)}><X size={13} /> clear</button>
            </div>
          )}
          <PlainFolders refreshRepos={refreshRepos} />
          {/* Workspaces first and apart from the repos (R-workspaces-002); "New workspace" sits in this head, above the list.
              Drawn unfiltered only: a filter shows the rows it counted, not a head with a button. */}
          {!statusFilter && !textOn && repoGroups.some((g) => g.workspace) && <WorkspacesHead />}
          {repoGroups.map(({ repoName, sessions: groupSessions, workspace }, i) => (
            <Fragment key={`g:${repoName}`}>
              {!workspace && i > 0 && repoGroups[i - 1]!.workspace && !statusFilter && !textOn && <ReposHead />}
              {/* Where the pinned block ends: what the rest are and their order (drawn only once a repo is pinned). */}
              {unpinnedHeadAt(repoGroups, i) && <UnpinnedHead n={repoGroups.length - i} />}
              <RepoGroup p={p} m={m} repoName={repoName} sessions={groupSessions} />
            </Fragment>
          ))}
          {noReposText && <Empty>{noReposText}</Empty>}
          {textOn && repoGroups.length === 0 && <Empty>No session or repo shows “{textQuery.trim()}”. The search at the end of the filter looks through what sessions said.</Empty>}

          <ClosedRows p={p} m={m} />
        </div>
      )}

      {tab === "external" && (
      <div className="list">
        <div className="section section-head">
          <span>External claude processes</span>
          <button className="head-act" title="back to the sessions this app started"
            onClick={() => setTab("home")}><House size={13} /> On this desktop</button>
        </div>
        {visibleExternal.length === 0 && <Empty>No `claude` running outside {BRAND.name}. Started one in a terminal? It shows here.</Empty>}
        {visibleExternal.map((e) => (
          <Row key={e.pid} kind="wrap">
            <Row as="button" kind="grow" onClick={() => openCwd(e.cwd, baseName(e.cwd), true)}>
              <RowTitle className="mono">{baseName(e.cwd)}</RowTitle>
              <RowSub>pid {e.pid} · <Waypoints size={12} /> resume here</RowSub>
            </Row>
            {repoForCwd(e.cwd) && <button className="row-act" title="send image to this repo" onClick={() => pickImageFor(repoForCwd(e.cwd)!.id)}><Camera size={ICON} /></button>}
          </Row>
        ))}
        <Hint>Can't attach to another terminal's TTY directly — "resume here" opens a session here in that directory with <span className="mono">--continue</span>.</Hint>
      </div>
      )}
    </>
  );
}
