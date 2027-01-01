/** The surface's own corner group on the session screen (zoom, full screen, model wheel); lifted out of TermArea unchanged. */
import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ALargeSmall, BookOpen, GripVertical, List, Maximize2, Minimize2, Rabbit, Radar, Sparkles, Terminal as TerminalIcon } from "lucide-react";
import type { BackendInfo, SessionInfo } from "@waterplane/shared";
import { backendInfo, isShellBackend } from "../../backendCaps";
import { showToast } from "../../toast";
import { ModelWheel } from "./ModelWheel";
import { ZoomPop } from "./ZoomPop";
import { StowCorner } from "../../Stowable";
import { ModeGlyph } from "./ModeSection";
import { badgeMode, modeTitle, ultraState } from "./modePick";
import { tallyTitle, turnTally } from "../sessions/tags";
import { nextReaderZoom, nextTermZoom } from "../../uiScale";
import { track } from "../../usage";
import type { Connection } from "../conn/useConnection";
import type { QueueApi } from "../queue/useQueue";
import type { Launch } from "../launch/useLaunch";
import { keepFocus } from "../compose/ComposeBar";
import { useHasKeyboard } from "../../ShortcutCard";
import { detectMac } from "../../shortcuts";
import { fullScreenKeyLabel } from "./fullScreenKey";
import { applyReaderZoom, applyTermZoom, usePref } from "../prefs";
import type { SessionChrome } from "./useSessionChrome";
import { useCornerDrag } from "./useCornerDrag";
import { Button } from "../../kit/Button";
const ICON = 16;

/**
 * The surface's own controls, drawn ON it in the top-right corner as one
 * joined row: outline, view switch, model wheel, text size, full screen. The
 * terminal and the reader both get them. At home over the reader it sits in
 * the reader's own first strip (`laneFor`), so it covers no text; dragged to
 * within a finger of home it snaps back there (`cornerPlace.ts`).
 *
 * It was a toolbar item first, and that was wrong twice over. The toolbar is
 * collapsed behind a burger by default on a phone, so the control for "I
 * cannot see enough" lived inside a closed menu; and it is a row you scroll
 * sideways, so using it meant losing sight of the thing being resized —
 * which is the only feedback this setting has.
 *
 * FLOATING, never in the flex column, for the connection banner's reason: a
 * strip in flow takes height off the terminal, a terminal that changes height
 * refits, and a refit SIGWINCHes the PTY, which the claude TUI answers by
 * clearing and repainting the whole screen. A control whose job is to resize
 * the grid must not resize it by existing.
 *
 * It is a SIBLING of `.term-canvas`, not a child, so a tap here is not also
 * the canvas's "let me type here" tap in CLI mode.
 *
 * ONE button for the text size ("Aa"), and smaller/bigger behind it
 * (`ZoomPop.tsx`): the pair was the width of two buttons for something set
 * once in a while. NO SIZE IN PX on it: over live output the number the text
 * got smaller TO is nothing to act on. It is on the Appearance row, where a
 * setting is being read rather than used.
 */
export function ScreenCorner({ zoom: zoomOn, covered, active, pending, readerShown, readMode, setView, sessionCan, chrome, wheel, openOutline }: {
  zoom?: boolean;
  /** The storm is over the whole terminal box: a group that lives in it is not drawn. */
  covered: boolean;
  openOutline?: () => void;
  active: SessionInfo;
  pending: boolean;
  readerShown: boolean;
  readMode: boolean;
  setView(read: boolean): void;
  sessionCan: Launch["sessionCan"];
  chrome: SessionChrome;
  /** What the model wheel needs to land a pick. */
  wheel: Pick<Launch, "relaunch"> & Pick<QueueApi, "submitInput"> & Pick<Connection, "liveAsk">
    & { backends: BackendInfo[] | null };
}): ReactNode {
  const [wheelOpen, setWheelOpen] = useState(false);
  const corner = useCornerDrag(covered, (wasReset) => showToast(wasReset
    ? "buttons back in the corner"
    : "drag the grip to move these buttons; double-tap it to put them back"));
  const wheelBtn = useRef<HTMLButtonElement>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const zoomBtn = useRef<HTMLButtonElement>(null);
  const { chromeHidden: shut, toggleFullScreen } = chrome;
  const keyHint = useHasKeyboard() ? ` (${fullScreenKeyLabel(detectMac(navigator as never))})` : "";
  const txtScale = usePref("txtScale");
  const tZoom = usePref("tZoom");
  const rZoom = usePref("rZoom");
  // `zoom: false` is the blank terminal — a session that has not started, or
  // one with nothing cached. There is no grid to make bigger, but the two
  // controls that decide WHICH view you are in still have to be reachable, or
  // a phone that opens an offline session with no bytes on disk has no way to
  // the transcript it does have.
  const withZoom = zoomOn !== false;
  // Which document the zoom is about is WHICH ONE IS ON SCREEN. The reader
  // and the terminal keep separate values (`uiScale.ts`): one is a grid whose
  // size the host is told about, the other a page that reflows, and wanting
  // the CLI dense while the conversation stays comfortable is not a
  // contradiction. Same two buttons either way, because the question a person
  // is asking — "more of this on screen" — is the same one.
  const zoom = readerShown ? rZoom : tZoom;
  const nextZoom = readerShown ? nextReaderZoom : nextTermZoom;
  const apply = readerShown ? applyReaderZoom : applyTermZoom;
  const what = readerShown ? "reader" : "console";
  const smaller = nextZoom(zoom, -1, txtScale);
  const bigger = nextZoom(zoom, 1, txtScale);
  const wider = readerShown ? "" : ", i.e. more columns and rows for the CLI to draw in";
  const narrower = readerShown ? "" : ", i.e. fewer columns and rows";
  // Drawn on `.screen`, so it can be dragged off the terminal (`useCornerDrag.ts`);
  // the anchor left here is where it lives until it is.
  return (<>
    <i ref={corner.anchor} className="term-zoom-anchor" aria-hidden />
    {corner.host && createPortal(<div ref={corner.ref} className="term-zoom" data-fold={corner.folded ? "" : undefined} data-hint="term.zoom" style={corner.style}>
      {/* The grip, FIRST so it sits at the far end from the fixed full-screen
          button: drag it to move the whole group off a line it is hiding,
          double-tap to put it back (`useCornerDrag`). No `active` highlight
          once moved: the owner asked for it not to stay blue after a drag —
          the group's new place already says it was moved. */}
      <Button className="term-zoom-grip" data-hint="term.grip"
        aria-label="move these buttons"
        title="drag to move these buttons; double-tap to put them back"
        {...corner.handle}>
        <GripVertical size={ICON} />
      </Button>
      {/* Every folded strip comes back from here (`Stowable.tsx`): present only
          while something is folded, and next to the grip — at the far end
          from the fixed full-screen button, so its arrival moves nothing the
          finger already knows. */}
      <StowCorner iconSize={ICON} />
      {/* The outline, when pinned, LEFT of the view switch — the owner's
          place for it. It was on the status line beside context for a build
          (0679e450): a number there read as one more fact in a row of facts,
          not as a door, and it sat away from the reader it opens. The count
          rides on the button; the pin still decides whether it is shown. */}
      {!pending && openOutline && (
        <Button className="term-zoom-outline" data-hint="toolbar:outline"
          onPointerDown={keepFocus}
          aria-label="outline"
          title={`outline — where you are in this session${tallyTitle(turnTally(active))}`}
          onClick={openOutline}>
          <List size={ICON} />{turnTally(active) == null ? null : <span className="term-zoom-count">{turnTally(active)}</span>}
        </Button>
      )}
      {/* The CLI ↔ companion-shell toggle USED TO BE HERE (orange, first in
          the group). It is the header's [Claude | Shell] tabs now
          (`SessionHeader` `PairTabsSeg`), the owner's ask: two tabs by the
          title that say which half is on screen, not one button naming only
          where a tap goes. */}
      {/* The view switch, moved off the header: full screen hides that row,
          so the one control that swaps the whole view was absent from the
          layout people read long turns in.

          No `active` highlight: the icon already flips to the DESTINATION
          view, and highlighting it in read mode painted a selected-looking
          terminal icon — which reads as "CLI is the current view", the exact
          opposite of the truth.

          A backend that keeps no conversation log has no reader to switch to,
          so the switch is ABSENT rather than greyed — and the sentence saying
          why is on the terminal screen under it (`noLog`), where the
          scrollback it points at actually is. */}
      {/* Absent while the CLI is in its first-launch setup: the terminal is held up then
          (`cliSetup`), and the toast on entering said why and when the reader comes back. */}
      {!pending && sessionCan(active, "transcript") && !(active.cliSetup && active.running) && (
        <Button data-hint="term.read"
          /* `keepFocus` for the full-screen button's reason: with the caret
             in the box the pointerdown blurred it, typing room let go, the
             chrome came back and this button moved before its click landed —
             the tap read as "left full screen, still in the CLI". */
          onPointerDown={keepFocus}
          aria-label={readMode ? "back to the terminal" : "reader view"}
          title={readMode ? "back to the terminal" : "reader view — scrollable, searchable transcript of this conversation"}
          onClick={() => { track("action:read.toggle"); setView(!readMode); }}>
          {readMode ? <TerminalIcon size={ICON} /> : <BookOpen size={ICON} />}
        </Button>
      )}
      {/* The model wheel, RIGHT of the view switch (the owner swapped them). Absent on a pending
          session: there is no process yet to send /model to or relaunch.
          It carries the footer's permission mode as a small second glyph
          (`badgeMode`: the LIVE reading only, and nothing for Manual — the CLI
          labels that state with nothing either), so the mode shows closed.
          Ultracode adds the popover's Sparkles glyph — only when the CLI CONFIRMED
          it on (`ultraState`); unknown and off draw nothing. */}
      {!pending && !isShellBackend(wheel.backends, active.backend) && (() => {
        const badge = badgeMode(active);
        const ultra = ultraState(active.ultracode) === "on";
        const fast = active.fastMode === true;
        const label = `model, effort and mode${badge ? ` — now ${modeTitle(badge, backendInfo(wheel.backends, active.backend)?.caps.modeWords)}` : ""}${ultra ? " — ultracode on" : ""}${fast ? " — fast mode on" : ""}`;
        return (
          <Button ref={wheelBtn} className={[wheelOpen && "active", (badge || ultra || fast) && "mw-badged"].filter(Boolean).join(" ")} data-hint="term.modelwheel"
            onPointerDown={keepFocus}
            aria-label={label} aria-expanded={wheelOpen}
            title={label}
            onClick={() => { track("action:modelwheel.open"); setWheelOpen((o) => !o); }}>
            <Radar size={ICON} />
            {badge && <span className="mw-badge"><ModeGlyph mode={badge} size={12} /></span>}
            {ultra && <span className="mw-badge"><Sparkles size={12} aria-hidden /></span>}
            {fast && <span className="mw-badge"><Rabbit size={12} aria-hidden /></span>}
          </Button>
        );
      })()}
      {withZoom && (
        <Button ref={zoomBtn} className={zoomOpen ? "active" : undefined} data-hint="term.zoom" onPointerDown={keepFocus}
          aria-label="text size" aria-expanded={zoomOpen} title={`text size — smaller or bigger ${what} text`}
          onClick={() => { track("action:zoom.open"); setZoomOpen((o) => !o); }}>
          <ALargeSmall size={18} />
        </Button>
      )}
      {/* LAST in the group, so it never moves. The group is anchored to the
          RIGHT edge of the surface, so it grows leftward: the right-most
          button is the one at a fixed place on screen, and everything before
          it slides when the reader switch or the text size is absent. It was first here for the opposite
          reason, which was simply the wrong end.

          It speaks for what is ON SCREEN (`chromeHidden`), never for either
          switch: drawn from `fullMode` it said "enter" while typing room hid
          the chrome, drawn from `fullScreen` it said "leave" over a header the
          ☰ peek had brought back — a dead tap both times. `fullScreenTap`
          asks for the opposite of what is visible and moves both hiders to
          agree. */}
      <Button className={shut ? "active" : undefined} data-hint="term.fullscreen"
        /* `keepFocus` for the reason the header's two typing-room buttons
           carry it: with the keyboard up, the pointerdown blurs the box,
           typing room ends, the chrome comes back and the whole terminal —
           this button with it — moves out from under the finger before the
           click can land. The tap then read as a dead button, which is the
           other half of "sometimes I have to open the menu to get out". */
        onPointerDown={keepFocus}
        aria-label={shut ? "leave full screen" : "full screen"} aria-pressed={shut}
        title={shut
          ? `leave full screen${keyHint} — the header, status and toolbar come back`
          : `full screen${keyHint} — hide the header, status and toolbar and give the rows to the ${readerShown ? "conversation" : "output"}. No keyboard${readerShown ? "" : ": the Esc/arrow row stays"}.`}
        onClick={toggleFullScreen}>{shut ? <Minimize2 size={ICON} /> : <Maximize2 size={ICON} />}</Button>
    </div>, corner.host)}
    {zoomOpen && withZoom && (
      <ZoomPop smaller={smaller} bigger={bigger} onZoom={apply} what={what} smallerHint={wider} biggerHint={narrower}
        anchor={zoomBtn} onClose={() => setZoomOpen(false)} />
    )}
    {wheelOpen && !pending && !isShellBackend(wheel.backends, active.backend) && (
      <ModelWheel cur={active} backends={wheel.backends} canSlash={sessionCan(active, "slash")}
        submitInput={wheel.submitInput} relaunch={wheel.relaunch} liveAsk={wheel.liveAsk}
        anchor={wheelBtn} onClose={() => setWheelOpen(false)} />
    )}
  </>);
}
