import type { PluginCallResult } from "./manifest.js";

/**
 * What an in-repo extension may read of the work on this desktop, and two things it may ask for (plugin API 2.26).
 * IN-REPO EXTENSIONS ONLY: an external plugin's call THROWS a sentence. All of it reads; nothing here types into a
 * session, answers a box or changes a repo.
 */

/** One finished turn: what was asked and the agent's final words. */
export interface PluginWorkTurn {
  /** The CONVERSATION's id (Claude Code's own, its log's name), not a live session's: `lastAnswer` does not take it. */
  readonly sessionId: string;
  /** When the turn's last words were written. */
  readonly at: number;
  /** What opened the turn, without system reminders. Words a person added while it worked follow after a blank line.
   *  Empty when the log does not say any more. */
  readonly ask: string;
  /** False: a background task or another agent opened it. True also for a prompt the daemon typed for an agent
   *  (a posted follow-up): the log cannot tell those apart. */
  readonly byPerson: boolean;
  /** The text after the turn's last tool call. */
  readonly answer: string;
}
export interface PluginWorkCommit { readonly sha: string; readonly at: number; readonly subject: string; readonly body: string }
/** A decision record or plan written or changed in the span (`docs/decisions`, `docs/adr`, `docs/architecture`). */
export interface PluginWorkNote { readonly path: string; readonly text: string }
/** One conversation with a finished turn in the span, for a way back to it (since 2.27). */
export interface PluginWorkConversation {
  /** As `PluginWorkTurn.sessionId`. */
  readonly id: string;
  /** The session's tab name where this desktop still knows one, else its first prompt in one line. Empty: neither. */
  readonly title: string;
  /** The checkout whose archive has it (`RepoTarget.worktreePath`); null when it ran in a subfolder or in a worktree
   *  removed since, which no archive lists. */
  readonly dir: string | null;
}
export interface PluginRepoWork {
  readonly repoId: string;
  readonly name: string;
  readonly dir: string;
  /** Oldest first, worktrees of the repo included. */
  readonly turns: readonly PluginWorkTurn[];
  /** The conversations of `turns`, each once, in the order they first come up. */
  readonly conversations: readonly PluginWorkConversation[];
  /** Newest first, merges left out. */
  readonly commits: readonly PluginWorkCommit[];
  readonly notes: readonly PluginWorkNote[];
}

/** What a live session is doing, for something that lists sessions away from the screen. */
export interface PluginSessionNow {
  readonly id: string;
  readonly title: string;
  /** The checkout it runs in, a worktree's own path for a worktree (`cwd` everywhere else). */
  readonly repoDir: string;
  readonly repoName: string;
  /** `asks`: a box is open, or its last turn ended on a question (`box` null: a question in prose, or a box this host
   *  cannot read). `done`: it waits for the next prompt. `working` also while the desktop holds it and will carry it on by
   *  itself (a limit's reset, a retry, a sign-in). */
  readonly state: "working" | "asks" | "done";
  /** When it came to that state, as far as known. */
  readonly since: number | null;
  /** The open choice box. `fingerprint` is what a `session.input` frame names in `expectPrompt`. `personOnly`: a permission,
   *  a plan or a trust question, or one core's answer gate would refuse. */
  readonly box: { readonly question: string; readonly options: readonly { readonly index: number; readonly label: string }[]; readonly fingerprint: string; readonly multi: boolean; readonly personOnly: boolean } | null;
}

/** The newest finished turn of a session, block by block, as the reader has it. */
export interface PluginLastAnswer {
  readonly turnId: string;
  readonly at: number;
  readonly ask: string;
  readonly blocks: readonly ({ readonly type: "text"; readonly text: string } | { readonly type: "other" })[];
}

/** A long piece of writing by a careful model. The caller tells the person who writes and what it costs BEFORE it asks. */
export interface PluginWriteRequest {
  readonly system: string;
  /** Up to `PLUGIN_WRITE_MAX_INPUT` characters. */
  readonly prompt: string;
  readonly writer: "best" | "cheaper";
  readonly signal?: AbortSignal;
  /** Since 2.28. An answer a person is waiting for: called with the whole text so far each time more of it was written. The
   *  call still resolves with the finished text. Such calls are counted apart from the others: one at a time, 40 an hour,
   *  a minute and a half at most. A failed call may have handed over words before it failed. */
  readonly onText?: (soFar: string) => void;
}
export const PLUGIN_WRITE_MAX_INPUT = 600_000;
export const PLUGIN_WRITE_MAX_OUTPUT = 80_000;
/** `usd`: list price as the CLI reported it, null when it did not. */
export type PluginWriteAnswer = { readonly ok: true; readonly text: string; readonly ms: number; readonly model: string; readonly usd: number | null } | { readonly ok: false; readonly why: string };

export interface PluginWorkApi {
  /** Finished turns, commits and decision records per project since `from`. Only projects with any. `repoIds`: a worktree's
   *  id names its project too. A general-purpose folder comes with its turns only. Bounded: it never blocks the daemon's
   *  loop for long (seconds of waiting are normal), and a log it cannot read is skipped. */
  recentWork(q: { from: number; to?: number; repoIds?: readonly string[] }): Promise<PluginRepoWork[]>;
  /** The live sessions, shells and companions left out. Those that ask first, then done, then working; newest first. */
  sessionsNow(): PluginSessionNow[];
  /** Null: no such session, or it has not finished a turn yet. */
  lastAnswer(sessionId: string): Promise<PluginLastAnswer | null>;
  /** One toolless model call for a long text (several minutes at most). One at a time per plugin, 6 an hour (with `onText`: see there). Refused in a
   *  sentence, never thrown: a halted desktop, a limit, too long, a timeout. Metered as the plugin. */
  write(req: PluginWriteRequest): Promise<PluginWriteAnswer>;
  /** Who `write` asks, for the words said before a paid tap. `model`: the name the CLI is given (`opus`). `goes`: a whole
   *  sentence saying where the words go. */
  writerInfo(writer: "best" | "cheaper"): { readonly model: string; readonly goes: string } | { readonly why: string };
  /** Call a method of another in-repo extension on this desktop. No device stands behind it. Up to 10 minutes; the answer
   *  is JSON of at most 512 KB, as for a phone. */
  callPlugin(pluginId: string, method: string, args: unknown): Promise<PluginCallResult>;
}
