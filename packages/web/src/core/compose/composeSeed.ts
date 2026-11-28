/**
 * **Adding words to a session's draft** — the pure half of `useCompose.ts`'s
 * `seedDraft`: given the draft as it stands, what the seed writes. An APPEND
 * either way (`local/no-draft-clobber`): the result always starts with every
 * word already there.
 *
 * The hook reads `cur` (the box when the session is on screen, else its
 * stored draft), applies the plan, and owns the side effects (leaving CLI
 * mode, letting go of a held key) that run BEFORE the plan, repeat or not.
 */

/** What to write. `insert` = the on-screen box takes it through `insertCompose`
 *  (a functional update over the box's latest state); `set` = this whole text,
 *  into the box or the stored draft; `null` = nothing (the same words twice). */
export type SeedWrite = { kind: "insert" } | { kind: "set"; text: string } | null;

/**
 * `ownLine`: joined to words already there by a newline, not a space — a
 * command for a shell (`lineToShell`) glued onto a half-typed one is a
 * different command.
 */
export function seedPlan(
  cur: string, text: string, opts: { ownLine?: boolean; onScreen: boolean },
): { already: boolean; joined: boolean; write: SeedWrite } {
  // The same words twice (a second tap on the same button) are one copy, not two.
  const already = text.trim() !== "" && cur.includes(text.trim());
  const joined = cur.trim() !== "";
  if (already) return { already, joined, write: null };
  if (opts.ownLine) return { already, joined, write: { kind: "set", text: joined ? `${cur.replace(/\s+$/, "")}\n${text}` : text } };
  if (opts.onScreen) return { already, joined, write: { kind: "insert" } };
  return { already, joined, write: { kind: "set", text: cur ? `${cur}${cur.endsWith(" ") ? "" : " "}${text}` : text } };
}
