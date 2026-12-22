/**
 * When the one question "is this worth a GitHub star?" is due. Pure: `logic.test.mjs`.
 *
 * It waits for real use, because only then does the person have an answer: enough prompts of their
 * own, over enough days. It is asked once and never again, whatever the answer.
 */
import { BRAND, localDaysBetween, type SentCommand } from "@waterplane/shared";

export const STAR_URL = `https://github.com/${BRAND.githubOrg}/${BRAND.slug}`;

/** Prompts the person sent themselves before the question may come. */
export const STAR_SENDS = 20;
/** Calendar days between the first of those prompts and the question. */
export const STAR_DAYS = 7;

/** What this device has seen of the person's use: when it began, and how many prompts (stops at `STAR_SENDS`). */
export interface StarUse { since: number; sends: number }
export const NO_USE: StarUse = { since: 0, sends: 0 };

/** The stored reading; anything unreadable starts the count again, which only asks later. */
export function parseUse(raw: unknown): StarUse {
  const u = raw as Partial<StarUse> | null;
  if (!u || typeof u !== "object") return NO_USE;
  const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
  return ok(u.since) && ok(u.sends) ? { since: u.since, sends: Math.min(Math.floor(u.sends), STAR_SENDS) } : NO_USE;
}

/** A prompt the person typed and sent. Automation, key presses and a send that failed are not use. */
export function isOwnPrompt(e: Pick<SentCommand, "actor" | "source" | "kind" | "result">): boolean {
  return e.actor === "user" && e.source === "compose" && e.kind === "prompt" && e.result !== "failed" && e.result !== "retry";
}

/** One more prompt. The same object back when there is nothing left to count, so nothing is written. */
export function countSend(u: StarUse, now: number): StarUse {
  if (u.sends >= STAR_SENDS) return u;
  return { since: u.since || now, sends: u.sends + 1 };
}

/** Is the question due? `busy`: another one-time card already stands on the launcher. */
export function starDue(f: { use: StarUse; asked: boolean; demo: boolean; busy: boolean; now: number }): boolean {
  if (f.asked || f.demo || f.busy) return false;
  return f.use.sends >= STAR_SENDS && localDaysBetween(f.use.since, f.now) >= STAR_DAYS;
}
