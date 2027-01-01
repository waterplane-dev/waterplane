/**
 * The start page's first view (R-tabs-027): a box to say what should be done, then the open tabs. The header holds the
 * week's usage, the bell and the ☰, and beside them only marks that are there while they matter. The box comes first:
 * over it only the offline card, the first-run card and the red count of rescued words while any wait (R-queue-028);
 * the one-time cards and proposals go directly under it, above the tabs, and then the simulators a person put here. Everything else the app can do is one tap away under
 * Cockpit, or in the ☰.
 */
import { useMemo, type ReactNode } from "react";
import { listRead } from "../../listRead";
import { ViewTiles } from "../../features/plugins";
import { usePref } from "../prefs";
import { TabList } from "../sessions/TabList";
import { StartBox } from "../start/StartBox";
import type { StartDeps } from "../start/types";
import { LauncherChrome } from "./LauncherChrome";
import { OfflineCard, StandingRows } from "./LauncherHead";
import { sessionsScroll } from "./startView";
import { StartTop } from "./StartTop";
import { RescuedMark } from "./RescuedMark";
import type { LauncherProps } from "./types";
import { useKeptScroll } from "./useKeptScroll";
import { showInCockpit, type LauncherModel } from "./useLauncherModel";

const FIRST = <p className="start-empty"><b>No sessions yet</b><span>Write what should be done. It opens here as your first tab.</span></p>;
const AGAIN = <p className="start-empty"><b>No open sessions</b><span>Write what should be done and it opens here as a tab. The ones you closed are under Cockpit.</span></p>;

export function SessionsView({ p, m, tabs, showList }: { p: LauncherProps; m: LauncherModel; tabs: ReactNode; showList: () => void }) {
  const { sessions, recent, closed, backends, intents, launch } = p;
  const { setOverlay } = p.route;
  const list = useKeptScroll(sessionsScroll, true);
  const deps: StartDeps = {
    sessions, recent, backends, intents, launch, repos: p.view.visibleRepos, reposRead: listRead({ rows: p.repos, readAt: p.reposAt }), online: p.conn.status === "open",
    liveSendAll: p.conn.liveSendAll, send: p.conn.send, setOverlay, attach: p.term.attach, queue: p.queue, sender: p.sender,
  };
  // An empty list is a claim: said only once this desktop has been heard from.
  const heard = p.conn.status === "open" || p.reposAt > 0, before = closed.length + recent.length > 0;
  const none = useMemo(() => (heard ? (before ? AGAIN : FIRST) : null), [heard, before]);
  return (
    <>
      <LauncherChrome off={m.navMenu}>
        <StartTop p={p} m={m} tabs={tabs} sessionsUp showList={showList} />
        {p.banners}
      </LauncherChrome>
      <div className="list start-page" ref={list.ref} onScroll={list.onScroll}>
        <OfflineCard p={p} />
        <StandingRows repos={p.repos} box part="lead" />
        <RescuedMark m={m} />
        <StartBox deps={deps} />
        <StandingRows repos={p.repos} box part="rest" />
        <ViewTiles view="sessions" ids={usePref("tabTiles")} />
        <TabList page none={none} onCockpit={showInCockpit} />
      </div>
    </>
  );
}
