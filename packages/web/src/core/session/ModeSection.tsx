/**
 * The model wheel popover's MODE half: the desktop's mode menu (Manual · Edit
 * automatically · Plan · Auto) as rows, and the ultracode switch. Effort stays
 * on the wheel itself.
 *
 * A row tap is `session.mode` through `liveAsk` — live only, never queued
 * offline (a mode switch delivered an hour late changes what an unwatched
 * session may do unasked). The row then says "switching…" until the host's
 * `session.moded` lands or `MODE_SWITCH_MS` passes (`modeSwitch.ts`). A
 * no-approval mode is never armed by one tap: it asks first (`askConfirm`).
 *
 * Ultracode is a slash command (`/effort ultracode on|off`), so it takes the
 * same queued `submitInput` "command" path the wheel's `/effort` does. Its
 * state is what the CLI last CONFIRMED on screen; absent is "not known", never
 * drawn as off.
 *
 * Rules and words: `modePick.ts`.
 */
import type { ReactNode } from "react";
import { Check, Code, Hand, Loader2, Lock, Rabbit, ScrollText, ShieldOff, Sparkles, Zap } from "lucide-react";
import type { BackendInfo, ClientMessage, PermissionMode, SessionInfo } from "@waterplane/shared";
import { effortChoices, isShellBackend, liveModesHere, modesReason, permModeChoices, runsClaudeTui, backendInfo } from "../../backendCaps";
import { askConfirm } from "../../Confirm";
import {
  MODE_DEFS, fastCommand, footerWaiting, fastText, fastWarning, modeNow, modeNowText, modeRows, modeTap, modeTitle, ultraCommand, ultraState, ultraText,
  type ModeIcon,
} from "./modePick";
import { showToast } from "../../toast";
import { track } from "../../usage";
import { RISKY_PERM_WARNING } from "../settings/permModes";
import { beginModeSwitch, useModeSwitch } from "./modeSwitch";
import { markAsked, useAsked } from "./modeAsked";
import { useQueueEntries } from "../../sdk/hooks";
import { Button } from "../../kit/Button";
import { Hint } from "../../kit/Hint";

const ICONS: Record<ModeIcon, typeof Hand> = {
  hand: Hand, code: Code, scroll: ScrollText, zap: Zap, shieldOff: ShieldOff, lock: Lock,
};

/** A mode's icon — the rows' and the closed wheel button's badge. */
export function ModeGlyph({ mode, size = 16 }: { mode: PermissionMode; size?: number }): ReactNode {
  const Icon = ICONS[MODE_DEFS[mode]?.icon ?? "hand"];
  return <Icon size={size} aria-hidden />;
}

/** What the section draws: the mode rows this backend lists, and whether
 *  ultracode applies. Keyed on facts the wire states, never on the id: a live switch is the
 *  CLI's shift+tab cycle, so any backend that lists permission modes has it (a backend with
 *  none draws no section); ultracode rides on `/effort`, so it needs modes, a slash door and
 *  an effort ladder. */
function parts(backends: BackendInfo[] | null, cur: SessionInfo, canSlash: boolean) {
  // Live switching only where something can do it (claude's TUI, or a stated `caps.modes`);
  // otherwise the mode is a launch-time choice and `modesReason` says so.
  const modes = liveModesHere(backends, cur.backend) ? permModeChoices(backends, cur.backend) : [];
  return {
    rows: modeRows(modes, cur, runsClaudeTui(backends, cur.backend), backendInfo(backends, cur.backend)?.caps.modeWords),
    // Ultracode is `/effort ultracode` in claude's TUI, whatever else can switch modes.
    ultraOk: modes.length > 0 && runsClaudeTui(backends, cur.backend) && canSlash && effortChoices(backends, cur.backend).length > 0,
    // Fast mode is `/fast on|off` in claude's TUI.
    fastOk: runsClaudeTui(backends, cur.backend) && canSlash,
  };
}

/** Whether the popover has a mode half at all (the head's title names it). */
export function hasModeSection(backends: BackendInfo[] | null, cur: SessionInfo, canSlash: boolean): boolean {
  const p = parts(backends, cur, canSlash);
  return p.rows.length > 0 || p.ultraOk || p.fastOk;
}

export interface ModeSectionProps {
  cur: SessionInfo;
  backends: BackendInfo[] | null;
  canSlash: boolean;
  submitInput(id: string, cwd: string, text: string, kind: "prompt" | "command", holdUntilIdle?: boolean): boolean;
  liveAsk(frame: ClientMessage, blocked?: string): boolean;
  /** Closes the popover — a confirm is drawn UNDER it otherwise. */
  onClose(): void;
}

export function ModeSection({ cur, backends, canSlash, submitInput, liveAsk, onClose }: ModeSectionProps): ReactNode {
  const switching = useModeSwitch(cur.id);
  const queue = useQueueEntries();
  const ultraAsked = useAsked(`ultra:${cur.id}`), fastAsked = useAsked(`fast:${cur.id}`);
  // "queued" is read off the outbox, never off the tap's clock: it lasts as long as the row does, or a second tap queues it twice.
  const held = (cmd: (on: boolean) => string) => queue.some((e) => e.sessionId === cur.id && (e.text === cmd(true) || e.text === cmd(false)) && e.offline && e.status === "queued");
  const ultraWait = footerWaiting(ultraAsked, held(ultraCommand), cur.ultracode);
  const fastWait = cur.fastRefused ? null : footerWaiting(fastAsked, held(fastCommand), cur.fastMode);
  const { rows, ultraOk, fastOk } = parts(backends, cur, canSlash);
  const now = modeNow(cur);
  const words = backendInfo(backends, cur.backend)?.caps.modeWords;
  if (rows.length === 0 && !ultraOk && !fastOk) {
    // Not a vanished section: where the picker would be, the sentence says why it is not
    // (a shell has no agent to switch, so it says nothing).
    const why = isShellBackend(backends, cur.backend) ? null : modesReason(backends, cur.backend);
    return why ? <Hint className="mode-sec">{why}</Hint> : null;
  }

  const send = (mode: PermissionMode) => {
    track(`action:mode.${mode}`);
    if (liveAsk({ t: "session.mode", id: cur.id, mode }, "no connection — a mode switch is never queued; try again when the link is back")) {
      beginModeSwitch(cur.id, mode, words);
    }
  };
  const pick = async (mode: PermissionMode) => {
    const t = modeTap(mode, now, words);
    if (t.kind === "none") { showToast(t.say); return; }
    if (t.kind === "confirm") {
      onClose();
      const ok = await askConfirm({
        title: `Switch this session to ${modeTitle(mode, words)}?`,
        lines: [...RISKY_PERM_WARNING.slice(0, 2), "This session only — new sessions keep their own launch mode."],
        confirmLabel: `Switch to ${modeTitle(mode, words)}`,
      });
      if (!ok) return;
    }
    send(mode);
  };
  const ultra = (on: boolean) => {
    const cmd = ultraCommand(on);
    track(`action:ultracode.${on ? "on" : "off"}`);
    if (submitInput(cur.id, cur.cwd, cmd, "command")) markAsked(`ultra:${cur.id}`, cur.ultracode);
  };
  const ust = ultraState(cur.ultracode);
  // Turning fast mode ON is a cost decision, so it asks first with the price on
  // this session's model; turning it off never asks.
  const fast = async (on: boolean) => {
    if (on) {
      onClose();
      const ok = await askConfirm({
        title: "Turn on fast mode for this session?",
        lines: fastWarning(cur.turnModel ?? cur.model),
        confirmLabel: "Turn on fast mode",
      });
      if (!ok) return;
    }
    const cmd = fastCommand(on);
    track(`action:fast.${on ? "on" : "off"}`);
    if (submitInput(cur.id, cur.cwd, cmd, "command")) markAsked(`fast:${cur.id}`, cur.fastMode);
  };
  const fst = ultraState(cur.fastMode);

  return (
    <div className="mode-sec">
      {rows.length > 0 && <>
        <div className="mode-head muted">{runsClaudeTui(backends, cur.backend) ? "Mode · shift+tab on the desktop" : "Mode"}</div>
        <Hint className="mode-now">{modeNowText(now, runsClaudeTui(backends, cur.backend) ? undefined : (backendInfo(backends, cur.backend)?.label ?? "this backend"), words)}</Hint>
        <div className="mode-rows" role="group" aria-label="permission mode">
          {rows.map((r) => {
            const isNow = now.mode === r.mode;
            const busy = switching === r.mode;
            return (
              <button key={r.mode} className={`mode-row${isNow && now.source === "live" ? " cur" : ""}`}
                aria-pressed={isNow && now.source === "live"} onClick={() => void pick(r.mode)}>
                <span className="mode-ico"><ModeGlyph mode={r.mode} /></span>
                <span className="mode-txt">
                  <span className="mode-title">{r.title}</span>
                  <span className="mode-desc muted">{busy ? "switching…" : r.desc}</span>
                </span>
                <span className="mode-mark">
                  {busy ? <Loader2 size={16} className="spin" />
                    : isNow && now.source === "live" ? <Check size={16} />
                      : isNow ? <span className="muted">at launch</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      </>}
      {ultraOk && (
        <div className="mode-ultra">
          <span className="mode-ico"><Sparkles size={16} aria-hidden /></span>
          <span className="mode-txt">
            <span className="mode-title">Ultracode</span>
            <span className="mode-desc muted">{ultraWait ?? ultraText(cur.ultracode)}</span>
          </span>
          <span className="mode-acts">
            {/* Unknown gets BOTH verbs: neither is "the toggle" when nobody
                knows which side it is on. */}
            {!ultraWait && ust !== "on" && <Button onClick={() => ultra(true)}>turn on</Button>}
            {!ultraWait && ust !== "off" && <Button onClick={() => ultra(false)}>turn off</Button>}
          </span>
        </div>
      )}
      {fastOk && (
        <div className="mode-ultra">
          <span className="mode-ico"><Rabbit size={16} aria-hidden /></span>
          <span className="mode-txt">
            <span className="mode-title">Fast mode</span>
            <span className="mode-desc muted">{fastWait ?? fastText(cur.fastMode, cur.fastRefused)}</span>
          </span>
          <span className="mode-acts">
            {/* Unknown gets both verbs, as ultracode's do. Refused gets none for
                ON: the CLI would only refuse again, and the text says why. */}
            {!fastWait && fst !== "on" && !cur.fastRefused && <Button onClick={() => void fast(true)}>turn on</Button>}
            {!fastWait && fst !== "off" && <Button onClick={() => void fast(false)}>turn off</Button>}
          </span>
        </div>
      )}
    </div>
  );
}
