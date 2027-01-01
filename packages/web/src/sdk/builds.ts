/**
 * A repo's build buttons, for an extension's web half (`@waterplane/sdk`): what ran, and running one.
 * The buttons, their files and their sheet stay `features/build`'s, and neither `sdk/` nor an extension
 * may import a feature (`local/feature-boundary`) — so that feature hands its runs and its verbs to the
 * slot here at boot (`setBuildSource`, `automationSlot.ts`'s shape). Empty (an app without the feature) ⇒
 * no runs, and `run` answers null. A build that asks for something first has a form: open it, never run it.
 */
import type { BuildRun, RepoTarget } from "@waterplane/shared";
import { createStore, useStore, type Store } from "./store.ts";

export interface BuildSource {
  /** Every run this phone knows, any repo, newest first per repo. */
  runs: Store<BuildRun[]>;
  /** Ask the desktop for a repo's buttons and runs (a read: nothing is toasted). */
  ask(repoDir: string): void;
  /** Run one button, durably; the tracked ackId (`fires.ts` says what became of it). Silent: the caller's screen shows it. */
  run(repoDir: string, buildId: string): string;
  /** The Build sheet on that repo, on one run where it is named. */
  open(repo: RepoTarget, run?: string): void;
}

const slot = createStore<BuildSource | null>(null);
const none = createStore<BuildRun[]>([]);

/** `features/build` only, at its boot: the first one to hand itself over holds the slot until it lets go, so nothing else can
 *  answer for the build buttons. */
export function setBuildSource(src: BuildSource | null): void {
  if (src && slot.get()) return;
  slot.set(src);
}

/** The runs, read reactively. */
export function useBuildRuns(): BuildRun[] { return useStore(useStore(slot)?.runs ?? none); }

export const repoBuilds = {
  runs: (): BuildRun[] => slot.get()?.runs.get() ?? [],
  /** Called on every change of a run, heard from before the feature's own boot too; returns the unsubscribe. */
  watch(fn: () => void): () => void {
    let off = slot.get()?.runs.subscribe(fn);
    const offSlot = slot.subscribe(() => { off?.(); off = slot.get()?.runs.subscribe(fn); fn(); });
    return () => { offSlot(); off?.(); };
  },
  ask: (repoDir: string): void => { slot.get()?.ask(repoDir); },
  /** The tracked ackId, or null where this app has no build buttons. */
  run: (repoDir: string, buildId: string): string | null => slot.get()?.run(repoDir, buildId) ?? null,
  open: (repo: RepoTarget, run?: string): void => { slot.get()?.open(repo, run); },
};
