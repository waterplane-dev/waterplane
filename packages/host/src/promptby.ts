/**
 * WHO WROTE a prompt the history quotes (`PromptAuthor`, plugin API 2.19): the vault's release card may
 * say "you asked" only for words the person sent (R-vault-204).
 *
 * The answer is kept beside the history, in MEMORY only, keyed by the entry object itself. `history/<id>.json`
 * and `intents.json` are files any process of this user can write, so an author read back from disk would be
 * that process's word. After a restart every older prompt is unknown, which is the safe direction.
 *
 * Absent = unknown, and unknown is never the person. A road that says nothing here stays unknown.
 * Pure state, no I/O: the proof that a socket is the person's device is `personlink.ts`.
 * The roads: docs/notes/plugins.md, "Who wrote the last prompt".
 */
import { createHash } from "node:crypto";
import { isAgentPosted, isProposed, scheduleIdFromOrigin, type HistoryEntry, type PromptAuthor } from "@waterplane/shared";

/** An author that may become known a moment later: the socket proof is asynchronous and a delivery never waits for it. */
export interface AuthorRef { readonly by: PromptAuthor | undefined }

export const BY_AGENT: AuthorRef = Object.freeze({ by: "agent" as const });

const byEntry = new WeakMap<HistoryEntry, AuthorRef>();

/** Remember who wrote a history entry. No ref: unknown, nothing is kept. */
export function noteAuthor(entry: HistoryEntry, ref: AuthorRef | undefined): void {
  if (ref) byEntry.set(entry, ref);
}

/** Who wrote this entry, or undefined for unknown. */
export function authorOf(entry: HistoryEntry | undefined): PromptAuthor | undefined {
  return entry ? byEntry.get(entry)?.by : undefined;
}

// ── Work stored now and typed later ─────────────────────────────────────────

/** Rows remembered at once; the oldest goes first and reads as unknown. */
export const POSTED_MAX = 1000;
const digest = (text: string): string => createHash("sha256").update(text.trim()).digest("hex");

/** Intent id → the exact texts a proven device put on it. Digests: the words live in the store, not here. */
const posted = new Map<string, Map<string, AuthorRef>>();

/** The person put these words on a stored row (a post, a schedule, a fan-out, a rescue). */
export function notePosted(id: string, texts: readonly (string | undefined)[], ref: AuthorRef | undefined): void {
  if (!ref) return;
  const row = posted.get(id) ?? new Map<string, AuthorRef>();
  for (const t of texts) if (t?.trim()) row.set(digest(t), ref);
  if (!row.size) return;
  posted.delete(id);
  posted.set(id, row);
  while (posted.size > POSTED_MAX) posted.delete(posted.keys().next().value!);
}

/**
 * The person saved an edit. Only a row whose OLD words were theirs stays theirs: an editor sends the
 * whole text back, so one changed letter in an agent's item would otherwise make it the person's.
 */
export function noteEdited(id: string, before: readonly string[], after: readonly (string | undefined)[], ref: AuthorRef | undefined): void {
  const row = posted.get(id);
  if (before.length && before.every((t) => row?.get(digest(t))?.by === "person")) notePosted(id, after, ref);
}

/** A stored row's prompts; none for a build or an assessment. */
export function promptSteps(p: { kind?: string; steps?: readonly string[] } | null | undefined): readonly string[] {
  return p?.kind === "prompt" && Array.isArray(p.steps) ? p.steps.filter((t) => typeof t === "string") : [];
}

/** What the lookup reads of an intent. */
type PostedRow = { id: string; origin?: string; groupId?: string };

/**
 * Who wrote the words a stored row is typing now. An agent's row (or a script's proposal) is the agent's
 * whoever fired it. The person's are "earlier", and only while the text is exactly what their device sent: looked up on the row, its
 * fan-out run (a scheduled sweep's run is `<rule>@<ms>`) and the schedule that made it.
 */
export function authorOfRow(i: PostedRow, text: string): AuthorRef {
  if (isAgentPosted(i) || isProposed(i)) return BY_AGENT;
  const d = digest(text);
  const ids = [i.id, i.groupId, i.groupId?.replace(/@\d+$/, ""), scheduleIdFromOrigin(i.origin)];
  // Looked up when it is read: a row can start in the same tick that stores it, before its route notes the words.
  return { get by() { return ids.some((id) => id && posted.get(id)?.get(d)?.by === "person") ? "person-earlier" as const : undefined; } };
}
