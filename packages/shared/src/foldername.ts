/**
 * "A name is a folder name, not a path" — the ONE rule behind a workspace's folder names, said the
 * same way by the host (which enforces it) and the phone (which may check before it asks).
 *
 * It applies to a name that becomes or already IS a folder under a parent: an existing topic named
 * in "Make it a repo", and the new repo's name. Words a person TYPES to start a topic are not names:
 * the host slugs them (`workspacetopic.ts` `topicSlug`), which can never produce a separator, so
 * "TCP/IP basics" is an ordinary launch and the containment guard stays on the slugged result.
 */

/** Longest folder name accepted. */
export const FOLDER_NAME_MAX = 80;

/** What the name is for, so the sentence names it. */
export type FolderNameNoun = "topic" | "repo name";

/** Why `name` may not be a direct folder name, or null. Pure: no filesystem, no clock. */
export function folderNameRefusal(name: string, noun: FolderNameNoun = "repo name"): string | null {
  const n = name.trim();
  if (!n) return noun === "topic" ? "A topic needs a name." : "The repo needs a name.";
  if (n.length > FOLDER_NAME_MAX) return "That name is too long.";
  if (/[/\\\0:]/.test(n) || n === "." || n.includes("..")) return `A ${noun} is a folder name, not a path.`;
  if (n.startsWith(".")) return `A ${noun} cannot start with a dot.`;
  return null;
}
