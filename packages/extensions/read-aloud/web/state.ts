/** The ids of the player's and the help's screens, and the way to each. The voice's is `voice/state.ts`'s. */
import { core, createStore, featureSheetId } from "@waterplane/sdk";

/** Not persisted: after a reload nothing is being read. */
export const PLAYER_SHEET = featureSheetId("read-aloud", "player");

export function openPlayer(): void { core().nav.open(PLAYER_SHEET); }
export function closePlayer(): void { core().nav.close(PLAYER_SHEET); }

/** Not persisted: it is one tap away from both screens that lead to it. */
export const HELP_SHEET = featureSheetId("read-aloud", "help");

/** Was the help opened on the voice screen? Its way there is then back: a second copy, once closed, would clear
 *  what the one underneath holds. */
export const helpOverVoice = createStore(false);
export function openHelp(overVoice: boolean): void { helpOverVoice.set(overVoice); core().nav.open(HELP_SHEET); }
/** The voice screen is gone, so a help screen further down the way back is not over it. */
export function helpLeftVoice(): void { helpOverVoice.set(false); }
export function closeHelp(): void { core().nav.close(HELP_SHEET); }
