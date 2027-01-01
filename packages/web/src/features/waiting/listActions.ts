/** What the list and its bands send or open themselves; everything about one item is `actions.ts`. */
import { BL_OFFLINE } from "../../backlogFilter";
import { markSent } from "../../kit";
import { core } from "../../sdk";
import { LS, lsDel } from "../../storage";

export const autoKey = (on: boolean): string => `waiting:auto:${on}`;
/** The switch every item that starts by itself hangs on. Its button says "switching…" until the desktop's list does. */
export function switchAuto(on: boolean): void {
  core().say.track(`action:waiting.auto.${on ? "on" : "off"}`);
  const sent = core().conn.liveSend({ t: "backlog.setAuto", enabled: on }, on ? "Items start by themselves again." : "Switched off. Items wait for your tap.", BL_OFFLINE);
  if (sent) markSent(autoKey(on), 8_000);
}

/** For new messages of this phone to a repo where another session is at work. */
export function switchOnePerRepo(on: boolean): void {
  core().say.track("action:waiting.onePerRepo");
  core().queue.serial.set(on);
}

/** The Send sheet for something new: this repo's, else the one in use, to start when its repo is free. */
export function newItem(repo: string | null, words?: string): void {
  const { activeRepo, visibleRepos, repoForCwd } = core().world;
  const r = (repo ? repoForCwd(repo) : null) ?? activeRepo ?? visibleRepos[0];
  const cwd = repo ?? r?.worktreePath;
  core().say.track("action:waiting.new");
  core().nav.openSend({
    ...(words ? { prompts: [words] } : {}), ...(cwd ? { target: { kind: "repo", cwd } as const, cwdHint: cwd } : {}),
    when: { kind: "idle" }, repoId: r?.id ?? null, origin: words ? "Kept from before" : "Adding to the backlog",
  });
}

/** The words the old add field was left with. Gone only by a tap: sent on, or thrown away. */
export const dropKeptWords = (): void => lsDel(LS.backlogDraft);
