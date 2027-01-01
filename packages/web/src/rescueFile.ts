/**
 * **Where words the app rescued by itself go: the backlog of their repo, marked.**
 *
 * Every AUTOMATIC rescue (a draft stranded under a pending id that never opened,
 * a sheet draft about to be seeded over, a dictation whose box was gone) becomes a
 * row in THAT REPO's backlog, marked `rescued` with a one-line reason, waiting
 * for a tap (`hold`, never `autoFire`) and counted on the launcher's repo row.
 *
 * The pure half lives here so `node --test` states each rule:
 *   • the repo is the rescue's own `cwd`, else the active / last-visited
 *     session's, else the workspace (`fallbackCwd`): the folder for work that
 *     belongs to no repo;
 *   • with none of them, or no filer bound yet, or a filer that REFUSES (`null`),
 *     nothing took the words: `kept`, with the reason. The caller leaves its
 *     source (the draft, the clip) exactly where it is, says so, and tries again.
 *     The prompt pad used to be the fallback and is gone (R-queue-031);
 *   • the row goes through `queueBacklog`'s existing `mode: "backlog"` entry
 *     (durable, ackId, rides the send queue offline). No new send path.
 */
import { RESCUE_REFUSED, RESCUE_WHY, type RepoTarget, type Rescued, type RescueRefusal } from "@waterplane/shared";

export { RESCUE_WHY };

/** What the filer takes: the existing `queueBacklog` options, narrowed to what a rescue sets. */
export interface RescueFiling {
  text: string;
  repoDir: string;
  steps?: string[];
  /** Always set, always with `hold`: a rescued row is never started by the auto switch. */
  hold: true;
  rescued: Rescued;
}

/** `queueBacklog`'s answer: `false` online, `true` offline (durable either way), `null` refused. */
export type RescueFiler = (f: RescueFiling) => boolean | null;

/** Moves one waiting prompt to a repo's backlog as a rescued row, or answers false: it may be on its way (`verbs.ts` `retargetQueued`). */
export type Reaim = (ackId: string, to: { sessionId: string; cwd: string; mode: "backlog"; rescued: Rescued }) => boolean;
export const rescueQueue: { reaim: Reaim | null } = { reaim: null };

export type RescueRoute =
  | { to: "backlog"; cwd: string }
  | { to: "nowhere"; because: "no-repo" | "no-filer" };

/** The workspace among the repos this phone knows: the first one, as the host takes it. */
export const workspaceAmong = (repos: readonly Pick<RepoTarget, "kind" | "worktreePath">[]): string | null =>
  repos.find((r) => r.kind === "workspace")?.worktreePath ?? null;

/** The decision alone: which repo, or none and why. */
export function rescueRoute(p: { cwd?: string | null; fallbackCwd?: string | null; canFile: boolean }): RescueRoute {
  const cwd = p.cwd || p.fallbackCwd || "";
  if (!cwd) return { to: "nowhere", because: "no-repo" };
  if (!p.canFile) return { to: "nowhere", because: "no-filer" };
  return { to: "backlog", cwd };
}

export type RescueOutcome =
  | { where: "backlog"; cwd: string; offline: boolean }
  | { where: "kept"; because: RescueRefusal; refusal: string };

export interface RescueDeps {
  file: RescueFiler | null;
  fallbackCwd: () => string | null | undefined;
}

/**
 * Rescue `text` (the chain split: `steps` are the rest). Returns where the words
 * ended up; on `kept` NOTHING took them — the caller keeps the source (draft,
 * clip) exactly where it is.
 */
export function rescueWords(
  deps: RescueDeps,
  p: { text: string; steps?: string[]; cwd?: string | null; why: string },
  now: number = Date.now(),
): RescueOutcome {
  const route = rescueRoute({ cwd: p.cwd, fallbackCwd: deps.fallbackCwd(), canFile: !!deps.file });
  const kept = (because: RescueRefusal): RescueOutcome => ({ where: "kept", because, refusal: RESCUE_REFUSED[because] });
  if (route.to === "nowhere") return kept(route.because);
  const offline = deps.file!({
    text: p.text,
    repoDir: route.cwd,
    // `steps[0]` repeats `text` (`deliverChain`; keeps an older desktop running turn one).
    ...(p.steps?.length ? { steps: [p.text, ...p.steps] } : {}),
    hold: true,
    rescued: { why: p.why, at: now },
  });
  if (offline === null) return kept("refused");
  return { where: "backlog", cwd: route.cwd, offline };
}
