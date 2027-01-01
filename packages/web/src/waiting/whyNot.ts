/**
 * The desktop's failure sentences in a few plain words. They are its own strings (`host/src`), so this
 * matches on their stable part; one nobody mapped is shown as it came, cut, never replaced by a guess.
 */
const CUT = 70;

const WHY: readonly (readonly [RegExp, string])[] = [
  [/not confirmed on screen/i, "may have run already, look in its session"],
  [/Return was swallowed/i, "typed in, but never sent"],
  [/never became ready/i, "its session never got ready for it"],
  [/no turn-end/i, "started, then no sign of life for an hour"],
  [/session exited before/i, "its session ended before it was done"],
  [/build failed \(exit (?:code )?(-?\d+)\)/i, "the build failed"],
  [/build failed/i, "the build failed"],
  [/the host restarted while/i, "the desktop restarted in the middle of it"],
  [/^missed — .*since the item it waited for/i, "its turn passed while the desktop was busy"],
  [/^missed\b/i, "its time passed while the desktop was busy"],
  [/that instant has passed/i, "its time had already passed"],
  [/never arrived/i, "its files never arrived"],
  [/waited for is gone/i, "the item it waited for is gone"],
  [/the item it waited for failed/i, "the item it waited for failed"],
  [/the item it waited for was called off/i, "the item it waited for was called off"],
  [/waiting on each other in a circle/i, "it waited for an item that waits for it"],
  [/is a repeating rule/i, "it waited for something that repeats"],
  [/none of those repos is still there/i, "its repos are gone"],
];

/** One line of text, cut at a word when there is one near the end. */
export function cut(text: string, max = CUT): string {
  const one = text.replace(/\s+/g, " ").trim();
  if (one.length <= max) return one;
  const head = one.slice(0, max - 1);
  const sp = head.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? head.slice(0, sp) : head).replace(/[\s,;:—-]$/, "")}…`;
}

export function whyNot(detail: string | null | undefined): string {
  const text = (detail ?? "").trim();
  if (!text) return "it failed, and nothing says why";
  for (const [re, words] of WHY) if (re.test(text)) return words;
  return cut(text).replace(/\.$/, "");
}

/** Did the desktop say itself that the words may have run although it failed? */
export const failedMayHaveRun = (detail: string | null | undefined): boolean => /not confirmed on screen/i.test(detail ?? "");
/** The words sit in that session's box, one Return away: a second copy would land under the first. */
export const failedUnsent = (detail: string | null | undefined): boolean => /Return was swallowed/i.test(detail ?? "");
/** R-automation-079: settled past the reap ceiling with background work never seen to end (`intents/watch.ts`). */
export const endNotSeen = (detail: string | null | undefined): boolean => /settled without seeing that work finish/i.test(detail ?? "");
/** R-intent-local-001: why a local model holds it (`localslot.ts`, `localSlotWaitText`). Null: nobody said which. */
const LOCAL: readonly (readonly [RegExp, string])[] = [
  [/ local sessions? (is|are) working/i, "another local session works"],
  [/— loading .+ on Ollama/i, "the local model is loading"],
  [/Ollama is not reachable/i, "Ollama cannot be reached"],
  [/is not on this desktop's Ollama/i, "the local model is missing"],
];
export const localWhy = (detail: string | null | undefined): string | null => LOCAL.find(([re]) => re.test(detail ?? ""))?.[1] ?? null;
/** The send queue's own "nobody answered" (`sendPlan.ts`): no reason of the desktop's. */
export const saidNothing = (reason: string): boolean => /hasn't answered yet/i.test(reason);
