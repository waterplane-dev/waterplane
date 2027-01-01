/**
 * The one reading of waiting work for the whole phone app: the screen, the start page and the composer's badge all
 * read this, so no two of them can disagree. Worked out once per change, however many read it (`dataLogic.ts`).
 */
import { branchLabel, repoLabel, repoShown } from "@waterplane/shared";
import { baseName } from "../../format";
import { syncSnapshot } from "../../link";
import { loadHiddenRepos } from "../../localState";
import type { OutboxEntry } from "../../outbox";
import { peerJobs } from "../../peersSlot";
import { core, useCore, useQueueEntries, useStore, type CoreApi } from "../../sdk";
import { useNow } from "../../useNow";
import { confirmedDone, filed, type WaitingItem, type WaitingList } from "../../waiting";
import { queueWords } from "../../waitingWork";
import { TICK_MS, intentsNow, sharedList } from "./dataLogic";
import { keptIntents, pace } from "./store";

/** A repo as it is printed, and the name its colour hangs on. */
export function repoNameOf(cwd: string): string { const r = core().world.repoForCwd(cwd); return r ? repoShown(r) : baseName(cwd); }
/** What tells one checkout of a repo from another: its branch, else its folder. */
export function repoMark(cwd: string): string | undefined { const r = core().world.repoForCwd(cwd); return !r ? undefined : (branchLabel(r) ?? (r.isPrimary ? undefined : baseName(cwd))); }
export function repoHueName(cwd: string): string { const r = core().world.repoForCwd(cwd); return r ? repoLabel(r) : baseName(cwd); }

/** Do items start by themselves? This phone's own default is off, so until the desktop has said, it is not known: null. */
export function autoNow(c: CoreApi = core()): boolean | null {
  return syncSnapshot().syncedAt != null || c.world.backlog.length ? c.world.backlogAuto : null;
}

/** Is anything known of the desktop's work, from now or from the last time? */
export const heardNow = (c: CoreApi = core()): boolean => syncSnapshot().syncedAt != null || c.world.intents.length > 0 || !!keptIntents.get()?.length;

/** Before that, in place of "gone" or "nothing": what is not here may only not have come yet. */
export const UNKNOWN = "Not known until the desktop answers.";
export const READING = "Reading the list from the desktop…";

/** Did the person hide this repo on the start page? */
export const hidesRepo = (cwd: string, c: CoreApi = core()): boolean => { const ids = loadHiddenRepos(); return ids.size > 0 && c.world.repos.some((r) => r.worktreePath === cwd && ids.has(r.id)); };

const read = sharedList();

function listNow(c: CoreApi, outbox: readonly OutboxEntry[]): WaitingList {
  const w = c.world;
  const sync = syncSnapshot();
  return read({
    now: Date.now(), online: c.conn.status === "open",
    outbox, blocked: c.queue.blocked, gone: c.queue.goneLanes(),
    intents: intentsNow(w.intents, keptIntents.get(), sync.syncedAt != null), sessions: w.sessions, backlog: w.backlog, repos: w.repos,
    auto: autoNow(c),
    dismissed: filed.get(), confirmedDone: confirmedDone.get(), pace: pace.get(), peerJobs: peerJobs.get(),
    budgetUntil: w.budget?.verdict.resumeAt ?? null, cwdVisible: w.cwdVisible, cwdHidden: (cwd) => hidesRepo(cwd, c),
    deps: { ...queueWords, repoName: repoNameOf },
  });
}

/** For a component: re-draws when the list changes. */
export function useWaiting(): WaitingList {
  const c = useCore();
  const outbox = useQueueEntries();
  useStore(filed); useStore(confirmedDone); useStore(pace); useStore(peerJobs); useStore(keptIntents);
  useNow(TICK_MS);
  return listNow(c, outbox);
}

/** For a handler outside React: the list as it is now. */
export function waitingNow(): WaitingList { const c = core(); return listNow(c, c.queue.entries); }

/** By key or by id; null when it is gone. */
export function findItem(keyOrId: string): WaitingItem | null {
  const w = waitingNow();
  return [...w.items, ...w.unsent, ...w.aside].find((i) => i.key === keyOrId || i.id === keyOrId) ?? null;
}
