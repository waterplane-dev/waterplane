/**
 * One chunk of a live PTY's output, from `register`'s terminal-query filter (`termqueries.ts`) to
 * every consumer. Moved whole from `sessions.ts`: the statement ORDER is behaviour (the ring and the
 * screen log first, the private-mode scan, the capture buffer, the remote URL, the stale choice
 * suggestion, idle's noteOutput, the update banner, then `data`, then `scheduleChecks`), and
 * `updated` precedes `data` (`hostpins`).
 */
import { stripAnsi } from "../prompt.js";
import { detectUpdateBanner } from "../update.js";
import type { Session, SessionCore } from "./core.js";
import { RAW_CAPTURE_CAP, REMOTE_URL_RE, SCROLLBACK_LIMIT } from "./knobs.js";

/** Matches DECSET/DECRST private-mode sequences, e.g. `\x1b[?1049h`, `\x1b[?1000;1006h`. */
const PRIVATE_MODE_RE = /\x1b\[\?([0-9;]+)([hl])/g;

/** `noteOutput` is `idlewatch.ts`'s, passed in by the facade: a slice reaches another slice through the
 *  facade, never by import (`local/host-boundary`). */
export function handlePtyData(
  core: SessionCore,
  id: string,
  session: Session,
  chunk: string,
  noteOutput: (core: SessionCore, s: Session, seqAt: number) => void,
): void {
  session.scrollback = (session.scrollback + chunk).slice(-SCROLLBACK_LIMIT);
  // What was SHOWN, written down as it happens. It cannot be read back
  // later: the CLI draws in the alternate screen, which keeps no
  // scrollback, so a replay of the ring is one screen however long the
  // session has run (`screenlog.ts` carries the measurement). Cheap — the
  // bytes are parsed once, incrementally, and the grid is read on a
  // debounce.
  session.screenLog?.write(chunk);
  session.seq += chunk.length; // monotonic output offset for resumable replay
  session.lastDataAt = Date.now();
  session.sawData = true;
  // Track DECSET private modes so we can reconstruct terminal state on replay.
  PRIVATE_MODE_RE.lastIndex = 0;
  for (let mm = PRIVATE_MODE_RE.exec(chunk); mm; mm = PRIVATE_MODE_RE.exec(chunk)) {
    const on = mm[2] === "h";
    for (const part of (mm[1] ?? "").split(";")) {
      const num = Number(part);
      if (!num) continue;
      if (on) session.privateModes.add(num); else session.privateModes.delete(num);
    }
  }
  // While a prompt's turn is in flight, buffer raw output to clean on idle.
  if (session.capturing) session.captureBuf = (session.captureBuf + chunk).slice(-RAW_CAPTURE_CAP);
  // Capture the claude.ai session URL once it appears (remote-control sessions).
  if (session.info.remoteControlled && !session.info.remoteUrl) {
    const m = REMOTE_URL_RE.exec(session.scrollback);
    if (m) { session.info.remoteUrl = m[0]; core.emit("updated", session.info); }
  }
  // New output does NOT retire a prompt: a choice box
  // sits on screen with the TUI's working line animating under it, so
  // clearing here and re-detecting only after 600 ms of quiet made a LIVE
  // dialog blink in and out about once a second — visible for a fraction of
  // a second at a time, impossible to read and impossible to tap. Only the
  // verifier (checkPrompt → applyPrompt, strict, against the rendered
  // screen) may clear a prompt, and scheduleChecks guarantees it still runs
  // under a repaint storm.
  // A numbered-choice suggestion belongs to the box, so it lives exactly as
  // long as the box does (cleared in applyPrompt); a free-text REPLY
  // suggestion survives cosmetic redraws and is cleared on real input
  // instead (see input()/write()).
  const sug = session.info.suggestion;
  const replySug = sug && sug.choice == null && sug.reply != null;
  const staleChoiceSug = !!sug && !replySug && !session.info.prompt;
  if (staleChoiceSug) {
    session.info.suggestion = null;
    core.emit("updated", session.info);
  }
  // Nor does output alone end idle: a redraw is not work (`sessions/idlewatch.ts`).
  noteOutput(core, session, session.seq - chunk.length);
  // The CLI prints its own "Update available!" nag when npm is ahead of the
  // installed binary — surface it so the in-app update button appears even
  // while the Homebrew cask lags. Scan only FRESH output (a short rolling
  // tail carries splits across chunks); a stale nag in scrollback won't
  // re-fire. Forward once per distinct version.
  session.updateTail = ((session.updateTail || "") + chunk).slice(-400);
  const ban = detectUpdateBanner(stripAnsi(session.updateTail));
  if (ban.available) {
    const key = ban.latest ?? "";
    if (session.updateBannerSeen !== key) {
      session.updateBannerSeen = key;
      core.emit("updateBanner", ban.latest);
    }
  }
  core.emit("data", id, chunk, session.seq);
  core.scheduleChecks(session);
}
