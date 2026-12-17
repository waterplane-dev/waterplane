/**
 * One repo on the launcher's ONE list: its header (the roll-up chips, every
 * repo verb, the "⋯" menu), its worktrees as start-point rows, and — unless
 * collapsed — its live sessions, each followed by the agent worktrees it made.
 */
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CalendarClock, Camera, Check, ChevronDown, ChevronRight, CircleAlert, CircleSlash, ClipboardCheck, CloudOff, Download, ExternalLink, EyeOff, FileDiff, Flag, FolderTree, GitBranch, Hammer, HeartPulse, Hourglass, Images, LifeBuoy, ListChecks, ListTodo, Loader, Minus, MoreHorizontal, Plus, SendHorizontal, SquareCheckBig, Star, Terminal, X } from "lucide-react";
import type { RepoTarget, SessionInfo } from "@waterplane/shared";
import { branchLabel, horizonWords, isoWeekOf, isWorkspaceTarget, repoBranchLabel, rescuedChipText, withShownName } from "@waterplane/shared";
import { repoAccentStyle } from "../../format";
import { isBudgetHeld } from "../../sendIntent";
import { intentRowKey } from "../../activityRows";
import { queuedChipHeld } from "../../backlogFilter";
import { repoClocksLabel } from "../../clockCuts";
import { isNativeShell } from "../../hostUrl";
import { RepoHealthMenuItem } from "../../RepoHealthRegion";
import { OptInMenuItem } from "../../OptInRegion";
import { gitPending, gitTitle, noOrigin } from "../../gitCounts";
import { track } from "../../usage";
import { prefRef } from "../prefs";
import { openBuildFor, useBuildBusy } from "../../features/build";
import { openPullRules } from "../../features/pull";
import { openScheduleCut } from "../../features/schedule";
import { openAssessFor, openBacklogCut, openBacklogFor } from "../../features/backlog";
import { openActivity } from "../../features/activity";
import { openRepoHealth, openSetup } from "../../features/setup";
import { openSetupCheck } from "../../features/setupCheck";
import { openRepoSetup } from "../../features/repoSetup";
import { RepoTilesFrame } from "./RepoTilesFrame";
import { healthChip } from "../../healthIndexWords";
import { openBrowseFor, openGalleryFor, openOutboxFor, pickImageFor } from "../../features/images";
import type { LauncherProps } from "./types";
import type { LauncherModel } from "./useLauncherModel";
import { openingText, openingTitle, queuedChipCut, repoOnlyControls, setupMenuAim, setupMenuLabel, setupMenuTitle, setupTitle } from "./model";
import { SessionRow } from "./SessionRow";
import { RepoShownAs } from "./RepoShownAs";
import { RepoPin } from "./RepoPin";
import { ExtBoundary } from "../ExtBoundary";
import { shellBackend } from "../../backendCaps";
import { repoActions, repoChips } from "../extensionPoints";
import { ExtRepoChip } from "./ExtRepoChip";
import { AttentionChip } from "./AttentionChip";
import { LeftoverHead, LeftoverLine, LeftoverRemove, useLeftovers } from "./LeftoverWorktrees";
import { flaggedChipTitle } from "../sessions/followUpFacts";
import { RowTitle, RowSub } from "../../kit/Row";
import type { RepoActionItem } from "../featureRun";
import { MenuGroup } from "./LauncherItems";
import { capFirst, counted, gitParts, gitWords, newFilesWords, rescuedChipTitle, setupLine, WORK_EXT } from "./homeWords";

const ICON = 16;

export function RepoGroup({ p, m, repoName, sessions: groupSessions }: {
  p: LauncherProps; m: LauncherModel; repoName: string; sessions: SessionInfo[];
}) {
  const { intents, openGitFor } = p;
  const { focusRepo, setOverlay } = p.route;
  const { toggleHideRepo, openingCwds } = p.view;
  const { openRepo, openShell, setBranchPick, refreshRepos } = p.launchCore;
  // Drawn only when this desktop lists a shell backend — an older host has none.
  const canShell = !!shellBackend(p.backends);
  const { enterOldestPending, enterLater } = p.queue;
  const {
    primaryRepo, worktreesOf, attentionByRepo, statusFilter, textOn, collapsedRepos, toggleRepoCollapsed, openFocusWindow,
    statusFilterActive, toggleStatusFilter, waitingRepliesByRepo, queuedByRepo, rescuedByRepo, intentById, clocksPerRepo, starredByRepo, flaggedByRepo,
    repoMenu, setRepoMenu, setCloseAllPick,
  } = m;
  const n = groupSessions.length;
  // The group's KEY is `repoName` (colour, fold, filters, focus); WORDS say `shown` (`repoShown`).
  const shown = m.shownOf(repoName);
  const main = primaryRepo(repoName);
  // A workspace is not a code repo: no changes/push door, no build, no health or setup readings (R-workspaces-002).
  const ws = isWorkspaceTarget(main); // wording only; what a card carries is `repoOnly` (`repoOnlyControls`)
  const repoOnly = repoOnlyControls(main);
  const wts = worktreesOf(repoName);
  const wt = wts.length;
  // Worktrees the host names no live owner for — not one whose owner is merely
  // filtered out of view. Each is asked whether anything lives only in it.
  const orphans = wts.filter((t) => !t.ownerSessionId);
  const { readings: leftovers, recheck: recheckLeftovers } = useLeftovers(orphans.map((t) => t.id));
  const leftoverChanged = () => { refreshRepos(); recheckLeftovers(); };
  // Extension lines for the ⋯, by group: Requirements is work; the rest
  // (Permission rules, Vault: this repo, …) are about how the repo is set up.
  const extActions = { work: [] as RepoActionItem[], setup: [] as RepoActionItem[] };
  if (main && repoOnly && repoMenu === repoName) for (const a of repoActions(main)) (WORK_EXT.has(a.feature) ? extActions.work : extActions.setup).push(a);
  const extAct = (a: RepoActionItem) => (
    <ExtBoundary key={a.key} feature={a.feature} what={`its ${a.id} action`}>
      <button className="more-act" title={a.title} onClick={() => { track(`action:repo.ext.${a.id}`); setRepoMenu(null); a.run(); }}><a.icon size={ICON} />{capFirst(a.label)}</button>
    </ExtBoundary>
  );
  const att = attentionByRepo.get(repoName) ?? { wait: 0, blocked: 0, coding: 0, done: 0, exited: 0 };
  // A filter is an explicit "show me these", so it wins over a collapsed
  // group: leaving the group collapsed would answer the tap by hiding
  // exactly the rows it counted.
  // A repo with nothing running wears the SAME header as one with twelve
  // sessions — chevron, band, type, buttons. It used to be a slimmer chevron-less
  // row, and the owner read that difference as "this repo can do less" (it
  // cannot: same verbs). It stays one line only because it has no chip row.
  const idle = n + wt === 0;
  // An idle repo's fold is NOT the persisted collapsed set: that set defaults to
  // open, and sixteen sessionless repos each opened onto a "no session" line is
  // the wall the slim row was made to avoid. So it starts folded and opening it
  // lasts this screen only — what it reveals is a pointer, not rows to keep.
  const [idleOpen, setIdleOpen] = useState(false);
  // A filter (chip or typed words) shows the rows it found, folded or not.
  const collapsed = idle ? !idleOpen : !statusFilter && !textOn && collapsedRepos.has(repoName);
  // A fold or unfold moves the list to this repo's header. Unfolding left the
  // revealed rows wherever the header happened to sit — often one row above the
  // bottom edge, so the tap seemed to do nothing. Folding from deep inside the
  // group (the header is sticky, so it is tappable there) dropped the rows above
  // the viewport and left the reader at some later repo with the header gone.
  // The header itself is sticky, so its rect is where it is PINNED, not where it
  // lives: the zero-height anchor before it marks the real position.
  // Unfolding goes further (setting `unfoldToEnd`, default on): to the END of
  // what it revealed, so the last row sits at the bottom edge (the sticky header
  // stays pinned above a long group). A group whose end is already on screen is
  // left where it is.
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const endRef = useRef<HTMLSpanElement | null>(null);
  const scrollOnFold = useRef(false);
  useLayoutEffect(() => {
    if (!scrollOnFold.current) return;
    scrollOnFold.current = false;
    const a = anchorRef.current;
    const list = a?.closest<HTMLElement>(".list");
    if (!a || !list) return;
    const listTop = list.getBoundingClientRect().top;
    const e = endRef.current;
    if (!collapsed && e && prefRef("unfoldToEnd").current) {
      const end = e.getBoundingClientRect().top - listTop;
      if (end > list.clientHeight) list.scrollTo({ top: list.scrollTop + end - list.clientHeight, behavior: "smooth" });
      return;
    }
    const top = a.getBoundingClientRect().top - listTop + list.scrollTop;
    list.scrollTo({ top, behavior: "smooth" });
  }, [collapsed]);
  const foldToggle = () => {
    scrollOnFold.current = true;
    if (idle) { track("action:repo.collapse"); setIdleOpen((v) => !v); } else toggleRepoCollapsed(repoName);
  };
  const groupHead = (
    <div className={`section repo-group${idle ? " idle" : ""}`} style={repoAccentStyle(repoName)}>
      {/* Every header folds, idle or not: an idle one opens onto a line that
          SAYS nothing is running and points at the "+" (see `idleEmpty`). */}
      {/* Name + the wrapping verbs share one line box; ⋯ and × sit OUTSIDE it
          (`.repo-group-pin`) so a long name or big type moves files/git/build
          onto a second line while those two stay top-right. */}
      <div className="repo-group-line">
      <button className="repo-group-toggle"
        title={idle ? `${collapsed ? "show" : "hide"} — no session open in ${shown}`
          : collapsed ? `show ${n} session${n === 1 ? "" : "s"}${wt > 0 ? ` and ${wt} worktree${wt === 1 ? "" : "s"}` : ""}`
          : `hide ${n} session${n === 1 ? "" : "s"}${wt > 0 ? ` and ${wt} worktree${wt === 1 ? "" : "s"}` : ""}`}
        onClick={foldToggle}>
        {collapsed ? <ChevronRight size={17} /> : <ChevronDown size={17} />}
        <span>{shown}</span>
      </button>
      <span className="repo-group-acts">
        {/* Repo-level affordances, mirrored from where they already live: the
            inbox/untracked count badges the live rows carry, and the build
            button from the "Repos & worktrees" rows. With the group collapsed
            the header stands in for every row, so it has to answer "is there
            anything in the inbox?" and "build it" without expanding first. */}
        {main && (
          // A count on a button is a promise about what opening it shows. The
          // gallery's own default is the outbox in the last 4h, so tapping "42"
          // landed on an empty grid — the badge said 42, the sheet said 0.
          // Carry the scope AND the window the number came from.
          // The count itself is listed under New session (`.repo-pending`); this
          // stays the door to the files either way.
          <button className="focus-btn"
            title={main.outboxCount > 0 ? `${main.outboxCount} new or modified outbox file${main.outboxCount > 1 ? "s" : ""} since last opened — open files` : `files in ${shown}`}
            aria-label="Images & documents"
            onClick={() => { track("action:repo.files.header"); main.outboxCount > 0 ? openOutboxFor(main.id) : openGalleryFor(main.id); }}>
            <Images size={15} />
          </button>
        )}
        {/* Always drawn: the git view is where a PUSH lives, and commits waiting
            to go out leave the tree clean — gating on changed files hid it
            exactly then. The counts are files, then ↑out ↓in. */}
        {main && repoOnly && (
          <button className={`focus-btn${gitParts(main).length ? "" : " count"}`} aria-label="Changes"
            title={main.gitFailed ? `the last ${main.gitFailed.verb} failed — open git to see why` : main.gitRunning ? `${main.gitRunning === "push" ? "a push" : main.gitRunning === "check" ? "a check" : "a pull"} is running on the desktop — open git to follow it` : gitTitle(main)}
            onClick={() => openGitFor(main.id)}>
            {/* A push runs the pre-push checks for minutes; the spinner says so
                here, so the row is not read as "22 still to push, nothing doing". */}
            {main.gitRunning ? <Loader size={13} className="spin" /> : <FileDiff size={13} />}
            {/* The counts ("2 to commit", "1 to push") are listed under New session;
                with nothing waiting the bare word says this is the door to Changes. */}
            {gitParts(main).length ? null : "Changes"}
            {noOrigin(main) && <span className="git-ab no-origin"><CloudOff size={12} />no remote</span>}
            {main.gitFailed && <span className="git-ab failed"><CircleAlert size={12} />{main.gitFailed.verb} failed</span>}
          </button>
        )}
        {/* Build stays ON the header. It is the rate-limit escape
            hatch — the thing you reach for when a session cannot
            run — so it may not be a tap deeper behind "⋯". Camera,
            first prompt, focus, branch and hide are: seven
            always-on 42px buttons need ~300px, which on a phone
            left no room for the name and broke the strip onto a
            line of its own under every header. */}
        {main && repoOnly && <BuildHeaderButton repo={main} repoName={shown} />}
      </span>
      </div>
      <span className="repo-group-pin">
        <button className={`focus-btn${repoMenu === repoName ? " on" : ""}`} aria-label="More actions" aria-expanded={repoMenu === repoName}
          title="more actions" onClick={() => { track("action:repo.more"); setRepoMenu((v) => (v === repoName ? null : repoName)); }}><MoreHorizontal size={17} /></button>
        {n > 0 && (
          <button className="focus-btn danger" aria-label={`Close sessions in ${shown}`}
            title={`close sessions in ${shown} — review the ${n} here, cut by state, idle time, or what is still running underneath`}
            onClick={() => setCloseAllPick(repoName)}><X size={18} /></button>
        )}
      </span>
      {/* Status roll-up: what the rows under this header are doing, in
          the same order and with the same wording as the row badges.
          `waiting` keeps the pulse (it is the one that wants you); the
          rest are quiet counts so a collapsed group still reads at a
          glance. Zero buckets render nothing — a row of "0"s would be
          noise on a phone-width header.
          EVERY chip — session count, worktrees, the roll-up — lives in
          its OWN full-width row under the name. Mixed into the name
          line they wrapped wherever the name happened to run out of
          width, so one group showed two chips beside the name with a
          third dangling underneath while the next split 1/2: ragged,
          per-group header heights, and the counts stopped reading as
          one cluster. The name keeps the line above to itself.
          The roll-up chips are BUTTONS and sit OUTSIDE the collapse
          toggle: each one filters the list to the rows it counts,
          which is the tap everyone tries first, and a button inside
          the toggle button would be invalid markup (and would
          collapse the group on the way past). The total focuses the repo
          and the worktree chip cuts to the worktree rows. */}
      <span className="repo-group-stats">
      {/* `.repo-group-flow`: New session's column and the chips, one block — on a phone-wide busy
          card the chips fill the room beside the column, then run full width under it (styles.css). */}
      <span className="repo-group-flow">
        {/* **New session**: the one way a repo begins work, worded under its
            name (whole-app journey spec D3). It was a "+ now" / "+ later"
            pair; "later" (`enterLater`, words held for a new session when the
            repo is free) moved into Send's menu as "Start a new session when
            free", so the row says one verb and the common path is one tap.
            Never a spinner: what is already in flight is on the chip below
            (see openingCwds); New session can always start the NEXT one. An
            opened idle repo's empty line points here, so it is outlined to be
            found (`.lead`). */}
        {main && (() => {
          const opening = openingCwds.get(main.worktreePath);
          return (
            <span className="repo-start">
              <button className={`repo-start-btn${idle && !collapsed ? " lead" : ""}`}
                title={opening ? `new session in ${shown} · ${main.branch}, another one now — ${openingTitle(opening)}`
                  : `new session in ${shown} · ${main.branch}, opened now`}
                onClick={() => { track("action:repo.new.header"); openRepo(main); }}>
                <Plus size={15} />New session
              </button>
              {/* What waits in the repo, one fact per line under the verb
                  (owner, 11-19): files to look at, then git. Every number
                  carries its noun (spec D2); each line opens its screen. */}
              {(main.outboxCount > 0 || gitParts(main).length > 0) && (
                <span className="repo-pending">
                  {main.outboxCount > 0 && (
                    <button className="repo-pending-line" title={`${newFilesWords(main.outboxCount)} since last opened — open images & documents`}
                      onClick={() => { track("action:repo.files.pending"); openOutboxFor(main.id); }}>
                      <Images size={13} />{newFilesWords(main.outboxCount)}
                    </button>
                  )}
                  {gitParts(main).map((w) => (
                    <button key={w} className="repo-pending-line" title={`${gitTitle(main)} — open Changes`}
                      onClick={() => { track("action:repo.git.pending"); openGitFor(main.id); }}>
                      <FileDiff size={13} />{w}
                    </button>
                  ))}
                </span>
              )}
            </span>
          );
        })()}
        <span className="repo-group-chips">
        {/* The branch is what the repo row used to say under the
            name, and it is the one fact a repo with nothing
            running still has. With sessions it is redundant — each
            row is titled by its own branch — so it steps aside.
            There is no session-total chip: the owner cut it as not
            worth its width — the status chips beside it already
            split the same rows, and focus is in the ··· menu. */}
        {n === 0 && main && branchLabel(main) && <span className="repo-group-branch" title={`${repoBranchLabel(withShownName(main))} — nothing running`}>{branchLabel(main)}</span>}
        {/* A count on a control is a filter: the worktree rows under this
            header, plus any session running in one, and nothing else. */}
        {wt > 0 && (
          <button className={`repo-group-stat wt${statusFilterActive("worktrees", repoName) ? " on" : ""}`}
            title={`${wt} open worktree${wt > 1 ? "s" : ""} in ${shown} — tap to show only those`}
            onClick={() => toggleStatusFilter("worktrees", repoName)}>
            <GitBranch size={13} />{counted(wt, "branch copy", "branch copies")}
          </button>
        )}
        {/* The host checks repo wiring on its own (setupwatch.ts) —
            this chip is the only place that check surfaces, since
            the whole point is a repo nobody thought to inspect. No
            chip when the verdict is missing: unchecked is not
            clean, but it is also not something to badge. */}
        {/* Two different questions, two different fields. GATE is
            `issues > 0`, not `!ok`: `ok` means "nothing FAILING", and
            most of these checks can only warn — gating on `!ok` was
            blank on a repo whose checklist was full of amber, and a
            thing to look at is still something to do. STYLE is `!ok`
            (never `failing`, a field the host deleted — it was an
            exact complement of `ok` and `setupwatch.ts` drops it on
            a reload from disk, which read every failing repo as
            amber for up to 6 hours after a restart).
            **Findings live HERE; the menu entry below is the door
            for a repo with none** — a clean or never-inspected repo
            has nothing to badge and still has a checklist to open,
            so the two are not alternatives and neither replaces the
            other. */}
        {(() => {
          // The health score, one weekly number out of 100. ABSENT on the wire =
          // no chip (never `Health 0`). An entry under the severe line wears the
          // danger colour, one under the warn line or a called drop the warn
          // colour, a called rise the calm one; otherwise a plain readout. The tap
          // opens the readings sheet, whose first section is this number.
          const hc = main ? healthChip(main.healthIndex, shown, isoWeekOf(new Date().toISOString().slice(0, 10))) : null;
          if (!main || !repoOnly || !hc) return null;
          const Arrow = hc.arrow === "down" ? ArrowDown : hc.arrow === "up" ? ArrowUp : hc.arrow === "flat" ? Minus : null;
          return (
            <button className={`repo-group-stat health${hc.tone ? ` ${hc.tone}` : ""}`} title={hc.title}
              onClick={() => { track("action:repo.healthindex"); openRepoHealth(main); }}>
              <HeartPulse size={13} />{hc.label}{Arrow ? <Arrow size={12} /> : null}{hc.delta}
            </button>
          );
        })()}
        {repoOnly && main?.setup && main.setup.issues > 0 && (
          <button className={`repo-group-stat ${!main.setup.ok ? "bad" : "warn"}`} title={setupTitle(main.setup)}
            onClick={() => { track("action:repo.setup"); openSetupCheck(main.id, { weight: "finding" }); }}>
            <ListChecks size={13} />{main.setup.issues} to fix
          </button>
        )}
        {(() => {
          // Same receipt the repo row carried: the tap is in the
          // queue, which is otherwise invisible until the session
          // exists. It lives HERE and not on the "+" — a spinner
          // in place of the button reads as "you cannot start
          // another", which is the opposite of what is true.
          const o = main && openingCwds.get(main.worktreePath);
          return o ? (
            <button className="repo-group-stat" title={`${openingTitle(o)} — open its screen`}
              onClick={() => { track("action:repo.pending.open"); enterOldestPending(main!.worktreePath); }}>
              <Loader size={12} className="spin" />{openingText(o)}
            </button>
          ) : null;
        })()}
        {/* The per-repo twins of the launcher's attention chips — the same
            component and the same `sessionStatus` buckets; here a tap is the
            launcher's filter on this repo, so it shows exactly these rows. */}
        <AttentionChip kind="blocked" n={att.blocked} repo={shown} on={statusFilterActive("blocked", repoName)}
          onClick={() => toggleStatusFilter("blocked", repoName)} />
        <AttentionChip kind="wait" n={att.wait} repo={shown} on={statusFilterActive("wait", repoName)} noun={att.wait === 1 ? "question" : "questions"}
          replies={!!waitingRepliesByRepo.get(repoName)} onClick={() => toggleStatusFilter("wait", repoName)} />
        {att.coding > 0 && (
          <button className={`repo-group-stat coding${statusFilterActive("coding", repoName) ? " on" : ""}`}
            title={`${att.coding} session${att.coding > 1 ? "s" : ""} in ${shown} working — tap to show only those`}
            onClick={() => toggleStatusFilter("coding", repoName)}>
            <Loader size={13} className="spin" />{att.coding} working
          </button>
        )}
        {att.done > 0 && (
          <button className={`repo-group-stat done${statusFilterActive("done", repoName) ? " on" : ""}`}
            title={`${att.done} session${att.done > 1 ? "s" : ""} in ${shown} idle — turn finished; tap to show only those`}
            onClick={() => toggleStatusFilter("done", repoName)}>
            <Check size={13} />{att.done} idle
          </button>
        )}
        {att.exited > 0 && (
          <button className={`repo-group-stat exited${statusFilterActive("exited", repoName) ? " on" : ""}`}
            title={`${att.exited} exited session${att.exited > 1 ? "s" : ""} in ${shown} — tap to show only those`}
            onClick={() => toggleStatusFilter("exited", repoName)}>
            <CircleSlash size={11} />{att.exited} exited
          </button>
        )}
        {(queuedByRepo.get(repoName)?.length ?? 0) > 0 && (() => {
          // Waiting, not running: its own chip because "queued"
          // and "working" are the two states people conflate, and
          // the launcher showed only the second. Taps through to
          // Activity, which is the one screen that follows a
          // piece of work for its whole life.
          //
          // A COUNT ON A CONTROL IS A FILTER: it used to open the
          // unfiltered list — two hundred rows, this repo's
          // fifteen nowhere named, and the reader left to
          // re-derive them. It opens on exactly the rows it
          // counted, by the keys it counted them with, and the
          // sheet says so and carries the way out.
          const keys = queuedByRepo.get(repoName) ?? [];
          const q = keys.length;
          // How many of them the BUDGET is holding, said on the
          // chip: a bare "4" beside a queue that cannot move read
          // as four rows that had gone missing.
          const keySet = new Set(keys);
          // `isBudgetHeld` is the re-time sheet's test too, so
          // this count and *let these N past the budget* agree.
          const heldNow = Date.now();
          const held = intents.filter((i) => keySet.has(intentRowKey(i.id)) && isBudgetHeld(i, heldNow, intentById)).length;
          return (
            <button className="repo-group-stat queued"
              title={`${q} command${q > 1 ? "s" : ""} waiting to run in ${shown} — on this device or held by the desktop${held ? `; ${held} held by the usage budget` : ""}. Tap to show only those.`}
              onClick={() => {
                // When every row counted is this repo's queued
                // WORK in one checkout, the tap opens its backlog
                // cut to exactly those — the list where they can
                // be ticked, re-timed together or started past the
                // budget. Activity only reads; it is the fallback
                // for a count that holds phone-side sends too.
                // `queuedChipCut` is the one test of "are these all the
                // Backlog's rows" — a queued build or launch is counted
                // here but is not on that list.
                const cut = queuedChipCut(keys, intents);
                if (cut.kind === "backlog") {
                  track("action:repo.queued.backlog");
                  openBacklogCut(cut.cwd, cut.ids, `the ${q} waiting in ${shown}`);
                  return;
                }
                track("action:repo.queued.open");
                openActivity({ keys, label: `the ${q} waiting in ${shown}` });
              }}>
              <Hourglass size={12} />{q} queued{queuedChipHeld(q, held)}
            </button>
          );
        })()}
        {(rescuedByRepo.get(repoName)?.length ?? 0) > 0 && (() => {
          // **Words the app rescued by itself and filed here** — red, because
          // nothing will run them and somebody has to take care of each. A COUNT
          // ON A CONTROL IS A FILTER: the tap carries the keys the number was
          // made of (`rescuedKeysByRepo`), into the backlog cut when they are all
          // its rows in one checkout (`queuedChipCut`, the one test of that), else
          // Activity (a still-offline row is only a phone-side send). Sending or
          // discarding a row takes it out of both the number and the cut.
          const keys = rescuedByRepo.get(repoName) ?? [];
          const rn = keys.length;
          return (
            <button className="repo-group-stat bad rescued" title={rescuedChipTitle(rn, shown)}
              onClick={() => {
                const cut = queuedChipCut(keys, intents);
                const label = `the ${rn} rescued in ${shown}`;
                if (cut.kind === "backlog") {
                  track("action:repo.rescued.backlog");
                  openBacklogCut(cut.cwd, cut.ids, label);
                  return;
                }
                track("action:repo.rescued.open");
                openActivity({ keys, label });
              }}>
              <LifeBuoy size={12} />{rescuedChipText(rn)}
            </button>
          );
        })()}
        {(clocksPerRepo.get(repoName)?.ids.length ?? 0) > 0 && (() => {
          // **What fires on a clock in THIS repo.** Beside the
          // waiting chip because they are the same question split
          // by WHEN: that one is what is waiting for a turn, this
          // one is what is waiting for an instant. The header's
          // own schedules chip counts the whole desktop, so on a
          // launcher listing fifteen repos it could not answer
          // this without opening the sheet and reading the repo
          // name off every card.
          //
          // A COUNT ON A CONTROL IS A FILTER: the tap carries the
          // ids this number was made of into the sheet, which
          // says so and carries the way out. Same pool, same
          // predicate, same bucketing as the header chip
          // (`clocksByRepo` groups that cut, never re-cuts it).
          const rc = clocksPerRepo.get(repoName)!;
          const n = rc.ids.length;
          const words = horizonWords(rc.horizon);
          return (
            <button className="repo-group-stat"
              title={`${n} thing${n > 1 ? "s" : ""} on a clock in ${shown}${words ? ` — ${words}` : ""}. Tap to show only those.`}
              onClick={() => {
                track("action:repo.clocks.open");
                openScheduleCut(rc.ids, repoClocksLabel(shown, n), main?.worktreePath);
              }}>
              <CalendarClock size={12} />{n} scheduled
            </button>
          );
        })()}
        {main && repoOnly && repoChips().map((c) => (
          <ExtBoundary key={c.key} feature={c.feature} what={`its ${c.def.id} chip`}><ExtRepoChip def={c.def} repo={main} /></ExtBoundary>
        ))}
        {(starredByRepo.get(repoName) ?? 0) > 0 && (() => {
          // Last chip on the row, because it is the only one that
          // is not a state the rows are IN — it is the mark you
          // left on them.
          const st = starredByRepo.get(repoName) ?? 0;
          return (
            <button className={`repo-group-stat starred${statusFilterActive("starred", repoName) ? " on" : ""}`}
              title={`${st} starred session${st > 1 ? "s" : ""} in ${shown} — tap to show only those`}
              onClick={() => toggleStatusFilter("starred", repoName)}>
              <Star size={12} fill="currentColor" />{st} starred
            </button>
          );
        })()}
        {(() => {
          // Beside the star chip, for the reason the flag sits beside the
          // star: the other mark a row carries. The count IS the cut.
          const fl = flaggedByRepo.get(repoName);
          if (!fl) return null;
          return (
            <button className={`repo-group-stat fu-${fl.tone}${statusFilterActive("followup", repoName) ? " on" : ""}`}
              data-hint="session.followup" title={flaggedChipTitle(fl.n, shown)}
              onClick={() => toggleStatusFilter("followup", repoName)}>
              <Flag size={12} fill="currentColor" />{fl.n} flagged
            </button>
          );
        })()}
        </span>
      </span>
        {/* The plugins' picture tiles (the simulators) this repo switched on (features/plugins): a full-width strip under the chips — in the left column it pushed them down and cut its own refresh off — with a grip to shorten it (owner, 12-01). */}
        {main && <RepoTilesFrame worktreePath={main.worktreePath} />}
      </span>
      {repoMenu === repoName && main && (
        // Grouped by task (whole-app journey spec D6, §1): Work, Files, Git, Set up,
        // then what is about the repo's place on Home. Each line says its screen's title.
        <div className="row-more">
          <MenuGroup title="Work">
            <button className="more-act" onClick={() => { track("action:repo.backlog"); setRepoMenu(null); openBacklogFor(main); }}><ListTodo size={ICON} />Backlog</button>
            {repoOnly && <button className="more-act" onClick={() => { track("action:repo.assess"); setRepoMenu(null); openAssessFor(main); }}><ClipboardCheck size={ICON} />What is left</button>}
            {/* Work, not Git: a shell is a general tool in the repo's folder, not a git action. */}
            {canShell && <button className="more-act" title="a plain terminal on the desktop in this repo — no agent"
              onClick={() => { setRepoMenu(null); openShell(main); }}><Terminal size={ICON} />Open a shell here</button>}
            {extActions.work.map(extAct)}
            {repoOnly && <button className="more-act" onClick={() => { track("action:repo.build"); setRepoMenu(null); openBuildFor(main); }}><Hammer size={ICON} />Build</button>}
          </MenuGroup>
          <MenuGroup title="Files">
            {/* The repo TREE, the one entry point that does not need a
                live session: the toolbar's `browse` is derived from the
                ACTIVE SESSION's cwd, so a repo with nothing running could
                not reach its own files at all. */}
            <button className="more-act" onClick={() => { track("action:repo.browse"); setRepoMenu(null); openBrowseFor(main.id); }}><FolderTree size={ICON} />Browse files</button>
            <button className="more-act" onClick={() => { track("action:repo.gallery"); setRepoMenu(null); openGalleryFor(main.id); }}><Images size={ICON} />Images &amp; documents</button>
            {/* What this repo fetches to the phone on its own — the rules are
                PER REPO, so the repo row is where they belong. */}
            <button className="more-act" title="what this repo downloads to this device by itself"
              onClick={() => { track("action:repo.pullrules"); setRepoMenu(null); openPullRules(main.worktreePath); }}><Download size={ICON} />Downloads</button>
          </MenuGroup>
          {repoOnly && <MenuGroup title="Git">
            <button className="more-act" onClick={() => { track("action:repo.git"); setRepoMenu(null); openGitFor(main.id); }}><FileDiff size={ICON} />Changes</button>
            <button className="more-act" onClick={() => { track("action:repo.branch"); setRepoMenu(null); setBranchPick(main); setOverlay("branches"); }}><GitBranch size={ICON} />Branch</button>
          </MenuGroup>}
          {repoOnly && <MenuGroup title="Set up">
            {/* The page offered once over a first session; this line is where it stays. "this repo" keeps it
                apart from the group's own title right above it. */}
            <button className="more-act" title="everything the desktop can turn on in this repo, on one page"
              onClick={() => { track("action:repo.setuppage"); setRepoMenu(null); openRepoSetup(main.worktreePath); }}><SquareCheckBig size={ICON} />set up this repo</button>
            {/* The checklist's ALWAYS-ON door. The chip above is a FINDINGS
                badge and says nothing when there is nothing to say — so a clean
                repo, and one the host has not inspected yet, had no way into its
                own checklist from Home. The count rides on the line too. */}
            <button className="more-act" title={setupMenuTitle(main.setup)}
              onClick={() => { track("action:repo.setup"); setRepoMenu(null); openSetupCheck(main.id, setupMenuAim(main.setup)); }}><ListChecks size={ICON} />{setupLine(main.setup)}</button>
            <RepoHealthMenuItem repo={main} onOpen={() => { setRepoMenu(null); openRepoHealth(main); }} />
            <OptInMenuItem onOpen={() => { track("action:repo.optins"); setRepoMenu(null); openSetup(main.id, { region: "optins" }); }} />
            {extActions.setup.map(extAct)}
          </MenuGroup>}
          <MenuGroup title="On Home">
            {repoOnly && <RepoPin repoName={repoName} shown={m.repoGroupNames} shownOf={m.shownOf} onDone={() => setRepoMenu(null)} />}
            {!focusRepo && <button className="more-act" data-hint="repo.focus" onClick={() => { track("action:repo.focus"); setRepoMenu(null); openFocusWindow(repoName); }}><ExternalLink size={ICON} />{isNativeShell() ? "Focus this repo" : "Focus window"}</button>}
            {/* The name this repo wears on the phone (`RepoShownAs`): per repo, so it is HERE and not in Settings. */}
            <RepoShownAs repo={main} onSaved={() => { setRepoMenu(null); refreshRepos(); }} />
            <button className="more-act" data-hint="repo.hide" onClick={() => { track("action:repo.hide"); setRepoMenu(null); toggleHideRepo(main.id); }}><EyeOff size={ICON} />{ws ? "Hide this workspace" : "Hide this repo"}</button>
          </MenuGroup>
        </div>
      )}
    </div>
  );
  // An agent's worktree sits under the session that made it (`ownerSessionId`,
  // read off the CLI's own subagent records); the rest — and any whose owner is
  // not on screen — stay above the sessions as before.
  const shownIds = new Set(groupSessions.map((s) => s.id));
  const ownedBy = (id: string) => wts.filter((t) => t.ownerSessionId === id);
  const loose = wts.filter((t) => !t.ownerSessionId || !shownIds.has(t.ownerSessionId));
  const wtRow = (t: typeof wts[number]) => (
    <div key={t.id} className={`row-wrap repo-row row-wt${t.ownerSessionId && shownIds.has(t.ownerSessionId) ? " row-wt-owned" : ""}`} style={repoAccentStyle(repoName)}>
      <div className="row grow repo-main" role="button" tabIndex={0}
        onClick={() => openRepo(t)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openRepo(t); } }}>
        {/* The branch minus the CLI's `worktree-` prefix — the line below
            already says worktree — and that line names the REPO in its own
            hue: between two session cards a bare branch row read as a
            stranger, not as part of the group it sits in. */}
        {/* The KIND leads the title: a bare "(detached)" read as a broken
            session, and only the explainer further down said "worktree". */}
        <RowTitle><span className="wt-kind">Worktree</span>{" · "}<span className="wt-branch">{t.branch === "(detached)" ? "no branch" : t.branch.replace(/^worktree-/, "")}</span></RowTitle>
        <RowSub className="repo-sub">
          <span className="repo-branch wt-of"><GitBranch size={12} />a second checkout of <b>{shown}</b></span>
          {(() => {
            const o = openingCwds.get(t.worktreePath);
            return o ? (
              <button className="row-chip" title={`${openingTitle(o)} — open its screen`}
                onClick={(e) => { e.stopPropagation(); track("action:repo.pending.open"); enterOldestPending(t.worktreePath); }}>
                <Loader size={12} className="spin" />{openingText(o)}
              </button>
            ) : null;
          })()}
          {t.outboxCount > 0 && (
            <button className="row-chip" title={`${newFilesWords(t.outboxCount)} since last opened — open images & documents`}
              onClick={(e) => { e.stopPropagation(); track("action:repo.inbox"); openOutboxFor(t.id); }}><Images size={12} />{newFilesWords(t.outboxCount)}</button>
          )}
          {t.gitFailed && (
            <button className="row-chip bad" title={`the last ${t.gitFailed.verb} failed — open git to see why`}
              onClick={(e) => { e.stopPropagation(); track("action:repo.git"); openGitFor(t.id); }}><CircleAlert size={12} />{t.gitFailed.verb} failed</button>
          )}
          {gitPending(t) && (
            <button className="row-chip" title={gitTitle(t)}
              onClick={(e) => { e.stopPropagation(); track("action:repo.git"); openGitFor(t.id); }}>
              <FileDiff size={12} />{gitWords(t) || "Changes"}
            </button>
          )}
          {/* Same split as the repo-group chip above: `issues > 0` gates,
              `!ok` styles — `failing` is gone from the wire. */}
          {t.setup && t.setup.issues > 0 && (
            <button className={`row-chip ${!t.setup.ok ? "bad" : "warn"}`} title={setupTitle(t.setup)}
              onClick={(e) => { e.stopPropagation(); track("action:repo.setup"); openSetupCheck(t.id, { weight: "finding" }); }}><ListChecks size={12} />{t.setup.issues} to fix</button>
          )}
        </RowSub>
        {!t.ownerSessionId && <LeftoverLine r={leftovers.get(t.id)} />}
        {!t.ownerSessionId && orphans.length === 1 && <LeftoverHead wts={orphans} readings={leftovers} onChanged={leftoverChanged} inRow />}
      </div>
      <button className="row-act" title="send image to this worktree" onClick={() => pickImageFor(t.id)}><Camera size={ICON} /></button>
      {/* The same verb as the repo header's, and the same icon: this
          was the worktree's copy of *first prompt*, wearing the
          pad's NotebookPen. The pad keeps that icon to itself now. */}
      <button className="row-act" title="send words to a new session here — works offline"
        onClick={() => { track("action:repo.send"); enterLater(t.worktreePath); }}><SendHorizontal size={ICON} /></button>
      <button className={`row-act${repoMenu === t.id ? " on" : ""}`} aria-label="more actions" aria-expanded={repoMenu === t.id}
        title="more actions" onClick={() => { track("action:repo.more"); setRepoMenu((v) => (v === t.id ? null : t.id)); }}><MoreHorizontal size={ICON} /></button>
      {repoMenu === t.id && (
        <div className="row-more">
          {canShell && <button className="more-act" title="a plain terminal on the desktop in this worktree — no agent"
            onClick={() => { setRepoMenu(null); openShell(t); }}><Terminal size={ICON} />open a shell here</button>}
          <button className="more-act" onClick={() => { track("action:repo.build"); setRepoMenu(null); openBuildFor(t); }}><Hammer size={ICON} />build</button>
          {/* Same always-on door as the repo header's. */}
          <button className="more-act" title={setupMenuTitle(t.setup)}
            onClick={() => { track("action:repo.setup"); setRepoMenu(null); openSetupCheck(t.id, setupMenuAim(t.setup)); }}><ListChecks size={ICON} />{setupMenuLabel(t.setup)}</button>
          <button className="more-act" data-hint="repo.hide" onClick={() => { track("action:repo.hide"); setRepoMenu(null); toggleHideRepo(t.id); }}><EyeOff size={ICON} />hide</button>
          {!t.ownerSessionId && <LeftoverRemove t={t} r={leftovers.get(t.id)} onChanged={() => { setRepoMenu(null); leftoverChanged(); }} />}
        </div>
      )}
    </div>
  );
  // One block per repo, not a Fragment: a sticky header pins within its PARENT,
  // and flat in `.list` every header shared one parent, so they stacked at top 0
  // instead of the next one pushing the last out — a tall header peeked out
  // under a shorter one. The block makes each header leave with its own rows.
  return (
    <div className="repo-group-block" style={repoAccentStyle(repoName)}>
      <span ref={anchorRef} className="repo-group-anchor" aria-hidden />
      {groupHead}
      {idle && !collapsed && (
        <div className="repo-group-empty" style={repoAccentStyle(repoName)}>
          {main ? <>No active session — start one with <b>New session</b> under the name above.</>
            : "No active session."}
        </div>
      )}
      {!collapsed && orphans.length > 1 && <LeftoverHead wts={orphans} readings={leftovers} onChanged={leftoverChanged} style={repoAccentStyle(repoName)} />}
      {!collapsed && loose.map(wtRow)}
      {!collapsed && groupSessions.map((s) => (
        <Fragment key={s.id}>
          <SessionRow p={p} m={m} s={s} repoName={repoName} headRepoId={main?.id} />
          {ownedBy(s.id).map(wtRow)}
        </Fragment>
      ))}
      <span ref={endRef} className="repo-group-anchor" aria-hidden />
    </div>
  );
}

/** The header's hammer. While a build runs in this repo it spins, as the git
 *  button does for a push, so "nothing doing" is never read off a busy desktop.
 *  A failure is a red "failed" beside the hammer, no icon: the hammer already
 *  says "build", and the icon plus "build failed" (~176px of strip) no longer fit beside a
 *  7em name on a 390px phone, so the whole strip dropped to a line of its own. */
function BuildHeaderButton({ repo, repoName }: { repo: RepoTarget; repoName: string }) {
  const busy = useBuildBusy(repo);
  return (
    <button className="focus-btn" aria-label={`Build ${repoName}`}
      title={busy ? `build “${busy.name}” is running on the desktop — open build to follow it` : `build ${repoName} (run a build command, no tokens)`}
      onClick={() => { track("action:repo.build.header"); openBuildFor(repo); }}>
      {busy ? <Loader size={17} className="spin" /> : <Hammer size={17} />}
      {repo.buildFailed && <span className="git-ab failed" title={`build “${repo.buildFailed.name}” failed — open build to see why`}>failed</span>}
    </button>
  );
}
