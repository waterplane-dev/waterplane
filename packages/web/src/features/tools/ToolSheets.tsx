/**
 * The thin host-tool sheets: each is an existing top-level sheet component
 * wired to the core. The sheets themselves (`SpeedTestSheet.tsx`,
 * `NetHealthSheet.tsx`, `ArchiveSheet.tsx`, …) are unchanged; what moved here
 * from App's `overlayViews` is only the props each was handed.
 */
import { lastLocalUse, type LaunchOpts } from "@waterplane/shared";
import { useEffect, useMemo } from "react";
import { liveSessionFor, useCore, useQueueEntries, useStore } from "../../sdk";
import { ArchiveSheet, type ArchiveBackendTab } from "../../ArchiveSheet";
import { showBackendPicker } from "../../backendCaps";
import { Empty } from "../../Empty";
import { LocalRtSheet } from "./LocalRtSheet";
import { ConnectionSheet } from "./ConnectionSheet";
import { connectionTab } from "../../connTest";
import type { ConnectionTab } from "../../routing";
import { RepoColorSheet } from "./RepoColorSheet";
import { SecretSheet } from "./SecretSheet";
import { SheetHead } from "../../Sheet";
import { StorageSheet } from "./StorageSheet";
import { toolbarItems } from "../../toolbar";
import { UsageSheet } from "./UsageSheet";
import { archiveBackendHint, archiveBackends, archiveStartRepo, knownFeatureIds, liveConversationIds } from "./logic";
import { localRtFocus, netFocus } from "./store";
import { archiveOpen, conversationWay } from "../../archiveOpen";

export function SecretToolSheet() {
  const core = useCore();
  return <SecretSheet repos={core.world.repos} onClose={() => core.nav.close("secret")} />;
}

export function RepoColorToolSheet() {
  const core = useCore();
  return <RepoColorSheet repos={core.world.repos} onClose={() => core.nav.close("repocolor")} />;
}

export function FeaturesToolSheet() {
  const core = useCore();
  const known = useMemo(() => knownFeatureIds(toolbarItems().map((t) => t.id)), []);
  return <UsageSheet knownIds={known} onClose={() => core.nav.close("features")} onOpenStorage={() => core.nav.open("storage")} onToast={core.say.toast} />;
}

export function StorageToolSheet() {
  const core = useCore();
  return <StorageSheet onClose={() => core.nav.close("storage")} onToast={core.say.toast}
    // A count on a control is a filter: a repo row's outbox figure opens
    // exactly that repo's outbox sweep, and the × comes back here.
    onOpenSweep={(repoId, scope) => { core.say.track("overlay:sweep"); core.files.openSweep(repoId, scope, "storage"); }} />;
}

export function LocalRtToolSheet() {
  const core = useCore();
  const focus = useStore(localRtFocus);
  const openSession = (id: string) => {
    const s = core.world.sessions.find((x) => x.id === id);
    if (s) { core.nav.close("localrt"); core.nav.attach(s); } else core.say.toast("that session is no longer open");
  };
  return <LocalRtSheet focus={focus} onClose={() => core.nav.close("localrt")} onOpenSession={openSession}
    callers={{ repos: core.world.repos, door: (c) => {
      const id = c.sessionId;
      if (c.live && id) return { open: () => openSession(id), title: `open ${c.title ?? "this session"}` };
      // An ended one is read, not reopened: starting it again is the archive's own button.
      const way = c.conversationId ? conversationWay({ id: c.conversationId, dir: c.cwd ?? null, title: c.title ?? "", at: lastLocalUse(c) ?? 0 }) : null;
      return way ? { open: way.open, title: "read what was said in it" } : { cant: c.conversationId ? "its folder is not in your repos" : "nothing left to open" };
    } }} />;
}

/** The Connection screen. The two old ids (`nethealth`, `speedtest`) stay registered for Settings rows, saved routes and
 *  callers not yet moved: they draw the same screen on their tab, and close under their own id. */
export function ConnectionToolSheet({ id = "connection", tab }: { id?: "connection" | "nethealth" | "speedtest"; tab?: ConnectionTab }) {
  const core = useCore();
  useEffect(() => { if (tab) connectionTab.set(tab); }, [tab]);
  const focus = useStore(netFocus);
  const entries = useQueueEntries();
  return <ConnectionSheet onClose={() => core.nav.close(id)} onToast={core.say.toast} focus={focus}
    notDelivered={entries.filter((e) => e.status === "failed").length}
    heldSends={entries.filter((e) => e.status === "queued" || e.status === "pending").sort((a, b) => a.ts - b.ts)}
    onOpenStorage={() => { core.say.track("overlay:storage"); core.nav.open("storage"); }}
    // The list this sheet used to draw is Activity's now — one row per send
    // for its whole life, un-clipped, with the repo it was written for.
    // It counts the undelivered ones two lines up, so it opens on those and
    // not on the whole list — same rule as the queue bar's Manage.
    onOpenActivity={() => {
      core.say.track("action:queue.manage");
      const stuck = entries.filter((e) => e.status === "failed");
      core.nav.openActivity(stuck.length ? { entries: stuck, label: "the messages that were not delivered" } : undefined);
    }} />;
}

export function ArchiveToolSheet() {
  const core = useCore();
  const { sessions, activeRepo, visibleRepos, backends, launch } = core.world;
  const liveIds = useMemo(() => liveConversationIds(sessions), [sessions]);
  // Opened from a search hit: that conversation's repo, straight in the reader.
  const jump = useStore(archiveOpen);
  // Repo-scoped, because a conversation log lives under its directory. Opens
  // on the repo in context; the picker inside covers the rest.
  const start = jump?.repoId ?? archiveStartRepo(activeRepo?.id ?? null, visibleRepos.map((r) => r.id));
  const close = () => core.nav.close("archive");
  if (!start) return (
    <div className="sheet">
      <SheetHead title={"Archive"} onClose={close} />
      <Empty>No repo in context — open a session first.</Empty>
    </div>
  );
  // Every row on a list was written by THAT list's backend — claude's jsonl
  // archive, or another backend whose facts include `conversations`. So each
  // resume launches the backend that wrote the row, explicitly, whatever the
  // launcher's current default is: resuming one backend's conversation under
  // another binary is not a resume, it is a new session with someone else's
  // id on the command line. Claude's list says so only where a second backend
  // exists (`showBackendPicker`); every other list always says whose it is.
  const claudeLaunch: LaunchOpts = core.launch.wire({ ...launch, backend: undefined });
  // A model, effort or permission mode picked for the launcher's DEFAULT
  // backend is not carried onto another one's binary: the resumed backend
  // starts on its own defaults unless it already is the default.
  const launchFor = (bid: string): LaunchOpts => bid === "claude" ? claudeLaunch
    : core.launch.wire(launch.backend === bid ? { ...launch } : { ...launch, backend: bid, model: undefined, effort: undefined, permissionMode: undefined });
  const tabs: ArchiveBackendTab[] = archiveBackends(backends).map((t) => t.id === "claude"
    ? { ...t, ...(showBackendPicker(backends)
      ? { note: `Every conversation here is one ${t.label} wrote, so resuming or forking one starts ${t.label} — not whichever backend new sessions currently default to.` }
      : {}) }
    : { ...t, note: archiveBackendHint(t.label) });
  return <ArchiveSheet key={jump?.row.id ?? ""} repos={visibleRepos} initialRepoId={start} initialReading={jump?.row}
    liveIds={liveIds}
    archiveBackends={tabs}
    onResume={(cwd, title, cid, bid) => { close(); core.launch.openCwd(cwd, title, true, "continue", launchFor(bid), cid); }}
    // The same durable create, one flag different: `--resume <id>
    // --fork-session` mints a new conversation and leaves the original file
    // untouched, so this is additive — nothing in the archive changes.
    // Claude's only: the sheet draws fork on claude's list alone.
    onFork={(cwd, title, cid) => { close(); core.launch.openCwd(cwd, title, true, "fork", claudeLaunch, cid); }}
    onOpenLive={(cid) => { const s = liveSessionFor(sessions, cid); if (s) core.nav.attach(s); }}
    showToast={core.say.toast}
    onClose={close} />;
}
