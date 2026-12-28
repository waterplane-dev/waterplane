/**
 * Every sentence the live desktop says about itself being unable to do something — pure, so
 * `words.test.mjs` pins the wording and no screen invents its own.
 */
import { BRAND } from "@waterplane/shared";
import { CONTROL_SETTING_PATH, CONTROL_SWITCH, type ControlNeed, type DesktopMethods, type DesktopOs, type DesktopSource, type DesktopStatus } from "../shared/wire.mts";

export type ProbeResult = DesktopMethods["probe"]["result"];

/** What the last `probe` said. `unknown` until one answered (and while offline). */
export type ProbeState =
  | { k: "unknown" }
  | { k: "ok"; r: ProbeResult; at: number }
  | { k: "failed"; error: string; at: number };

export const NOT_SERVING = "This desktop needs an update to show its screen. Update the app on it, then reopen Remote desktop.";
export const GRANT_SCREEN = "Grant Screen Recording to wp-desktop in System Settings → Privacy & Security on the desktop";

/** `true`, or the sentence why the Desktop view cannot open. Unknown ⇒ available: the view itself
 *  says what the host answers once it does. */
export function availability(p: ProbeState): true | string {
  if (p.k === "unknown") return true;
  if (p.k === "failed") return NOT_SERVING;
  const r = p.r;
  if (!r.available) return r.reason?.trim() || "Live desktop needs macOS, Linux with GNOME, or Windows with the host in WSL";
  if (r.screenRecording === false) return GRANT_SCREEN;
  return true;
}

/** Beside "ask the desktop again": what a tap that changed nothing says. Null: the sentence above changed, which says it. */
export function askedAgainWords(before: true | string, after: true | string, online: boolean, time: string): string | null {
  if (!online) return "no connection — the desktop can't be asked from here";
  return before === after ? `asked at ${time} — still the same` : null;
}

/**
 * What a tap on the header segment or the ☰ line does: `true` opens the view, a sentence
 * is shown instead. A missing Screen Recording grant OPENS the view, because the view carries the
 * button that asks macOS for it — a sentence alone left the person to find the pane by hand.
 */
export function entryAvailability(p: ProbeState): true | string {
  const a = availability(p);
  return a === GRANT_SCREEN ? true : a;
}

/** No WebCodecs (or no H.264 in it): the view streams stills and says why. */
export function noVideoSentence(secure: boolean): string {
  return secure
    ? "This device's browser can't decode H.264 video — showing stills."
    : `This connection can't decode video (not a secure context) — showing stills. Open ${BRAND.displayName} over https to get video.`;
}

/** Why a click or key goes nowhere right now, or null when it reaches the desktop. */
export function controlBlock(mode: "touch" | "trackpad" | "view", status: DesktopStatus | null): string | null {
  if (mode === "view") return "View only — nothing you do here reaches the desktop. Pick Touch or Trackpad to control it.";
  if (status && !status.control.on) {
    // The host's sentence, verbatim: it already opens "Control is off:" (knobs.mts CONTROL_OFF) or names
    // what is missing ("Accessibility is not granted…"). The phone adds only what the phone does.
    const why = status.control.reason?.trim() || `Control is off: turn on "${CONTROL_SWITCH}" in ${CONTROL_SETTING_PATH}.`;
    return `${why} Zoom and pan still work; nothing is sent.`;
  }
  return null;
}

/** The desktop has no picture and takes no input either (`noInput`): said before anything is sent. */
export const NO_INPUT = "Not sent: the desktop takes no clicks or keys until its picture is back.";

/** One gate between a tap and the desktop, in words, with the label of the button that fixes it. */
export interface ControlStep { need: ControlNeed; text: string; button: string }

/** The labels on the view's fix buttons. Named here so the steps say them as drawn. */
export const TURN_ON = "turn on control";
export const ASK_ACCESS = "ask macOS for Accessibility";

/**
 * The gates the host says are closed, each its own sentence and button — so a view missing both
 * says "two things" and the person can see which one a dialog on the Mac did not fix. Empty when
 * control is on, in View only, or when the host did not name them (an older host: `controlBlock`'s
 * sentence still says it).
 */
export function controlSteps(mode: "touch" | "trackpad" | "view", status: DesktopStatus | null): ControlStep[] {
  if (mode === "view" || !status || status.control.on) return [];
  const needs = status.control.needs ?? [];
  const out: ControlStep[] = [];
  if (needs.includes("setting")) {
    out.push({ need: "setting", button: TURN_ON, text: `Control is switched off here ("${CONTROL_SWITCH}"). Tap ${TURN_ON} — clicks and keys from this device then reach every app on the desktop.` });
  }
  if (needs.includes("accessibility")) {
    out.push({ need: "accessibility", button: ASK_ACCESS, text:
      "macOS has not given wp-desktop Accessibility, so it drops every click and key. On the Mac, System Settings → Privacy & Security → Accessibility: turn on wp-desktop. " +
      "macOS's dialog only opens that pane — its \"Open System Settings\" grants nothing until the switch is on. " +
      "This device cannot flip it: until it is on, nothing from here clicks, so this step needs the Mac itself (or another remote-control app)." });
  }
  return out;
}

/** The headline over the steps: how many gates are closed, and that the picture is still live. */
export function stepsHead(n: number): string {
  return `${n === 1 ? "One thing stops" : `${n} things stop`} your taps reaching the desktop. Zoom and pan still work; nothing is sent.`;
}

/**
 * What a Linux desktop says about a picture that IS running: stills because it has no video encoder, the
 * whole screen because it names no windows. Only there: what the other two say while running is for a
 * step above or the log.
 */
export function runningNote(status: DesktopStatus | null, os: DesktopOs | undefined): string | null {
  return os === "linux" && status?.state === "running" ? status.reason?.trim() || null : null;
}

/** A text the desktop's keyboard layout has no keys for: nothing went out and the box keeps the words.
 *  `secret`: the characters are not named, they are part of a password. */
export function cannotType(missing: readonly string[], layout: string, secret: boolean): string {
  const which = secret ? "some of these characters" : `${missing.slice(0, 8).join(" ")}${missing.length > 8 ? " …" : ""}`;
  return `Not sent: the desktop's ${layout} layout cannot type ${which}. Add one that can in its Settings › Keyboard, then switch to it.`;
}

/** The locked desktop's button, its second tap, and what the view says while the phone may only watch. */
export const UNLOCK = "unlock it";
export const UNLOCK_SURE = "tap again: unlocks at the machine too";
export const UNLOCK_NEEDS_CONTROL = "To unlock it from here, turn on control first.";

/** Before a command for the desktop's own shell (`status.run`). */
export const RUN_THERE = "Run this on the desktop:";

/** The button that reopens a view another screen took (`replaced`). Named here so the line says it as drawn. */
export const TAKE_BACK = "take it back";
/** Another screen opened the live view, so this one ended. Never reopened by itself — two phones
 *  would take it from each other for ever — only by the person's tap. */
export const REPLACED_LINE = `Opened on another screen — tap ${TAKE_BACK} to show it here again (the other screen's view then ends).`;

/** The receipt for typed words. It claims what the phone KNOWS — the events left on the socket —
 *  never that the desktop typed them: macOS secure input (a password field) swallows keys, and
 *  nothing here can see that. */
export function sentReceipt(thenReturn: boolean): string {
  return thenReturn ? "Sent to the desktop, then Return." : "Sent to the desktop.";
}

/** A send the link cut short: how much of it went out (never "reached"), or that none did. */
export function partialSendLine(sent: number, total: number): string {
  return sent ? `Only part of it was sent to the desktop (${sent} of ${total}) — the link dropped.` : "Not sent — the link dropped.";
}

/** The cause of a view that a person ended at the desktop itself (`status.ended`). */
export const ENDED_THERE = "ended-there";

/** Whether the view may reopen by itself after ending this way (the page coming back into view): not
 *  after `replaced` nor after `ENDED_THERE`. Both were somebody's decision, so only a tap undoes them. */
export function reopensBySelf(cause: string | undefined): boolean {
  return cause !== "replaced" && cause !== ENDED_THERE;
}

/** The view's line while the stream is not showing pictures. */
export function streamLine(
  state: "opening" | "open" | "ended" | "refused" | "paused", reason: string | undefined, linkOpen: boolean, cause?: string,
): string | null {
  if (state === "opening") return linkOpen ? "Asking the desktop for its screen…" : "No connection — the view opens when the link is back.";
  if (state === "ended" && cause === "replaced") return REPLACED_LINE;
  if (state === "ended" && cause === ENDED_THERE && reason) return reason;
  if (state === "ended") return `The live view ended: ${reason || "the desktop stopped it"}.`;
  if (state === "refused") return `The desktop did not open a live view: ${reason || "no reason given"}.`;
  return null;
}

// ── the screenshot button ───────────────────────────────────────────────────

/** The camera button's word, as drawn in fullscreen (and its long-press title everywhere). */
export const SHOT = "screenshot";
export const SHOT_TITLE = "screenshot — the whole desktop at full resolution, saved into this session's repo's .claude/outbox/ (the gallery)";
/** The second button: the same picture, left in the DESKTOP's clipboard — never this device's. */
export const CLIP_SHOT = "copy on desktop";
export const CLIP_SHOT_TITLE = "copy on desktop — a screenshot of the whole desktop at full resolution, into the desktop's own clipboard (not this device's): paste it in an app over there";
export const CLIP_SHOT_BUSY = "Copying a screenshot into the desktop's clipboard…";
/** A tap with no repo on screen: where it WOULD go, and how to give it one. */
export const SHOT_NO_REPO = "No screenshot: there is no repo to put it in — open the desktop from a session; it goes into that repo's .claude/outbox/.";
export const SHOT_OFFLINE = "No screenshot: no connection to the desktop.";
export const SHOT_BUSY = "Taking a screenshot of the desktop…";

/** The receipt: the file by its FULL path (repo, then `.claude/outbox/…`), or the desktop's reason. */
export function shotReceipt(r: { file: { relPath: string } } | { error: string }, repoName: string): string {
  if ("file" in r) return `Screenshot saved to ${repoName}/${r.file.relPath} — full resolution, in the gallery.`;
  const why = r.error.trim().replace(/\.$/, "") || "no reason given";
  return `No screenshot: ${why}.`;
}

/** The clipboard button's receipt: whose clipboard holds it, or the desktop's reason. */
export function clipShotReceipt(r: { error: string } | null): string {
  if (!r) return "Screenshot is in the desktop's clipboard, full resolution — paste it in an app there.";
  return `No screenshot: ${r.error.trim().replace(/\.$/, "") || "no reason given"}.`;
}

/** The host's capture-error line. The helper's reason is already a sentence with its own full stop —
 *  adding one more printed "on the Mac..". A lock screen, or nobody signed in, is no failure (`waits`):
 *  the sentence stands alone. */
export function captureStopped(reason: string | undefined, waits = false): string {
  const r = (reason ?? "").trim().replace(/[.\s]+$/, "");
  if (waits && r) return `${r}.`;
  return `The desktop's capture stopped: ${r || "no reason given"}.`;
}

export const USE_MAIN = "use the main display";

/**
 * The display the person picked is not among the desktop's displays any more — a sentence, else
 * null. A monitor is unplugged, or macOS renumbers displays when one is plugged back in or the Mac
 * restarts, so a saved pick goes stale and every retry asks for the gone one again. Null when the probe has not listed
 * displays: unknown is not "gone".
 */
export function goneDisplay(source: DesktopSource, p: ProbeState): string | null {
  if (source.kind !== "display" || source.id === undefined || p.k !== "ok") return null;
  const ds = p.r.displays;
  if (ds.length === 0 || ds.some((d) => d.id === source.id)) return null;
  return `The display picked earlier is not on the desktop any more — it was unplugged, or macOS gave the displays new numbers. It has ${ds.length === 1 ? "one display" : `${ds.length} displays`} now.`;
}

// ── fullscreen ──────────────────────────────────────────────────────────────

/** Said once per entry into fullscreen: where the controls went, and that the handle moves. */
export const FULL_ENTERED = "Controls are behind the ⋯ button — tap it to show them, drag it out of the way.";
/** Said once per open view, the first time the typing box opens (DesktopSheet). */
export const TYPING_ROOM = "Header and toolbar hidden while you type, your last tap kept in the middle — close the box or go Back to get them back.";
