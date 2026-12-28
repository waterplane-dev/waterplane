/**
 * Opens a place another app asked for (`shellPlace.ts`), once this app's own lists are there to look it up in. What is not in
 * them is said in a sentence. Nothing is sent, answered or closed: a session is shown, a list is opened on one row.
 */
import { otherDesktopAt } from "../../sdk/hostName.ts";
import { core } from "../api.ts";
import { backFromFill, FILLED } from "../compose/fillAway.ts";
import type { Place } from "./shellPlace.ts";
import type { SessionInfo } from "@waterplane/shared";

const WAIT_MS = 15_000, POLL_MS = 300;

export const ON_OTHER_DESKTOP = (name: string): string => `That is on ${name}. Switch to that desktop, then tap again in the other app.`;
export const SESSION_GONE = "That session is no longer open.";
export const REPO_GONE = "That repo is not on this desktop, so its backlog was not opened.";

/**
 * A session under several sheets: opening it again closes one of them, as Back does (`routeStep`), so it is asked for until none is over it.
 * That step arrives after a moment, on a slow phone after more than one look; hence a second of looks and not the first clear one.
 */
function show(s: SessionInfo): void {
  core().nav.attach(s);
  let looks = 0;
  const look = (): void => {
    if (core().nav.overlay) core().nav.attach(s);
    if (++looks < 5) setTimeout(look, POLL_MS);
  };
  setTimeout(look, POLL_MS);
}

export function openPlace(p: Place, openExtension: (id: string) => boolean): void {
  const away = otherDesktopAt(p.at);
  if (away) { core().say.toast(ON_OTHER_DESKTOP(away)); return; }
  const from = Date.now();
  /** True when it was opened; `late`: the lists have had their time. */
  const land = (late: boolean): boolean => {
    const c = core();
    switch (p.k) {
      case "devices": c.nav.open("devices"); return true;
      case "downloads": c.nav.open("pull"); return true;
      case "extension":
        if (openExtension(p.id)) return true;
        if (late) c.say.toast("That screen is not available here.");
        return late;
      case "session": {
        const s = c.world.sessions.find((x) => x.id === p.id);
        if (s) { show(s); if (p.filled && backFromFill(s.id)) c.say.toast(FILLED[p.filled]); } else if (late) c.say.toast(SESSION_GONE);
        return !!s || late;
      }
      case "backlog":
        if (c.world.repoForCwd(p.cwd)) { c.nav.openBacklogCut(p.cwd, [p.id]); return true; }
        if (late) c.say.toast(REPO_GONE);
        return late;
    }
  };
  const tick = (): void => { if (!land(Date.now() - from >= WAIT_MS)) setTimeout(tick, POLL_MS); };
  tick();
}
