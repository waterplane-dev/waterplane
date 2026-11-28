/**
 * The draft maps' pure half — the per-session compose drafts and the sheet drafts are both a
 * `Record<key, text>` in localStorage (`outbox.ts` reads and writes them; this only computes the
 * next value). No React, no storage.
 */

/**
 * The map with `key` set to `text`, or the key removed when `text` is empty.
 *
 * A copy, never the caller's object; key order is the original's (an existing key keeps its place,
 * a new one goes last), so the stored JSON is the same bytes a set/delete in place produced. There
 * is no cap: a cap here once deleted the oldest unsent draft without a word.
 */
export function withDraft(all: Readonly<Record<string, string>>, key: string, text: string): Record<string, string> {
  const next = { ...all };
  if (text) next[key] = text;
  else delete next[key];
  return next;
}

/**
 * Append `ref` to a draft's FIRST step, leaving the rest of the chain alone.
 *
 * \f separates the chain, so a second or third step written before an image was
 * attached has to survive the round trip through the annotator. It lives beside
 * the store that defines that separator rather than at the two call sites that
 * used to each re-split it. A space is put between the step and `ref` unless the
 * step already ends in whitespace; an empty step becomes `ref`.
 */
export function appendFirstStep(draft: string, ref: string): string {
  const parts = draft.split("\f");
  const head = parts[0] ?? "";
  parts[0] = head ? `${head}${/\s$/.test(head) ? "" : " "}${ref}` : ref;
  return parts.join("\f");
}
