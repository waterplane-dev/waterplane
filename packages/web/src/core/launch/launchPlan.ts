/**
 * **The launch core's decisions, pure.** What `useLaunch` asks of the world
 * (the toasts, the confirm, the queue, the sheets) stays there; what it
 * DECIDES from values it hands in lives here, so the rules that would run a
 * prompt twice, lose it, or start the wrong binary can be pinned by
 * `launchPlan.test.mjs`. No React, no storage, no toast.
 */
import { isWorkspaceTarget, type BackendInfo, type LaunchOpts, type RepoTarget, type SessionInfo } from "@waterplane/shared";
import { backendUnavailable, capReason, isShellBackend, shouldAskLaunch, startableInstead, type BackendList } from "../../backendCaps.ts";

/** How long a reset's confirm waits for the worktree's drift before it opens
 *  without that line (`resetFileDrift`). */
export const DIRTY_PEEK_MS = 1200;

/** What `askLaunchFirst` does with a tap, before any sheet is drawn:
 *  `refuse` (a backend the host says cannot start now: said, nothing queued),
 *  `ask` (the launch-ask sheet), or `proceed` — with `hosted` true when the
 *  hosted-model gate still has to look at the launch (a resume SKIPS it: the
 *  acknowledgement is about the FIRST hosted launch). */
export type LaunchVerdict =
  | { do: "refuse"; why: string }
  | { do: "ask" }
  | { do: "proceed"; hosted: boolean };

export function launchVerdict(
  backends: BackendInfo[] | null,
  launchAsk: boolean,
  opts: { resume?: boolean; override?: boolean; launch?: LaunchOpts },
): LaunchVerdict {
  const dead = backendUnavailable(backends, opts.launch?.backend);
  // When another agent CAN start here (claude not installed, copilot is), the ask is
  // opened even with the launch ask off: it names the backends that can, one tap each. Never
  // for a resume: a claude conversation does not reopen under another program.
  const offerInstead = !!dead && !opts.resume && startableInstead(backends, opts.launch?.backend).length > 0;
  const asks = shouldAskLaunch(launchAsk, !!opts.resume, !!opts.override);
  if (dead && !offerInstead && !asks) return { do: "refuse", why: dead };
  if (offerInstead || asks) return { do: "ask" };
  return { do: "proceed", hosted: !opts.resume };
}

/** A shell has no conversation: "resume" of a shell row is a FRESH shell in
 *  the same folder, never `--continue`. Returns the resume triple to use. */
export function resumeForShell<M, I>(isShell: boolean, resume: boolean, mode: M | undefined, id: I | undefined): { resume: boolean; mode: M | undefined; id: I | undefined } {
  return isShell ? { resume: false, mode: undefined, id: undefined } : { resume, mode, id };
}

/** The flags THIS session ran with — what a fork or a relaunch carries, never
 *  the launcher's current defaults. */
export function ownLaunch(cur: Pick<SessionInfo, "model" | "effort" | "permissionMode" | "remoteControlled" | "backend">): LaunchOpts {
  return { model: cur.model, effort: cur.effort, permissionMode: cur.permissionMode, remoteControlled: cur.remoteControlled, backend: cur.backend };
}

/** The reset confirm's drift line, or null when there is nothing to say (no
 *  answer, a clean tree, no files). */
export function driftLine(st: { clean?: boolean; files: readonly unknown[] } | null | undefined): string | null {
  const n = st?.files.length ?? 0;
  if (!st || st.clean || n === 0) return null;
  return `The worktree has ${n} uncommitted change${n === 1 ? "" : "s"} — those edits stay exactly as they are, but the reopened session won't remember making them.`;
}

export interface ForkReq { mode: "fork" | "reset"; n: number }

/** The reset confirm's lines, in order. */
export function resetLines(n: number, turnActive: boolean | undefined, drift: string | null): string[] {
  return [
    `This session reopens holding the conversation up to just before turn #${n}. #${n} and everything after it are left behind.`,
    ...(turnActive ? ["A turn is running right now — it will be interrupted."] : []),
    "Nothing is deleted: the later turns stay on disk under this conversation and stay listed in the archive. Deleting one is a separate act.",
    "No file in the repo is touched — only the conversation is rewound.",
    ...(drift ? [drift] : []),
  ];
}

/** A fork is a different conversation and needs a name that says where it came
 *  from; a reset IS this conversation, rewound, so it keeps its title. */
export function forkTitle(req: ForkReq, curTitle: string): string {
  return req.mode === "fork" ? `${curTitle} (before #${req.n})` : curTitle;
}
export function forkQueueLabel(req: ForkReq, curTitle: string): string {
  return req.mode === "fork" ? `fork ${curTitle} before #${req.n}` : `reset ${curTitle} to before #${req.n}`;
}
export function forkToast(req: ForkReq, offline: boolean): string {
  return offline
    ? "not sent yet — the link dropped; it runs when it is back"
    : req.mode === "fork"
      ? `forking before #${req.n} — a new session opens here`
      : `resetting to before #${req.n}…`;
}

/** A relaunch's resume pair: the SAME conversation by id when one is known;
 *  with none, a clean start (`--continue` would land in somebody else's). */
export function relaunchResume(rid: string | undefined | null): { resumeMode?: "continue"; resumeSessionId?: string } {
  return rid ? { resumeMode: "continue" as const, resumeSessionId: rid } : {};
}

/** The prompt that rides inside a relaunch: trimmed, or undefined when blank. */
export function relaunchPrompt(prompt: string | undefined): string | undefined {
  return prompt?.trim() || undefined;
}

/** A prompt chain: blanks dropped, the first rides in the create, the rest wait
 *  in its lane. */
export function splitChain(prompts: readonly string[]): { list: string[]; first: string | undefined; rest: string[] } {
  const list = prompts.map((p) => p.trim()).filter(Boolean);
  const [first, ...rest] = list;
  return { list, first, rest };
}

/** What a started chain says. */
export function chainToast(offline: boolean, total: number, more: number): string {
  const many = more > 0;
  return offline
    ? many ? `not sent yet — the session opens and runs ${total} prompts when the link is back` : "not sent yet — the session opens and runs this when the link is back"
    : many ? `starting… ${more} more after it` : "starting…";
}

/** The `budget` a re-entered start carries: the ask's answer wins (`null` is
 *  "asked, and none"); a launch that was never asked keeps the caller's. */
export function answeredBudget<B>(asked: B | null | undefined, callers: B | undefined): B | undefined {
  return asked === undefined ? callers : asked ?? undefined;
}

/** The sentence a reopen row says for itself before it is tapped (`useLaunch`'s `reopenCant`), or null. `resumeId` is the id the
 *  row could resume exactly (`resumeIdOf`): a row that has one is an exact reopen and has nothing to warn about. */
export function reopenCantWords(backends: BackendList, r: { launch?: LaunchOpts; unadopted?: string }, resumeId: string | undefined): string | null {
  // A still-running pane the host could not take back (its backend's plugin is not running) says so, in the host's own sentence, first.
  if (r.unadopted) return r.unadopted;
  if (isShellBackend(backends, r.launch?.backend)) return null; // a fresh shell, nothing approximate about it
  if (resumeId) return null;
  return capReason(backends, r.launch?.backend, "resumePick") ?? null;
}

/** The stored launch opts with `patch` applied; empty selections are dropped so a launch falls back to Claude Code's defaults. */
export function mergeLaunch(l: LaunchOpts, patch: Partial<LaunchOpts>): LaunchOpts {
  const n: LaunchOpts = { ...l, ...patch };
  (Object.keys(n) as (keyof LaunchOpts)[]).forEach((k) => { if (!n[k]) delete n[k]; });
  return n;
}

/**
 * The workspace a fresh start at `cwd` must ask a topic of, or null (R-workspaces-004: every start
 * in a workspace gets its own topic folder, whichever door it came through). Null for a start that
 * is not fresh (`skip`: a resume or a companion), a shell, a launch that already names its topic, and
 * a folder that is not a workspace's own root (a topic folder or a repo).
 */
export function workspaceToAsk(repos: readonly RepoTarget[], cwd: string, launch: LaunchOpts, skip: boolean, isShell: boolean): RepoTarget | null {
  if (skip || isShell || launch.topic !== undefined) return null;
  return repos.find((r) => isWorkspaceTarget(r) && r.worktreePath === cwd) ?? null;
}
