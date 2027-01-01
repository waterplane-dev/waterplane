/**
 * The terminal toolbar's items and the burger's MENU they make up.
 *
 * Lifted out of App's session screen unchanged. What a tap on a generic item
 * DOES is still App's (`runToolbar`, the command switch, handed in): it reads
 * the reader, the search sheet and the socket, and a feature's own command
 * falls through it to `runFeatureCommand`. What is here is how an item is
 * DRAWN — the stateful ones (changes, star), a feature's own
 * (`featureToolbarItem` — `plugins` is one), and the generic labelled button.
 */
import { Fragment, type ReactNode } from "react";
import { FileDiff, HelpCircle, PanelRight, Settings, Smartphone, Star } from "lucide-react";
import type { RepoTarget, SessionInfo } from "@waterplane/shared";
import type { Overlay } from "../../routing";
import type { PendingStars } from "../../localState";
import { FOLLOWUP_CLEAR, FOLLOWUP_SET, FlagIcon, followUpButtonTitle, followUpClass } from "../sessions/followUp";
import { SessionBookmark } from "../sessions/bookmark";
import { HINTS, setExplainMode } from "../../hints";
import { isShellBackend, shellBackend, type BackendList } from "../../backendCaps";
import { toolbarItemFitsTarget } from "./toolbarFit";
import { inMenu, orderedToolbarItems, toolbarGroup, TOOLBAR_GROUPS, type ToolbarCfg, type ToolbarItem } from "../../toolbar";
import { Unavailable } from "../../Unavailable";
import { featureToolbarItem } from "../toolbarItems";
import { menuItems, sessionViews } from "../extensionPoints";
import { countedN, type ContributedEntry } from "../featureRun";
import { ExtBoundary } from "../ExtBoundary";
import { badgeText } from "../../features/notifications";
import { pinHeaderView } from "./headerViews";
import { tallyTitle, turnTally } from "../sessions/tags";
import { closeToolbarMenu, setToolbarOpen } from "../../features/toolbarCfg";
import { showToast } from "../../toast";
import { openExternal } from "../../openExternal";
import { track } from "../../usage";
import type { Connection } from "../conn/useConnection";
import { gitPending, gitSyncText, gitTitle } from "../../gitCounts";
import { Button } from "../../kit/Button";
import { setPref, usePref } from "../prefs";
import { useWide } from "../layout/layout.ts";
import { sideColumnFlip, sideColumnLine } from "../layout/sideColumn.ts";
import { useSideColumnShown } from "../layout/useSideColumn.ts";

const ICON = 16;

/** What drawing one item needs from the screen around it. */
export interface ToolbarCtx {
  active: SessionInfo;
  pending: boolean;
  status: Connection["status"];
  activeRepo: RepoTarget | null;
  toolbarCfg: ToolbarCfg;
  pendingStars: PendingStars;
  toggleStar(id: string, starred: boolean): void;
  pendingFollowUps: PendingStars;
  toggleFollowUp(id: string, on: boolean): void;
  setOverlay(o: Overlay): void;
  /** App's command switch (`runToolbar`). */
  runToolbar(id: string): void;
  /** The host's backends: a shell is a backend of kind `shell`, whatever its id. */
  backends: BackendList;
}

/**
 * Render one terminal-toolbar item, honoring hide + icons-only config. The
 * leading dynamic chips (inbox/plugins) render conditionally
 * with their own click behavior; everything else is a generic runToolbar button.
 * Returns null when the item is hidden or not applicable right now.
 */
export function renderToolbarItem(c: ToolbarCtx, t: ToolbarItem, compact = false): ReactNode {
  const { active, pending, status, activeRepo, toolbarCfg, pendingStars, toggleStar, pendingFollowUps, toggleFollowUp, runToolbar, backends } = c;
  // `compact` = rendered in the session header as a PIN: always icon-only (the
  // row shares one line with the title), and NOT subject to `hidden` — hiding
  // an action from the menu is a normal thing to do once it is pinned above.
  // Otherwise this is a line of the burger's menu (never one already pinned: `inMenu`), where the label is not
  // optional: a vertical list of bare glyphs is a column of riddles, and the
  // label is the entire reason a menu beats the strip this replaced.
  if (!compact && !inMenu(toolbarCfg, t.id)) return null;
  const label = !compact;
  // A tap on a menu line is a choice, so it shuts the menu behind it — the
  // same thing the launcher's `.nav-more` does. `compact` pins are not in a
  // menu and close nothing.
  const dismiss = () => { if (!compact) closeToolbarMenu(t.id); };
  // The logins sheet is for a shell and nothing else.
  // `isShellBackend` reads the host's `kind` and falls back to the id, so a
  // shell outliving a `backends` frame is still one.
  const isShell = isShellBackend(backends, active?.backend);
  if (t.id === "logins" && !isShell) return null;
  // A workspace has no project to diff and no build commands (R-workspaces-002).
  if (!toolbarItemFitsTarget(t.id, activeRepo)) return null;
  // A companion shell belongs to a session that is not itself a shell, and
  // needs a host that can open one at all.
  if (t.id === "companion" && (isShell || pending || !shellBackend(backends))) return null;
  switch (t.id) {
    case "diff": {
      const n = activeRepo && gitPending(activeRepo) ? activeRepo : null;
      return (
        <Button key="diff" className={n ? "count" : undefined} data-hint="toolbar:diff" aria-label={compact ? t.name : undefined}
          title={n ? gitTitle(n) : t.name} onClick={() => { dismiss(); runToolbar("diff"); }}>
          <FileDiff size={ICON} />{label && <> {t.name}</>}{n && n.changedCount > 0 && <> {n.changedCount}</>}{n && gitSyncText(n) && <span className="git-ab"> {gitSyncText(n)}</span>}
        </Button>
      );
    }
    // The star is stateful, so it is not the generic button: it says whether
    // this session IS starred (filled) and whether the desktop has agreed yet
    // (`star-pending`'s dotted underline). Absent on a queued open — there is
    // no session on the desktop to mark.
    case "star": {
      if (!active || pending) return null;
      const waiting = active.id in pendingStars;
      return (
        <Button key="star" className={`star-btn${active.starred ? " starred" : ""}${waiting ? " star-pending" : ""}`}
          data-hint="session.star" aria-label={compact ? (active.starred ? "Unstar" : "Star") : undefined}
          title={waiting
            ? (status === "open" ? "starred here — the desktop has not confirmed it yet" : "starred here — offline, so it is only on this device until the link is back")
            : active.starred ? "unstar (prima interest)" : "star — mark as prima interest to come back to"}
          onClick={() => { dismiss(); toggleStar(active.id, !active.starred); }}>
          <Star size={ICON} fill={active.starred ? "currentColor" : "none"} />{label && <> {active.starred ? "Starred" : "Star"}</>}
        </Button>
      );
    }
    // The follow-up flag, the star's twin: its state drawn (filled, in the
    // colour of who set it) and its press held offline the star's way.
    case "followup": {
      if (!active || pending) return null;
      const on = !!active.followUp;
      return (
        <Button key="followup" className={`fu-btn${followUpClass(active.followUp)}${active.id in pendingFollowUps ? " star-pending" : ""}`}
          data-hint="session.followup" aria-pressed={on} aria-label={compact ? "Flag for follow up" : undefined}
          title={followUpButtonTitle(active, active.id in pendingFollowUps, status === "open")}
          onClick={() => { dismiss(); toggleFollowUp(active.id, !on); }}>
          <FlagIcon on={on} size={ICON} />{label && <> {on ? FOLLOWUP_CLEAR : FOLLOWUP_SET}</>}
        </Button>
      );
    }
    // The conversation's bookmark (R-conversations-007): its own state, and in
    // the menu its note under it. Absent on a queued open — no conversation.
    case "bookmark": {
      if (!active || pending) return null;
      return <SessionBookmark key="bookmark" active={active} repo={activeRepo} online={status === "open"} compact={compact} dismiss={dismiss} />;
    }
    // Header beside the terminal: its state drawn, wide layout only (a phone
    // never gets the column, so the line would be a switch that does nothing).
    case "sidecol":
      return <SideColumnLine key="sidecol" compact={compact} dismiss={dismiss} />;
    default: {
      // An extension's own line (`MenuItemDef`): its words and its open, under the catalog's
      // order/hide/pin like any other. Unavailable is the sentence on the tap, never a grey line.
      const ext = menuItems(active).find((e) => e.key === t.id);
      if (ext) return ext.useCount
        ? <ExtBoundary key={t.id} feature={ext.feature} what={`its ${ext.label} menu line`}><CountedMenuLine ext={ext} label={label} dismiss={dismiss} /></ExtBoundary>
        : (
        <Button key={t.id} title={ext.unavailable ?? ext.label}
          onClick={() => {
            dismiss();
            track(`toolbar:${t.id}`);
            if (ext.unavailable) { showToast(ext.unavailable); return; }
            ext.open();
          }}>
          <ext.icon size={ICON} />{label && <> {ext.label}</>}
        </Button>
      );
      const own = featureToolbarItem(t.id, { label, dismiss, openMenu: () => setToolbarOpen(true), active });
      if (own !== undefined) return <Fragment key={t.id}>{own}</Fragment>;
      // The toolbar is the worst offender the hints exist for: icons-only by
      // default, and a `title` of "scrollback" / "select" explains
      // nothing even where a tooltip WOULD render. One lookup here covers
      // every generic item — long-press (or explain mode) gets the real
      // sentence from `HINTS`, and the tooltip gets it too on a desktop.
      const hint = HINTS[`toolbar:${t.id}`];
      // The outline is the one generic item that carries a NUMBER: how many
      // turns it is about to list. Same reader as the launcher row's outline
      // button, so the two can never say different things about one session.
      const tally = t.id === "outline" ? turnTally(active) : null;
      return (
        <Button key={t.id} data-hint={`toolbar:${t.id}`} aria-label={compact ? t.name : undefined}
          title={`${hint ? `${hint.title} — ${hint.what}` : t.name}${tallyTitle(tally)}`}
          onClick={() => { dismiss(); runToolbar(t.id); }}>
          <t.Icon size={ICON} />{label && <> {t.name}</>}{tally == null ? null : <> {tally}</>}
        </Button>
      );
    }
  }
}

/**
 * The side column's line (`core/layout/sideColumn.ts`): drawn only once the
 * experiment is opted into in Settings; says what is on screen and flips it,
 * storing `on` or `stacked` (never `off`, which would take this line away) —
 * `auto` is chosen back in Settings, and the line says when the screen is
 * following it. Its own component because the state is three hooks.
 */
function SideColumnLine({ compact, dismiss }: { compact: boolean; dismiss(): void }) {
  const wide = useWide();
  const shown = useSideColumnShown();
  const mode = usePref("sideColumn");
  if (!sideColumnLine(mode, wide)) return null;
  const next = sideColumnFlip(shown);
  return (
    <Button className={shown ? "active" : undefined} aria-pressed={shown} data-hint="toolbar:sidecol"
      aria-label={compact ? "Header beside terminal" : undefined}
      title={shown ? "put the header back above the terminal and the compose box under it" : "move the header and compose box into a column beside the terminal"}
      onClick={() => {
        dismiss();
        track(`action:sidecolumn.menu.${next}`);
        setPref("sideColumn", next);
        showToast(next === "on"
          ? "header beside the terminal — Settings › Look and feel sets when it shows"
          : "header above the terminal for now — this line brings the column back");
      }}>
      <PanelRight size={ICON} />{!compact && <> Header beside terminal: {shown ? "on" : "off"}{mode === "auto" ? " (auto)" : ""}</>}
    </Button>
  );
}

/**
 * A contributed line with a count (`MenuItemDef.useCount`, cut to this session): the bell's badge on it,
 * and while counted the tap lands on exactly what it counts (`openCount`). Its own component because
 * the count is a hook.
 */
function CountedMenuLine({ ext, label, dismiss }: { ext: ContributedEntry; label: boolean; dismiss(): void }) {
  const c = ext.useCount!();
  const n = countedN(c);
  return (
    <Button className={n ? "notif-btn" : undefined} title={ext.unavailable ?? (n ? c!.title : ext.label)}
      onClick={() => {
        dismiss();
        track(`toolbar:${ext.key}`);
        if (ext.unavailable) { showToast(ext.unavailable); return; }
        if (n > 0 && ext.openCount) ext.openCount(); else ext.open();
      }}>
      <ext.icon size={ICON} />{label && <> {ext.label}</>}
      {n > 0 && <span className="notif-badge">{badgeText(n)}</span>}
    </Button>
  );
}

/**
 * The burger's menu, drawn inside the header (the header gates it on the
 * burger being open and the header not collapsed).
 *
 * A queued open has no CLI to type into, so its menu is the sentence saying
 * which verbs wait for the session rather than a column of buttons that could
 * only answer with a toast.
 */
export function ToolbarMenu({ c, usedOrder }: {
  c: ToolbarCtx;
  usedOrder: string[];
}): ReactNode {
  const { active, pending, toolbarCfg, setOverlay } = c;
  if (pending) return (
    <Unavailable className="toolbar-cants toolbar-cants-menu" cants={[
      { label: "terminal keys", reason: "there is no CLI to type into until the session opens" },
      { label: "slash commands", reason: "there is no CLI to type into until the session opens" },
      { label: "reader, context, /usage", reason: "the conversation starts when the session does" },
    ]} />
  );
  return (
    <div className="toolbar" role="menu" aria-label="toolbar">
      {active.remoteUrl && <Button onClick={() => { closeToolbarMenu(); if (!openExternal(active.remoteUrl!)) showToast("Could not open the app link - the browser blocked it or it is not an http(s) address."); }} title="open in app"><Smartphone size={ICON} /> Open in app</Button>}
      {TOOLBAR_GROUPS.map((g) => {
        const rows = orderedToolbarItems(toolbarCfg, usedOrder).filter((t) => toolbarGroup(t.id) === g).map((t) => renderToolbarItem(c, t)).filter((n) => n != null && n !== false);
        return rows.length ? <div key={g} className="toolbar-group" role="group" aria-label={g}><div className="toolbar-group-head">{g}</div>{rows}</div> : null;
      })}
      {/* Contributed session views (the live desktop): opening one here is what
          gives it a tab in the header (`headerViews.ts`); the tab's × takes it
          down. Unavailable is the sentence on the tap, never a grey line. */}
      {sessionViews(active.id).map((v) => (
        <Button key={v.key} title={v.unavailable ?? `open ${v.label} — adds its tab to the header`}
          onClick={() => {
            closeToolbarMenu();
            track(`action:view.${v.key}.menu`);
            if (v.unavailable) { showToast(v.unavailable); return; }
            pinHeaderView(v.key);
            v.open();
          }}>
          <v.icon size={ICON} /> {v.label}
        </Button>
      ))}
      <Button title="customize toolbar" onClick={() => { closeToolbarMenu(); setOverlay("toolbar"); }}><Settings size={ICON} /> Customize toolbar</Button>
      {/* Explain mode, as on the start page's ☰: the header carries no `?`. `data-nohint`, or the mode it
          turns on would explain this line instead of leaving. */}
      <Button data-nohint title="help — tap any button to read what it does, nothing runs until you are done"
        onClick={() => { track("action:hints.explain"); closeToolbarMenu(); setExplainMode(true); }}><HelpCircle size={ICON} /> Help</Button>
    </div>
  );
}
