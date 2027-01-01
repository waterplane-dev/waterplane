/**
 * The session screen's header and the status line under it: the title row, the
 * button row, the typing-room keeps, the burger's menu, and the meter/cost readout.
 *
 * The header is TWO rows and the break is STATED (`.hdr-row2`, `web-chrome`): the
 * name over its repo and model with bell, × and ☰ beside them, then one row of
 * equal buttons. The typing keeps stay DIRECT children of the header, because
 * `.screen.typing .topbar > *:not(.hdr-typing-keep)` hides a nested one with its group.
 */
import type { ReactNode } from "react";
import {
  BarChart3, Bot, Check, ChevronLeft, ChevronsDownUp, Gauge, Hourglass, List, Menu, Pencil, Plus,
  Sigma, SlidersHorizontal, SquareTerminal, Unplug, X,
} from "lucide-react";
import { fmtTok, repoBranchLabel, shownTitleOf, withShownName, trimDefaultBranch, usageChip, usageText } from "@waterplane/shared";
import type { BackendInfo, ClientMessage, PluginView, RepoTarget, SessionInfo } from "@waterplane/shared";
import type { ContributedEntry } from "../featureRun";
import type { HeaderCmd } from "../../headerCmds";
import type { Overlay } from "../../routing";
import type { OutboxEntry } from "../../outbox";
import { isLaterId } from "../queue/logic.ts";
import { agentTabLabel, backendMark, isShellBackend, sideChannelLine } from "../../backendCaps";
import { sessionSegs } from "./pairTabs";
import { askTabAttach } from "../../sessionTabs";
import { ContextSparkline, SpendSparkline } from "../../ContextGraph";
import { spendSparkGeom } from "../../contextPlot";
import { repoAccentStyle } from "../../format";
import { SessionUsage } from "../launcher/UsageChip";
import { contextPill, launchLabel } from "../../sessionFacts";
import { liveLaunch } from "../../liveLaunch";
import { showToast } from "../../toast";
import { track } from "../../usage";
import { pinnedToolbarItems } from "../../toolbar";
import type { Launch } from "../launch/useLaunch";
import { chromeNote } from "./chromeMode";
import { keepFocus } from "../compose/ComposeBar";
import { renameSession } from "./rename";
import { ctxTokOf, shellsInStrip } from "./statusFacts.ts";
import { menuItems, sessionViews } from "../extensionPoints";
import { CountedKeys } from "../launcher/LauncherItems";
import { unpinHeaderView, useHeaderViews } from "./headerViews";
import { budgetTag, contextTag, costTag, limitTag, liveAgentTag, shellsTag, statusTags, tallyTitle, turnTally } from "../sessions/tags";
import { BellButton } from "../../features/notifications";
import { FavFilesButton, FavFilesMenu, setFavMenu, useFavMenuOpen } from "../../features/images";
import { useUsageFace } from "../../features/tokens";
import { useLimitAuto } from "../../features/limits";
import { openContext } from "../../features/context";
import { openSessionBudget } from "../../features/sessionBudget";
import { openShellsFor } from "../../features/shells";
import { setToolbarOpen, useToolbarOpen, useUsedOrder } from "../../features/toolbarCfg";
import { HostNameTag } from "../../features/hosts";
import { SessionTileTab, tileMarks, tileRepoPath, useSessionTiles } from "../../features/plugins";
import { core } from "../../sdk";
import { PeerSessionFacts } from "../../features/peers";
import { ToolbarMenu, renderToolbarItem, type ToolbarCtx } from "./ToolbarMenu";
import type { SessionChrome } from "./useSessionChrome";
import type { Connection } from "../conn/useConnection";
import { ToldNotice } from "./ToldNotice";
import { AskRulesNotice } from "./AskRulesNotice";
import { useSpendWarn } from "../sessions/spendWarn";
import { Button } from "../../kit/Button";
import { RowSub } from "../../kit/Row";
import { ChromeFrame } from "./ChromeGrip";

const ICON = 16;
/**
 * The two miniatures on the status line, sized to sit in a line of text: one width, so the curves are
 * the same length and can be read against each other. 46, not the 54 they had: with state, number, spend
 * and the week beside them the line then fits a 390px phone whole. The spend curve's height is the shorter of the pair for the reason the launcher row
 * gives — the spend curve carries one reference line and no ticks, so it needs
 * less box than the sawtooth does.
 */
const SPARK_W = 46;
const SPEND_SPARK_H = 12;
/**
 * The pins drawn FIRST in the button row, before the name pencil: star,
 * follow-up flag and bookmark are marks ON this session, the same kind of thing
 * as its name — not verbs on its output like the rest of the pins. Still pins:
 * unpinned, they are in the menu only.
 */
const MARK_PINS: ReadonlySet<string> = new Set(["star", "followup", "bookmark"]);

export interface SessionHeaderProps {
  active: SessionInfo;
  /** Every session — for the [Claude | Shell] tabs' other half (`pairTabs`). */
  sessions: readonly SessionInfo[];
  pending: boolean;
  /** The queued create behind a pending screen (`q.pendingEntry`). */
  pendingEntry: OutboxEntry | null;
  status: Connection["status"];
  liveSend(frame: ClientMessage, done: string, blocked?: string): boolean;
  backends: BackendInfo[] | null;
  sessionCan: Launch["sessionCan"];
  sessionRepoName(s: SessionInfo): string;
  repoForCwd(cwd: string): RepoTarget | null;
  setActiveId(id: string | null): void;
  setOverlay(o: Overlay): void;
  removeQueued(ackId: string): boolean;
  closeSession(s: SessionInfo): void;
  chrome: SessionChrome;
  /** The chips this backend can take (`splitHeaderCmds`'s `shown`), and the whole list for the manage chip. */
  hdrShown: readonly HeaderCmd[];
  headerCmds: readonly HeaderCmd[];
  runHeaderCmd(c: HeaderCmd): void;
  toolbar: ToolbarCtx;
  /** The READER is on screen: its own strip then says what runs in the background. */
  readerShown: boolean;
}

export function SessionHeader(p: SessionHeaderProps): ReactNode {
  const {
    active, sessions, pending, pendingEntry, liveSend, backends, sessionCan, sessionRepoName, repoForCwd,
    setActiveId, setOverlay, removeQueued, closeSession, chrome, hdrShown, headerCmds, runHeaderCmd,
    toolbar, readerShown,
  } = p;
  const { chromeHidden, typingMode, typingPeeking, setTypingPeek, setFullScreen } = chrome;
  // The toolbar IS the burger's menu (see the header), and it is shut by
  // default at every width. Persisted (features/toolbarCfg), and
  // `closeToolbarMenu` writes the same key — a choice tapped here is the same
  // fact as a choice tapped on the burger.
  const toolbarOpen = useToolbarOpen();
  const favOpen = useFavMenuOpen();
  const favRepoId = pending ? null : repoForCwd(active.cwd)?.id ?? null;
  // Most-used-first toolbar order (cfg.sort === "used"). SNAPSHOTTED, not live
  // (`useUsedOrderSnapshot`, App's): re-ranking on every tap would move buttons
  // out from under the finger.
  const usedOrder = useUsedOrder();
  const face = useUsageFace();
  const spendWarnOf = useSpendWarn();
  // Global auto-continue-on-usage-limit switch (features/limits).
  const limitAuto = useLimitAuto();
  const ctxTok = sessionCan(active, "contextMeter") ? ctxTokOf(active) : null;
  // Does the context readout below print the free share in WORDS ("168k ctx · 72%
  // free")? Then the percentage pill beside it is the same number a second time,
  // and only the readout is drawn.
  const ctxInWords = sessionCan(active, "contextSeries") && sessionCan(active, "contextMeter") && active.contextLeft != null;
  // The pill's warm colours, carried by the readout's own "% free" so a window
  // running low still reads as low once the pill is gone. Null when the
  // session is not running, exactly as the pill was absent then.
  const ctxWarm = contextPill(active)?.cls ?? null;
  // The name leads and where it runs is the line under it; with no name yet the repo and branch lead.
  const where = shownTitleOf(repoForCwd(active.cwd), trimDefaultBranch(active.title) || active.title);
  const foreign = backendMark(backends, active.backend);
  const pins = pinnedToolbarItems(toolbar.toolbarCfg).filter((t) => t.id !== "outline");
  const pin = (t: (typeof pins)[number]) => <span key={t.id} className="hdr-pin">{renderToolbarItem(toolbar, t, true)}</span>;

  return (
    <ChromeFrame off={chromeHidden || toolbarOpen || typingPeeking} hidden={chromeHidden}>
      {/* `sess-top` on top of `topbar`: the launcher wears the same class and its
          brand is a 32 px logo that must stay beside the menu, while THIS one is
          a title that takes the row. One extra token rather than a second
          header component, because everything else about the two is the same
          bar. */}
      <header className={`topbar sess-top${pending ? " pending" : ""}`} style={repoAccentStyle(sessionRepoName(active))}>
        <button className="back" aria-label="Home" onClick={() => setActiveId(null)}><ChevronLeft size={24} aria-hidden="true" /></button>
        {/* Two lines: the session's name, IN FULL (the tab strip has ~85 px for it and clips), and under it
            the repo, branch, model, effort and mode. A name somebody typed and one the desktop wrote are
            the same field (`record.ts` `renameTab`), so neither wears a "machine wrote this" mark. */}
        <div className="brand">
          <span className="brand-name">{active.tabTitle || where}</span>
          <span className="brand-where">
            {active.tabTitle ? <RowSub>{where}{" · "}</RowSub> : null}
            <RowSub className={foreign ? "row-foreign" : undefined}>{/* Broken between its parts, never inside a model's id. */}
              {launchLabel(liveLaunch(active), foreign, backends).split(" · ").map((part, i) => <span key={i}>{i > 0 && " · "}<span className="brand-part">{part}</span></span>)}</RowSub>
            <HostNameTag />
          </span>
          <ToldNotice key={active.id} active={active} backends={backends} /><AskRulesNotice key={`ar:${active.id}`} active={active} backends={backends} />
        </div>
        {/* ── The controls, beside the title ─────────────────────────────────
            One flex child, so the row breaks around the group and never inside it. They share the title's
            two lines instead of costing the button row its width. The typing-room buttons stay DIRECT
            children of the header below, deliberately: `.screen.typing .topbar > *:not(.hdr-typing-keep)`
            is what hides the rest, and a keep nested in here would be hidden with its group.

            A pending screen (no session yet) has the × alone: the rest waits on Home, one tap back. */}
        <div className="hdr-ctl">
        {/* A ☰ line with something this session waits on (the vault's asks it made), lifted
            beside the bell while counted — the launcher's key, cut to this session. A pinned
            line already shows its own badge below. */}
        {!pending && <CountedKeys items={menuItems(active).filter((e) => !(toolbar.toolbarCfg.pinned ?? []).includes(e.key))} size={ICON} where="session.key." />}
        {!pending && <BellButton size={ICON} />}
        {/* Nothing to close on the host yet: what exists is the queued create,
            so the destructive verb here drops THAT — and the prompts written
            behind it are surfaced as failed rows rather than silently binned
            (`removeQueued`). */}
        {pending ? (
          <Button variant="danger" title={isLaterId(active.id) ? "close — nothing was sent; a draft stays here for next time"
            : `drop this open — the prompts written for it stay in the Backlog`}
            onClick={() => { const id = pendingEntry?.ackId; if (id) { if (removeQueued(id)) { setActiveId(null); showToast("open dropped"); } } else setActiveId(null); }}>
            <X size={ICON} />
          </Button>
        ) : (
        <Button variant="danger" title={active.running ? "close session — reopen under “Recently closed”" : "remove session"} onClick={() => { closeSession(active); setActiveId(null); }}>
          <X size={ICON} />
        </Button>
        )}
        {/* The menu's own switch. It sits HERE, in the header, and not in the
            menu it opens, which would be a button you can only reach when you
            no longer need it. */}
        {!pending && <Button className={`burger-btn${toolbarOpen ? " active" : ""}`}
          title={toolbarOpen ? "close the menu" : "menu — slash commands, files, and the rest"}
          aria-label="toolbar" aria-expanded={toolbarOpen}
          onClick={() => { if (!toolbarOpen) setFavMenu(false); setToolbarOpen(!toolbarOpen); }}>
          <Menu size={ICON} />
        </Button>}
        </div>
        {/* ── The button row ─────────────────────────────────────────────────
            Its left end stands still: which view this is ([Claude | Shell | Desktop | a simulator]) and the
            favourite files. The rest is one strip of equal buttons that scrolls beside it, so a third
            or fourth view costs the strip room and never the header a row.

            A pending screen draws none of it: each acts on a live session, and the owner's 11-18 screenshot
            showed Images & documents and Run /usage over a session that did not exist. */}
        {!pending && <div className="hdr-row2">
        <div className="hdr-view">
          <PairTabsSeg active={active} sessions={sessions} backends={backends} repoForCwd={repoForCwd} />
          {/* Present only while this repo has one (`features/images/FavFiles.tsx`). */}
          <FavFilesButton repoId={favRepoId} size={ICON} onOpen={() => setToolbarOpen(false)} />
        </div>
        <div className="hdr-cmds">
          {pins.filter((t) => MARK_PINS.has(t.id)).map(pin)}
          {/* The name: type one, or have the desktop write one (`rename.ts`) — one button, both answers in its ask. */}
          <Button className="hdr-name-btn" title="name this session — type a name, or have one written" aria-label="rename this session"
            onClick={() => { void renameSession(active, liveSend, { write: true }); }}>
            <Pencil size={ICON} />
          </Button>
          {/* The reader's own (find, refresh) are pins like any other, and read as the READER's
              verbs while it is up — see `runToolbar`. The outline is in the corner group. */}
          {pins.filter((t) => !MARK_PINS.has(t.id)).map(pin)}
          {/* User-configured one-tap commands: a command you fire every few minutes should not cost a sheet
              or the keyboard. `shown`, not the whole list: a chip whose text starts with `/` is
              Claude's vocabulary, and against a backend that takes no slash
              commands it does not fail — it lands as an ordinary PROMPT asking
              the binary in English to compact itself. It is withheld, not
              deleted (these are synced user data, and the manage sheet still
              edits every one of them) and not dimmed (`Unavailable.tsx`): what
              is missing is counted in the strip below the toolbar instead. */}
          {hdrShown.map((c) => (
            <Button key={c.id} className="hdr-cmd" title={c.text} onClick={() => runHeaderCmd(c)}>{c.title}</Button>
          ))}
          <Button className="hdr-cmd hdr-cmd-manage" title="header commands — one-tap chips you configure"
            onClick={() => { track("action:hdrcmd.manage"); setOverlay("hdrcmd"); }}>
            {headerCmds.length ? <SlidersHorizontal size={ICON} /> : <><Plus size={12} /> command</>}
          </Button>
        </div>
        </div>}
        {/* The two controls typing mode keeps (see `typingMode`). They are their
            own buttons rather than pinned toolbar actions, because a pin can be
            unpinned and these are the only things on screen above the box while
            the keyboard is up. `keepFocus` is not optional on either: without it
            the pointerdown blurs the box, typing mode ends, and the button is
            gone before its own click can land.

            The outline does ONLY the outline — it deliberately does not end
            typing mode. It used to clear `composeFocused` on the way, which
            brought the whole chrome back with it: a button that says outline and
            un-hides the header is doing the other button's job. */}
        {chromeHidden && chromeNote(chrome, chrome.chromeIn) && (
          <span className="hdr-typing-keep hdr-typing-note" role="status">{chromeNote(chrome, chrome.chromeIn)}</span>
        )}
        {chromeHidden && !pending && !(toolbar.toolbarCfg.pinned ?? []).includes("outline") && (
          <Button className="hdr-typing-keep hdr-typing-outline" onPointerDown={keepFocus}
            title={`outline — where you are in this session${tallyTitle(turnTally(active))}`}
            onClick={() => toolbar.runToolbar("outline")}>
            <List size={ICON} />{turnTally(active) == null ? null : <> {turnTally(active)}</>}
          </Button>
        )}
        {/* …and the way to everything typing room hid, without giving up the
            caret or the keyboard. */}
        {chromeHidden && (
          <Button className="hdr-typing-keep hdr-typing-menu" onPointerDown={keepFocus}
            title={typingMode
              ? "show the header, status and keys again — the keyboard stays up"
              : "leave full screen — the header, status and toolbar come back"}
            aria-label="show hidden controls" aria-expanded={false}
            onClick={() => {
              // Two modes, two ways back, one button: the peek SUSPENDS typing
              // room without giving up the caret, and full screen simply ends.
              // The alternative was a second identical-looking button in the
              // same corner doing a different thing, which is the confusion the
              // reader's outline pair already cost once.
              if (typingMode) { track("action:typing.peek"); setTypingPeek(true); }
              else { track("action:fullscreen.off"); setFullScreen(false); }
            }}>
            <Menu size={ICON} />
          </Button>
        )}
        {/* Back to typing room. Only reachable from the peek, and it is on the
            header because in the peek the header is what is covering the
            output. */}
        {typingPeeking && (
          <Button className="hdr-typing-hide" onPointerDown={keepFocus}
            title="hide these again and give the rows back to the output"
            aria-label="hide controls" aria-expanded={true}
            onClick={() => { track("action:typing.hide"); setTypingPeek(false); }}>
            <ChevronsDownUp size={ICON} />
          </Button>
        )}
        {/* ── The toolbar, as the burger's MENU ──────────────────────────────
            It used to be a horizontal scroll strip of its own row below the
            status line. Two things were wrong with that on a phone: it cost a
            permanent row of the screen you are reading, and it scrolled
            SIDEWAYS — so the actions past the fourth chip existed only if you
            knew to swipe a strip that gives no sign it continues. A vertical
            list names every action on one axis you already scroll.

            It hangs off the burger and lives INSIDE the header, as a full-width
            flex child (`flex: 0 0 100%`) rather than an absolutely-positioned
            popover — the same markup argument `.nav-more` makes for the
            launcher's menu: this header WRAPS, so a row is the one layout that
            cannot end up off-screen. Being a child of the header also means
            typing room hides it for free (`.screen.typing .topbar > *`),.

            A tap is a menu CHOICE, so it closes the menu (`closeToolbarMenu`) —
            all but the few that mutate in place and are meant to be repeated,
            see `MENU_KEEP_OPEN`. */}
        {favOpen && !toolbarOpen && !pending && <FavFilesMenu repoId={favRepoId} size={ICON} />}
        {toolbarOpen && !pending && (
          <ToolbarMenu c={toolbar} usedOrder={usedOrder} />
        )}
      </header>
      {/* A queued open has NO status line: where it is is said once, on the line at the top of the
          session area (`PendingCard.tsx` `.term-pending`), and the repo is the title above. Two more
          rows of chrome cost the line its room with the keyboard up (owner's 11-18 screenshot).
          `+ later` has no such line, so it keeps this one. */}
      {pending && isLaterId(active.id) && (
      <div className="sess-status">
        <RowSub>{repoForCwd(active.cwd) ? repoBranchLabel(withShownName(repoForCwd(active.cwd)!)) : active.cwd}</RowSub>
        <RowSub><Hourglass size={11} /> starts when its backlog item runs</RowSub>
      </div>
      )}
      {!pending && (
      <div className="sess-status">
        {statusTags(active, undefined, undefined, backends)}
        {/* The way OUT of "asked you" when the answer did not happen here.
            The badge is recomputed from the CLI's own tail, so it retires on a
            turn starting or a keystroke — both of which mean the question was
            answered in this session. Answer it anywhere else (commit the thing
            yourself, decide it is moot) and there is nothing to type that would
            clear it: the badge, the waiting count and the push keep standing
            over a decision already made. This types NOTHING; it names the
            question it is acknowledging, so a tap on a badge read a minute ago
            cannot silence a different one that replaced it. Absent for the
            other two shapes of waiting — a parsed box and an unparsable dialog
            are both still on screen, and dismissing the WORD would not unblock
            the CLI.

            It sits RIGHT after the status pill it clears, and wears a raised,
            bordered button face with a verb on it: placed after the usage
            windows in the same flat `row-sub` text it read as one more status
            fact ("✓ handled" — as if it already was), a strip away from the
            red badge it acts on. */}
        {active.asking && !active.prompt && !active.awaitingInput && (
          // raw: a <button> that is itself the part (RowTitle/RowSub are span/div)
          <button className="row-sub ack-asking"
            title={`mark “${active.asking.text}” as handled — clears the “asked you” badge and the waiting count here. Nothing is typed into the session, and the next turn's question raises it again.`}
            onClick={() => {
              track("action:session.ackAsking");
              liveSend({ t: "session.ackAsking", id: active.id, text: active.asking!.text },
                "marked as handled — nothing was typed into the session");
            }}>
            <Check size={12} /> mark handled
          </button>
        )}
        {/* The backend's own channel, only when it is DOWN: said in words
            (never a dimmed control). Up and absent draw nothing. */}
        {sideChannelLine(active.sideChannel) && (
          <RowSub className="act-cant"><Unplug size={11} /> {sideChannelLine(active.sideChannel)}</RowSub>
        )}
        {limitTag(active, limitAuto)}
        {/* Not while the reader's own strip names them one line below (`shellsInStrip`): said once. */}
        {!shellsInStrip(active, readerShown) && shellsTag(active, () => openShellsFor(active))}
        {/* The percentage pill, only where the readout below does not print
            the same figure. Beside "168k ctx · 72% free" it said one number twice,
            so there the readout keeps the fact and the pill's warm colours (`ctxWarm`). */}
        {!ctxInWords && contextTag(active)}
        {/* The readout is the way in to the graph. A tap is the only way to get
            at the shape, and a badge that opens something has to look like it
            does — hence the same `usage-inline` treatment the usage chip uses,
            and a title that says what a tap does. `sess-status` is a plain div,
            so this can be a real button without nesting one.

            TWO gates, and they are not the same question.

            **Whether the chip exists at all** is `contextSeries`: is there a
            history behind this that the graph could draw. Absent — not 0%, not
            an empty graph — when there is not, with the sentence saying so in
            the strip below the toolbar.

            **Whether it may print NUMBERS** is `contextMeter`: a backend can have a readable record and no
            gauge, and then the chip is BARE, the icon and the word, a door to the graph and no figure.
            The number is the gauge's own, else the newest reading of the curve beside it (`ctxTokOf`):
            a claude screen that prints no total used to leave the word "context" standing alone.
            Raw: a <button> that is itself the part (RowSub is a span). */}
        {sessionCan(active, "contextSeries") && <button className="row-sub usage-inline" data-hint="session.context"
          title={`${ctxTok != null
            ? `context window: ${fmtTok(ctxTok)}${active.contextTotalTok != null ? ` of ${fmtTok(active.contextTotalTok)}` : ""} tokens`
            : "context window"}${usageChip(active.contextSpark?.usageTok)
              ? `\n${usageText(active.contextSpark!.usageTok!, active.contextSpark!.agentTok ?? null)}`
              : ""}\ntap for the graph: how it filled, where it compacted, what it cost`}
          onClick={() => { track("overlay:context"); openContext(); }}>
          {sessionCan(active, "contextMeter") && active.contextSpark
            ? <ContextSparkline spark={active.contextSpark} width={SPARK_W} height={14} />
            : <BarChart3 size={11} />}
          {ctxTok != null ? <> <b>{fmtTok(ctxTok)}</b> ctx</> : <> context</>}
          {ctxInWords && <> · <CtxFree pct={active.contextLeft!} warm={ctxWarm} /></>}
          {/* What the whole session has SPENT, beside what its next turn
              re-reads — the same pair the launcher row shows, and now the same
              pair of CURVES. `Σ used 25M` said the figure and nothing about the
              shape behind it: one fan-out turn and a two-day crawl print the
              same total, which is the whole reason the second miniature exists
              on the row. The component is `SpendSparkline`'s, unchanged — it
              carries the `Σ` chip itself, so the words are what it REPLACES
              rather than something drawn beside it. Said twice, one number
              would read as two readings.

              Its axis is this session's own, stated in its title, exactly as
              on the row: the curve here is narrower (`SPARK_W`, the context
              miniature's two elements left) and nothing else differs.

              Gated on `contextSeries` with the rest of the button and NOT on
              `contextMeter`: this one is read off the conversation LOG (the
              turns' own usage blocks plus the subagent logs), never off the
              TUI gauge, so a backend with a readable record and no on-screen
              meter can still say what it spent. A host that sends no `usedPts`
              draws no curve, and this line keeps the words it has always had. */}
          {(() => {
            const sp = active.contextSpark;
            if (sp && spendSparkGeom(sp, SPARK_W, SPEND_SPARK_H)) {
              // Past the person's orange/red mark: the triangle replaces the Σ. The total's share
              // of the week is on the sheet this opens.
              return <SpendSparkline spark={sp} width={SPARK_W} height={SPEND_SPARK_H} warn={spendWarnOf(active)} />;
            }
            return usageChip(sp?.usageTok)
              ? <span><Sigma size={11} /> used {usageChip(sp?.usageTok)}</span>
              : null;
          })()}
        </button>}
        {/* The multiple, AFTER the readout it is derived from and in the same
            order the launcher row groups them — curve, reading, total, then
            the one figure that is a judgement. It was two badges to the left of
            here, on the far side of the context percentage, which is a
            different question wearing similar units. */}
        {costTag(active)}
        {liveAgentTag(active)}
        {/* The session's own cap — a door to its sheet, text not colour. */}
        {budgetTag(active, () => openSessionBudget(null))}
        {/* The account's own windows, last: they are the account's, and everything before them is this
            session's. Absent for a backend that runs against no such account at all — two percentages
            that belong to a different binary's quota are a wrong number, not a spare one. The same
            reading is under Settings, where it is account-wide and says so. */}
        {sessionCan(active, "usageLimits") && face.kind === "windows" && <SessionUsage backend={active.backend} />}
        {/* No windows on this account: the dollar period, or nothing (never `?`). */}
        {sessionCan(active, "usageLimits") && face.kind === "usd" && <RowSub
          className={`usage-inline${face.chip.hot ? " danger" : ""}`}
          title={`${face.chip.title}\ntap for the token history`}
          onClick={() => { track("overlay:tokens"); setOverlay("tokens"); }}
        >
          <Gauge size={11} /> {face.chip.text}
        </RowSub>}
        {/* Peer jobs: the cost split by desktop and one line per job it sent (or, on the peer, why it exists). */}
        <PeerSessionFacts s={active} />
      </div>
      )}
    </ChromeFrame>
  );
}

/** "72% free", in the context pill's colour when the window runs low. */
function CtxFree({ pct, warm }: { pct: number; warm: string | null }): ReactNode {
  return <span className={warm ? `ctx-free ${warm}` : "ctx-free"}>{pct}% free</span>;
}

/**
 * `[Claude | Shell]`: the CLI ↔ companion-shell pair as two tabs on the title
 * row, the one on screen lit. It used to be one orange button in the
 * terminal's corner group that named only where a tap would GO; two tabs say
 * where you are as well, and sit with the title they switch. The decision is
 * `sessionSegs` (pure, tested — `pairTabs` plus the views); a tap is
 * `askTabAttach` — the session strip's own verb — so neither half is a new path.
 * With no companion yet there are no tabs: the burger's "companion shell" makes
 * one. The lit tab is a label, not a button: tapping where you already are has
 * nothing to do.
 *
 * Extensions add VIEWS after the pair (`SessionViewDef`, the live desktop), and
 * a session with a view but no companion gets its own tab lit before them
 * (`[Claude | Desktop]`, `[Shell | Desktop]`). A view gets its tab only once
 * it was opened from the ☰ menu, and its × takes the tab down again
 * (`headerViews.ts`) — like the Shell tab, never a standing offer. With no view
 * contributed (or none opened) this draws exactly what it always did. An unavailable view is drawn like the
 * others and its tap SAYS why — never a greyed segment.
 *
 * Kept in a collapsed header — it is the switch between the two screens, not
 * context — and hidden with the rest of the chrome in typing room and full
 * screen.
 */
/** One contributed segment beside the session's own tabs: a ☰-opened view, or a plugin tile (a simulator). */
type HeaderSeg = { type: "view"; e: ContributedEntry } | { type: "tile"; p: PluginView; mark: string };

function PairTabsSeg({ active, sessions, backends, repoForCwd }: {
  active: SessionInfo;
  sessions: readonly SessionInfo[];
  backends: BackendInfo[] | null;
  repoForCwd(cwd: string): RepoTarget | null;
}): ReactNode {
  // Only the views opened from the ☰ menu have a tab (`headerViews.ts`); the × takes one down.
  const pinned = useHeaderViews();
  // The simulators on for this session's repo and open on this phone's repo card (features/plugins
  // `SessionTileTabs`): a tab each, the tap opens the same enlarged view as the picture on Home.
  const tileAt = tileRepoPath(core().world.repos, repoForCwd(active.cwd));
  const tileList = useSessionTiles(tileAt);
  const marks = tileMarks(tileList.map((p) => p.tile?.title ?? p.manifest.name));
  const views: HeaderSeg[] = [
    ...sessionViews(active.id).filter((v) => pinned.includes(v.key)).map((e) => ({ type: "view" as const, e })),
    ...tileList.map((p, i) => ({ type: "tile" as const, p, mark: marks[i] ?? "" })),
  ];
  const segs = sessionSegs(active, sessions, { pending: false, shell: isShellBackend(backends, active.backend) }, views);
  if (!segs) return null;
  // Past two tabs the words go (the owner's ask, 2026-12-05), and with any view beside the session, whose name
  // ("Remote desktop") would take half the row: each tab is its icon, and the full name moves to
  // its label and title. The icons tell the tabs apart: Bot, terminal, monitor, and a simulator's own picture.
  const compact = segs.length > 2 || views.length > 0;
  let agent = active;
  for (const g of segs) if (g.kind === "cli" && !g.on) agent = g.target;
  const agentName = agentTabLabel(backends, agent.backend);
  const cliTab = <><Bot size={14} aria-hidden="true" />{compact ? null : <> {agentName}</>}</>;
  const shellTab = <><SquareTerminal size={14} aria-hidden="true" />{compact ? null : " Shell"}</>;
  return (
    <div className={`pair-tabs${compact ? " compact" : ""}`} role="tablist" aria-label={views.length ? "session, its shell or a view of it" : "session or its shell"} data-hint="hdr.pair">
      {segs.map((g) => {
        if (g.kind === "view") {
          const hv = g.view;
          if (hv.type === "tile") return <SessionTileTab key={`tile:${hv.p.manifest.id}`} p={hv.p} mark={hv.mark} onPointerDown={keepFocus} />;
          const v = hv.e;
          const Icon = v.icon;
          return (
            <span key={v.key} className="pair-view">
              <button className="pair-tab" role="tab" aria-selected="false" onPointerDown={keepFocus}
                title={v.unavailable ?? `open ${v.label}`} aria-label={compact ? `open ${v.label}` : undefined}
                onClick={() => {
                  track(`action:view.${v.key}`);
                  // Unavailable is a SENTENCE on the tap, never a grey segment (CLAUDE.md).
                  if (v.unavailable) showToast(v.unavailable);
                  else v.open();
                }}>
                <Icon size={14} aria-hidden="true" />{compact ? null : <> {v.label}</>}
              </button>
              {/* Takes the tab down; the ☰ menu's line brings it back. */}
              <button className="pair-tab pair-view-x" onPointerDown={keepFocus}
                aria-label={`close the ${v.label} tab`} title={`close the ${v.label} tab — ☰ menu opens it again`}
                onClick={() => { track(`action:view.${v.key}.unpin`); unpinHeaderView(v.key); }}>
                <X size={14} aria-hidden="true" />
              </button>
            </span>
          );
        }
        const tab = g.kind === "cli" ? cliTab : shellTab;
        // Icon-only: the word is still the tab's name, for a screen reader and a long press.
        const named = compact ? (g.kind === "cli" ? agentName : "Shell") : undefined;
        if (g.on) return <span key={g.kind} className="pair-tab on" role="tab" aria-selected="true" aria-label={named} title={named}>{tab}</span>;
        const target = g.target;
        return g.kind === "cli"
          ? (
            <button key="cli" className="pair-tab" role="tab" aria-selected="false" onPointerDown={keepFocus} aria-label={named}
              title="back to the CLI session this shell belongs to"
              onClick={() => { track("action:companion.to.cli"); askTabAttach(target.id); }}>
              {tab}
            </button>
          )
          : (
            <button key="shell" className="pair-tab" role="tab" aria-selected="false" onPointerDown={keepFocus} aria-label={named}
              title="switch to this session's companion shell"
              onClick={() => { track("action:companion.to.shell"); askTabAttach(target.id); }}>
              {tab}
            </button>
          );
      })}
    </div>
  );
}
