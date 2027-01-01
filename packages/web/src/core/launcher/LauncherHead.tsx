/**
 * What the start page's two views have in common above their lists: the ☰ and its menu, the usage key, the armed
 * no-approvals mark, the offline card and the standing rows. One copy each, so Sessions and Cockpit never drift.
 */
import { Activity, Archive, CircleDot, CloudOff, Cpu, Download, FolderPlus, Gauge, Hand, HelpCircle, Images, ListTodo, Menu, MessageSquare, OctagonPause, Plus, RotateCw, ScrollText, Search, Smartphone, Settings, ShieldAlert, Split, Terminal as TerminalIcon } from "lucide-react";
import { BRAND, repoShown, type LaunchOpts, type RepoTarget } from "@waterplane/shared";
import { isNativeShell } from "../../hostUrl";
import { setExplainMode } from "../../hints";
import { showToast } from "../../toast";
import { track } from "../../usage";
import { enterDemo, isDemo } from "../../demo/mode";
import { openWaiting } from "../../waitingWork";
import { GROUP_NAME } from "../../waiting";
import { TITLE } from "../../sheetNames";
import { ProposalsStrip } from "../../features/backlog";
import { HostMenuItem } from "../../features/hosts";
import { FirstRunCard, useFirstRunWhich } from "../../features/onboard";
import { openDecisions } from "../../features/plugins";
import { openSearch } from "../../features/search";
import { openSentLog } from "../../features/sentLog";
import { StarAskRow } from "../../features/starAsk";
import { useUsageFace } from "../../features/tokens";
import { openLocalRt, openNetHealth } from "../../features/tools";
import { WhatsNewLauncherRow, useAnnounced } from "../../features/whatsnew";
import { openNewWorkspace } from "../../features/workspaces";
import { TabsMenuItem } from "../../SessionTabsBar";
import { useHasKeyboard } from "../../ShortcutCard";
import { detectMac } from "../../shortcuts";
import { Button } from "../../kit/Button";
import { RISKY_PERM_MODES } from "../settings/permModes";
import { findReposWords } from "./homeWords";
import { LauncherItems, LauncherMenuBadge, MenuGroup } from "./LauncherItems";
import { navMenuKeyLabel } from "./navMenuKey";
import { PadMovedRow } from "./PadMovedRow";
import { scanPlainFolders } from "./PlainFolders";
import type { LauncherProps } from "./types";
import { UsageChip } from "./UsageChip";
import type { LauncherModel } from "./useLauncherModel";

const ICON = 16;
type SetOverlay = LauncherProps["route"]["setOverlay"];

/** Standing reminder: the launch default is armed to skip every approval, and it persists across reloads. It should
 *  not be discoverable only by reopening the settings sheet. */
export function NoApprovals({ mode, setOverlay }: { mode: LaunchOpts["permissionMode"]; setOverlay: SetOverlay }) {
  if (!mode || !RISKY_PERM_MODES.has(mode)) return null;
  return (
    <Button
      variant="danger"
      title={`New sessions launch with --permission-mode ${mode}: every tool call runs without asking. Tap to change it.`}
      onClick={() => setOverlay("settings")}
    >
      <ShieldAlert size={ICON} /> no approvals
    </Button>
  );
}

/**
 * The ☰ and, when open, its menu on a line of its own. `sessionsUp`: the Sessions view is on screen. A line that names
 * the repo list goes to Cockpit first (`showList`), where that list is; the open-tabs line is left out, since the page
 * itself is that list.
 */
export function NavMenu({ m, sessionsUp, help = false, showList, setOverlay, refreshRepos }: {
  m: LauncherModel; sessionsUp: boolean; /** No `?` on the bar: Help is a line here. */ help?: boolean; showList: () => void; setOverlay: SetOverlay;
  refreshRepos: LauncherProps["launchCore"]["refreshRepos"];
}) {
  const { tab, setTab, navMenu, setNavMenu, dl, workTotals, visibleSessions, visibleExternal, waitingTotal, blockedTotal } = m;
  const menuKeyHint = useHasKeyboard() ? ` (${navMenuKeyLabel(detectMac(navigator as never))})` : "";
  return (
    <>
      {/* Nine navigation chips wrapped onto three rows above the first
          repo. They are one tap into a sheet and nothing more, so they go
          behind one button; what STAYS on the bar is every reading that has
          to be seen without being looked for (usage, CLI health, the
          no-approvals warning, notifications) plus settings.

          `data-nohint` for the same reason the `?` chip carries it: in
          explain mode every button is intercepted, and a container control
          that explained itself instead of opening would put the explain
          toggle it holds out of reach. The items inside stay explainable. */}
      <Button className={`nav-key${navMenu ? " on" : ""}`} data-nohint
        aria-label="menu" aria-expanded={navMenu}
        title={`menu${menuKeyHint} — new, backlog, search, files, downloads, archive, logs, local/external${!sessionsUp && tab === "external" ? "\nshowing: external processes" : ""}`}
        onClick={() => { track("action:nav.menu"); setNavMenu((v) => !v); }}>
        {/* Icon only. The topbar is brand + menu + usage + health + bell +
            settings, and two spelled-out labels ("menu", "settings") were
            what pushed it onto a second row on a phone — the one row where
            every readout is supposed to be seen without being looked for.
            A hamburger and a cog are the two glyphs that need no word; the
            title and aria-label still carry it for a screen reader and a
            long-press. */}
        <Menu size={ICON} />
        {/* Which VIEW you are in has to stay on screen now that the segmented
            bar is gone: the external list is the one state where the launcher
            shows none of your repos, and "everything vanished" must not be
            the only clue. The tab lives behind the button, so the button says
            when it is not the default. */}
        {!sessionsUp && tab === "external" && <span className="nav-tab"><TerminalIcon size={12} /> external</span>}
        {/* Downloads are the one thing in this app that runs with nothing
            open — no session, no sheet, often no screen on. Every other
            readout of them appears only while a transfer is in flight (the
            strip) or while you are already in the sheet, so the count went
            on the one control that is on screen on every launcher. Bytes,
            not files, and it disappears entirely when nothing is moving. */}
        {dl.active > 0 && (
          <span className={`nav-dl${dl.stuck ? " warn" : ""}`}>
            <Download size={11} /> {dl.pct}%
          </span>
        )}
        {/* The counts follow their buttons in: a badge that only exists
            while the menu is open is a badge nobody sees. Summed over every
            line inside that waits for the person (their tap, not sent yet, extension items); the
            inventories (local/external, files on the phone) are not news. */}
        <LauncherMenuBadge base={workTotals.tap + workTotals.unsent} />
      </Button>
      {navMenu && (
        <div className="row-more nav-more">
          {/* Grouped by task (whole-app journey spec D6, §1): Start, Find, Waiting,
              Sessions, This desktop. Every line says its screen's title. */}
          <MenuGroup title="Start">
            <button className="more-act" title="pick a repo and open a new session in it"
              onClick={() => { setNavMenu(false); setOverlay("new"); }}><Plus size={ICON} />New project…</button>
            <button className="more-act" title="new workspace — a folder for questions, research and documents; no code project needed"
              onClick={() => { setNavMenu(false); openNewWorkspace(); }}><FolderPlus size={ICON} />New workspace…</button>
            <button className="more-act" title="fan out — run one prompt in several repos at once (a fresh session each)"
              onClick={() => { track("overlay:fanout"); setNavMenu(false); setOverlay("fanout"); }}><Split size={ICON} />Fan out</button>
          </MenuGroup>
          <MenuGroup title="Find">
            <button className="more-act" title="search words across all sessions"
              onClick={() => { setNavMenu(false); openSearch(null); }}><Search size={ICON} />Search</button>
            <button className="more-act" title="find repos — look again for repos and branch copies under the code folder"
              onClick={() => { setNavMenu(false); showList(); void Promise.all([scanPlainFolders(), refreshRepos()]).then(([n, listed]) => showToast(findReposWords(n, listed))); }}><RotateCw size={ICON} />Find repos</button>
            <button className="more-act" onClick={() => { setNavMenu(false); setOverlay("gallery"); }}><Images size={ICON} />Images &amp; documents</button>
            {/* The route to the downloads when nothing is downloading: the
                PullBar strip is drawn only while a transfer is ACTIVE. The 2px
                rule along the bottom edge is the progress, costing no height. */}
            <button className={`more-act${dl.active > 0 ? " has-bar" : ""}`}
              title={dl.active > 0
                ? `downloads — ${dl.active} in flight, ${dl.pct}% of the bytes here${dl.stuck ? " (something is stopped)" : ""}`
                : "downloads — files fetched to this device, and what each repo fetches on its own"}
              onClick={() => { track("overlay:pull"); setNavMenu(false); setOverlay("pull"); }}>
              <Download size={ICON} />Downloads
              {dl.active > 0 ? ` · ${dl.active} downloading, ${dl.pct}%` : dl.onPhone > 0 ? ` · ${dl.onPhone} on this phone` : ""}
              {dl.active > 0 && <span className={`more-dl-bar${dl.stuck ? " warn" : ""}`} style={{ width: `${dl.pct}%` }} />}
            </button>
            {/* The route back to a session closed long enough ago that it has
                rolled off "Recently closed". */}
            <button className="more-act" title="archive — every conversation this repo ever had, resumable"
              onClick={() => { track("overlay:archive"); setNavMenu(false); setOverlay("archive"); }}>
              <Archive size={ICON} />Archive
            </button>
          </MenuGroup>
          <MenuGroup title="Waiting">
            {/* The whole list, always drawn: "what happened to the thing I sent an hour ago" is asked when nothing
                waits. Under it, each only while there are some, the two parts that wait for the person. */}
            <button className="more-act" data-hint="activity.open" title="backlog — every piece of work that waits, runs or ran, in every repo"
              onClick={() => { setNavMenu(false); openWaiting(); }}>
              <ListTodo size={ICON} />{TITLE.waiting}{workTotals.open > 0 ? ` · ${workTotals.open} open` : ""}
            </button>
            {workTotals.tap > 0 && (
              <button className="more-act" title="what nothing starts but you" onClick={() => { setNavMenu(false); openWaiting({ group: "tap" }); }}>
                <Hand size={ICON} />{GROUP_NAME.tap}<span className="mic-badge">{workTotals.tap}</span>
              </button>
            )}
            {workTotals.unsent > 0 && (
              <button className="more-act" title="what is still on this phone" onClick={() => { setNavMenu(false); openWaiting({ group: "unsent" }); }}>
                <Smartphone size={ICON} />Not sent yet<span className="mic-badge">{workTotals.unsent}</span>
              </button>
            )}
            <button className="more-act" title="questions — sessions waiting for your answer"
              onClick={() => { track("overlay:questions"); setNavMenu(false); setOverlay("questions"); }}>
              <CircleDot size={ICON} />Questions{waitingTotal > 0 && <span className="mic-badge">{waitingTotal}</span>}
            </button>
            <button className="more-act" title="blocked — sessions stopped by a limit, a spend wall, the network or a sign-in"
              onClick={() => { track("overlay:limits"); setNavMenu(false); setOverlay("limits"); }}>
              <OctagonPause size={ICON} />Blocked{blockedTotal > 0 && <span className="mic-badge">{blockedTotal}</span>}
            </button>
          </MenuGroup>
          <MenuGroup title="Sessions">
            {/* The local/external switch: a view selector, so it lives with the
                other views; which view you are IN stays said by the list's own
                head and by the marker on the menu button. */}
            <button className={`more-act${!sessionsUp && tab === "home" ? " on" : ""}`} title="sessions this app started"
              onClick={() => { setNavMenu(false); showList(); setTab("home"); }}>
              <ListTodo size={ICON} />On this desktop{visibleSessions.length ? ` · ${visibleSessions.length}` : ""}
            </button>
            {/* The list the top line's tabs button opens — reachable with that line off. */}
            {!sessionsUp && <TabsMenuItem size={ICON} onOpen={() => setNavMenu(false)} />}
            <button className={`more-act${!sessionsUp && tab === "external" ? " on" : ""}`} title="`claude` processes started in a terminal by hand — resumable from here"
              onClick={() => { setNavMenu(false); showList(); setTab("external"); }}>
              <TerminalIcon size={ICON} />External{visibleExternal.length ? ` · ${visibleExternal.length}` : ""}
            </button>
            <button className="more-act" title="sent commands — everything this app typed into a session, including what it decided by itself"
              onClick={() => { track("overlay:sentlog"); setNavMenu(false); openSentLog(null); }}>
              <MessageSquare size={ICON} />Sent commands
            </button>
            <button className="more-act"
              title="decision log — usage-limit auto-continues and what plugins suggested or answered"
              onClick={() => { setNavMenu(false); openDecisions(null); }}>
              <ScrollText size={ICON} />Decision log
            </button>
          </MenuGroup>
          <MenuGroup title="This desktop">
            {isNativeShell() && <HostMenuItem size={ICON} onOpen={() => setNavMenu(false)} />}
            {/* The two screens the lines at the top open, reachable with those lines switched off. */}
            <button className="more-act" title="connection — the link to this desktop: ping history, speed test, the route"
              onClick={() => { setNavMenu(false); openNetHealth(undefined); }}><Activity size={ICON} />Connection</button>
            <button className="more-act" title="this desktop — CPU, memory, GPU, disk, agents and any local model"
              onClick={() => { setNavMenu(false); openLocalRt(undefined); }}><Cpu size={ICON} />This desktop</button>
            {/* What extensions put on the home menu (Setup & health, Desktop, Links, Vault, Halt). */}
            <LauncherItems size={ICON} onOpen={() => setNavMenu(false)} />
          </MenuGroup>
          {/* A key that is on the bar is not repeated here. */}
          {help && (
            <MenuGroup title="This app">
              {sessionsUp && <button className="more-act" title="settings — notifications, launch defaults, plugins, tools"
                onClick={() => { setNavMenu(false); setOverlay("settings"); }}><Settings size={ICON} />Settings</button>}
              <button className="more-act" data-nohint title="help — tap any button to read what it does, nothing runs until you are done"
                onClick={() => { track("action:hints.explain"); setNavMenu(false); setExplainMode(true); }}><HelpCircle size={ICON} />Help</button>
            </MenuGroup>
          )}
        </div>
      )}
    </>
  );
}

/** Subscription windows, dollars on an API or cloud account, or a bare door. `week`: the week's share alone, the
 *  5-hour window beside it only once it is nearly spent. */
export function UsageKey({ sessions, setOverlay, week = false }: { sessions: LauncherProps["sessions"]; setOverlay: SetOverlay; week?: boolean }) {
  const face = useUsageFace();
  if (face.kind === "windows") return <UsageChip sessions={sessions} week={week} />;
  /* An account with no 5-hour or weekly window: dollars for its period, or the gauge alone
     (a door into Token usage) when none is measured — never a `?`. */
  return (
    <Button
      className={`usage-key ${face.kind === "usd" && face.chip.hot ? "danger" : ""}`}
      aria-label={face.kind === "usd" ? face.chip.text : "Token usage"}
      title={`${face.kind === "usd" ? face.chip.title : "Spend on this desktop"}\ntap for the token history`}
      onClick={() => { track("overlay:tokens"); setOverlay("tokens"); }}
    >
      <Gauge size={ICON} />
      {face.kind === "usd" && <span className={face.chip.hot ? "usage-hot" : ""}>{face.chip.text}</span>}
    </Button>
  );
}

/** First-ever offline start: no localStorage snapshot to seed from and no socket, so every list below renders nothing
 *  and the page is a blank screen that looks broken. Say what happened instead. Gated on `connVisible` so a normal cold
 *  start, which is offline for the first few hundred ms, never flashes this. */
export function OfflineCard({ p }: { p: LauncherProps }) {
  const { tailscaleIp } = p.conn.info;
  if (p.sessions.length || p.recent.length || p.repos.length || p.conn.status === "open" || !p.conn.connVisible) return null;
  return (
    <>
      <div className="offline-card">
        <div className="offline-card-head"><CloudOff size={18} /> Can’t reach the desktop, and nothing is kept on this device yet</div>
        <div className="offline-card-body">
          This page fills in when the connection is back: sessions, repos and recent
          conversations all come from the desktop.
        </div>
        <ul className="offline-card-hints">
          <li>Is Tailscale connected on this device?</li>
          <li>Is the desktop awake, with {BRAND.name} running?</li>
          {tailscaleIp && <li>Last known address: <span className="mono">{tailscaleIp}</span></li>}
        </ul>
      </div>
      {/* Skeleton rows: shape of what will be here, so the wait reads as
          "loading", not "empty". Inert — nothing to tap yet. */}
      {[0, 1, 2].map((i) => (
        <div key={i} className="row-wrap skel-row" aria-hidden="true">
          <span className="skel-bar skel-title" />
          <span className="skel-bar skel-sub" />
        </div>
      ))}
    </>
  );
}

/** What stands on the start page until it is answered, on both views: a repo's proposed work, this version's news, the
 *  retired pad's notes, the first-run ways in, and one ask. `box`: the prompt box is right below. */
export function StandingRows({ repos, box = false, part }: { repos: RepoTarget[]; box?: boolean; part?: "lead" | "rest" }) {
  const firstRunShown = useFirstRunWhich(isDemo()).which !== "none";
  const whatsNewShown = useAnnounced().rel !== null;
  // Sessions draws the box between the two parts: only the first-run card stands above it. Cockpit draws both.
  const lead = part !== "rest", rest = part !== "lead";
  return (
    <>
      {/* Work a repo's script proposed, until each is fired, scheduled or deleted — first, in its own hue (features/backlog). */}
      {rest && <ProposalsStrip repoName={(dir) => {
        const r = repos.find((x) => x.worktreePath === dir);
        return r ? repoShown(r) : dir.split("/").filter(Boolean).pop() || dir;
      }} />}
      {/* Once per desktop version: what this release brought, and the way to each (features/whatsnew). */}
      {rest && <WhatsNewLauncherRow />}
      {rest && <PadMovedRow />}
      {/* A host that has never opened a session: three ways in (features/onboard). */}
      {lead && <FirstRunCard repos={repos.length} demo={isDemo()} onDemo={() => enterDemo("first-look")} box={box} />}
      {/* Once, after a week of real use, and never beside another one-time card (features/starAsk). */}
      {rest && <StarAskRow busy={whatsNewShown || firstRunShown} />}
    </>
  );
}
