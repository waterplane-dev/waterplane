/**
 * Which of the start page's three views is on screen: **Sessions** (the box and the open tabs), **Cockpit** (every repo
 * and its rows) or **Agents** (who works, and how the desktop is). The one used last comes back, on this device only; never chosen, a phone starts on Sessions and a wide
 * window, where the page is a sidebar, on Cockpit (R-tabs-027). What forces Cockpit never changes what is remembered.
 */
import { createStore, useStore } from "../../sdk/store.ts";
import { LS, lsGet, lsSet } from "../../storage.ts";
import { homeAsked } from "../route/home.ts";

/** "advanced" is the stored word for Cockpit, its name until 2026-12-29: renaming it would forget what a phone used last. */
export type StartView = "sessions" | "advanced" | "agents";

export const cleanStartView = (raw: string | null): StartView | null => (raw === "sessions" || raw === "advanced" || raw === "agents" ? raw : null);

export interface StartViewFacts {
  /** What this device used last, null = never chosen. */
  used: StartView | null;
  wide: boolean;
  /** One repo is in focus (`?repo=`): only Cockpit shows a repo, so another view would hide what the link promised. */
  focus: boolean;
  /** The demo's first cue points at a repo's button. It gives way to a choice, a focus does not. */
  cue: boolean;
}
export function startViewOf(f: StartViewFacts): StartView {
  if (f.focus) return "advanced";
  return f.used ?? (f.wide || f.cue ? "advanced" : "sessions");
}

/** The view chosen since the app started. One writer: `chooseStartView`. */
const chosen = createStore<StartView | null>(null);
/** What this device used last. The disk is asked at draw time, not as the bundle loads: the demo has a storage of its own. */
export function useLastStartView(): StartView | null {
  return useStore(chosen) ?? cleanStartView(lsGet(LS.startView));
}
export function chooseStartView(v: StartView): void {
  lsSet(LS.startView, v);
  chosen.set(v);
}

/** Where the Sessions view was scrolled to: it unmounts under every sheet and session, as Cockpit does (`launcherScroll`). */
export const sessionsScroll = { top: 0 };
/** …and the Agents view. */
export const agentsScroll = { top: 0 };

/** The repo Cockpit opens at, and its session, once: read and emptied as its list comes on screen (`useKeptScroll`). */
export const cockpitAt: { repo: string | null; sid: string | null } = { repo: null, sid: null };

// The logo, from any screen: Sessions, at its top. Here and not in the page, which is not mounted under a session.
homeAsked.subscribe(() => { sessionsScroll.top = 0; chooseStartView("sessions"); });
