/**
 * A send sheet that another app opened stands under a finger that was on its way to something else. So its Send does nothing for the first moment: a tap that
 * lands then was not meant for it, and the words are another app's.
 */
import type { SendSeed } from "../../sendIntent";

export const SETTLE_MS = 700;
const shownAt = new WeakMap<SendSeed, number>();
/** The sheet is on the screen with this seed. */
export const noteShown = (seed: SendSeed, now = Date.now()): void => { if (seed.settle && !shownAt.has(seed)) shownAt.set(seed, now); };
export const settling = (seed: SendSeed, now = Date.now()): boolean => { const at = shownAt.get(seed); return at !== undefined && now - at < SETTLE_MS; };
