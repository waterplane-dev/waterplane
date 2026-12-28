/**
 * The way back to ONE conversation, for a screen that tells about it (a podcast's chapter): the session that holds it now, else
 * the archive's reader under the checkout it ran in. Pure, so a row can say which of the two a tap opens, or that neither is there.
 */
import type { RepoTarget, SessionInfo } from "@waterplane/shared";

type Holds = Pick<SessionInfo, "claudeSessionId" | "backendSessionId">;

/** The live session holding one conversation, by claude's id or a plugin backend's own. */
export function liveSessionFor<S extends Holds>(sessions: readonly S[], conversationId: string): S | undefined {
  return sessions.find((s) => s.claudeSessionId === conversationId || s.backendSessionId === conversationId);
}

/** `dir`: the checkout it ran in, null when no archive lists it. */
export interface ConversationRef { readonly id: string; readonly dir: string | null; readonly title: string; /** When it was last active, as far as known. */ readonly at: number }
/** `live`: a session on this desktop holds it. */
export interface ConversationDoor { readonly live: boolean; open(): void }

export function doorTo<S extends Holds>(c: ConversationRef, world: { sessions: readonly S[]; repos: readonly Pick<RepoTarget, "id" | "worktreePath">[] }):
  { readonly session: S } | { readonly repoId: string; readonly dir: string } | null {
  const session = liveSessionFor(world.sessions, c.id);
  if (session) return { session };
  const repo = c.dir === null ? undefined : world.repos.find((r) => r.worktreePath === c.dir);
  return repo ? { repoId: repo.id, dir: repo.worktreePath } : null;
}
