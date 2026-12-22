/** The star question's verbs. The star itself is given on GitHub, by the person: this only opens the page. */
import type { SentCommand } from "@waterplane/shared";
import { core, isDemo, openExternal } from "../../sdk";
import { onSettingsChange } from "../../settings";
import { LS, lsGet, lsSet, lsSetJson } from "../../storage";
import { STAR_URL, countSend, isOwnPrompt } from "./logic";
import { asked, use } from "./store";

/** Rows already counted: `sent.new` names a row again when its verdict is corrected. */
const counted = new Set<string>();

/** `sent.new`: count the person's own prompts until there are enough. */
export function onSent(entry: SentCommand): void {
  if (isDemo() || asked.get() || counted.has(entry.id) || !isOwnPrompt(entry)) return;
  const next = countSend(use.get(), Date.now());
  if (next === use.get()) return;
  counted.add(entry.id);
  use.set(next);
  lsSetJson(LS.starUse, next);
}

/** Answered on another device: this one does not ask either. */
export function bootStarAsk(): () => void {
  return onSettingsChange(() => asked.set(lsGet(LS.starAsked) === "1"), [LS.starAsked]);
}

function retire(): void {
  asked.set(true);
  lsSet(LS.starAsked, "1");
}

/** Open the GitHub page. A page that did not open leaves the question standing. */
export function openStar(): void {
  const c = core();
  c.say.track("action:star.open");
  if (openExternal(STAR_URL)) retire();
  else c.say.toast(`Could not open the page here: ${STAR_URL.replace("https://", "")}`);
}

export function declineStar(): void {
  const c = core();
  c.say.track("action:star.no");
  retire();
  c.say.toast("It will not ask again. The link stays in Settings › Phone and offline.");
}
