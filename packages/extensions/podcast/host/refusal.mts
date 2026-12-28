/**
 * A sentence for the person, thrown. Everything this extension means to say is a `Refusal`; any other error is an
 * accident whose text may name a path or quote its input, so only its errno is ever repeated.
 */
export class Refusal extends Error {}
/** No turn, commit or record in the time asked for: said to a person who asked, and no news to a daily episode. */
export class NothingHappened extends Refusal {}

export function sentenceOf(e: unknown): string {
  if (e instanceof Refusal) return e.message;
  const code = (e as NodeJS.ErrnoException | null)?.code;
  if (code === "ENOSPC") return "The disk of this desktop is full. Free some space and try again.";
  return `Something on this desktop got in the way${typeof code === "string" && /^[A-Z0-9_]{2,40}$/.test(code) ? ` (${code})` : ""}. Try again.`;
}
