/**
 * "Open this archived conversation in the reader" — asked by one feature (session search's
 * archived hit), answered by another (the archive sheet in `features/tools`). Features never
 * import each other, so the ask lives here: a one-slot store the archive sheet reads on open and
 * clears on leave, the same lifetime as the tools feature's strip focuses.
 */
import type { ArchivedConversation } from "@waterplane/shared";
// By file, not by `./sdk`, which lends `conversationWay` to extensions.
import { core } from "./core/api.ts";
import { doorTo, type ConversationDoor, type ConversationRef } from "./sdk/conversationDoor.ts";
import { createStore } from "./sdk/store.ts";

export const archiveOpen = createStore<{ repoId: string; row: ArchivedConversation } | undefined>(undefined);

/** Open the archive on one conversation, straight in its read-only reader. */
export function openArchivedConversation(repoId: string, row: ArchivedConversation): void {
  const c = core();
  c.say.track("overlay:archive");
  archiveOpen.set({ repoId, row });
  c.nav.open("archive");
}

/** The way back to one conversation: the session that holds it now, in the reader, else the archive's. Null = this phone lists
 *  neither: say that in words. Ask again at the tap, for sessions close. */
export function conversationWay(c: ConversationRef): ConversationDoor | null {
  const { world, nav } = core(), to = doorTo(c, { sessions: world.sessions, repos: world.visibleRepos });
  if (!to) return null;
  return "session" in to ? { live: true, open: () => nav.openReader(to.session, false) }
    : { live: false, open: () => openArchivedConversation(to.repoId, { id: c.id, cwd: to.dir, title: c.title, mtime: c.at, size: 0 }) };
}
