/**
 * A text that came with a repo (`shellShare.ts` `Handover`): another app of this phone hands over a prompt and says where it is
 * meant for. The send sheet opens with the words in it and that repo chosen, so one tap sends it. Nothing is sent from here.
 *
 * Any app can do this. So the repo is looked up in this app's own list, the sheet says that the words are another app's, and
 * words that stand in the send sheet already are not put aside unasked. What cannot be placed is asked about as every share is.
 */
import type { RepoTarget } from "@waterplane/shared";
import type { Handover, SharedItems } from "../../shellShare";
import { core, otherDesktopAt } from "../../sdk";
import { SEND_DRAFT } from "../../sendIntent";
import { folderFor, type HandedFolder } from "./logic";

export const FROM_APP = "From another app on this phone. Read it before you send it.";
export const FROM_APP_FOLDER = (dir: string): string => `From another app on this phone, for a folder that is not one of your repos: ${dir}. Read it before you send it.`;
export const OTHER_DESKTOP = (name: string): string => `That prompt is for ${name}. Switch to that desktop, then tap again in the other app.`;
export const NOT_IN_LIST = "That repo is not on this desktop. Pick where the text goes.";
export const KEEP_ASK = { title: "Put your unsent words aside?", confirmLabel: "Put them aside", cancelLabel: "Keep them", tone: "info" as const,
  lines: ["Another app hands over a prompt, and the send sheet still holds words. They are kept as a held item in the backlog, or on the pad."] };
export const KEPT = "Your words stay in the send sheet. To take the prompt, tap again in the other app.";

/** For a first list after a cold start, and for a second reading of one that is there. */
const WAIT_MS = 15_000, AGAIN_MS = 4_000, POLL_MS = 150;

/** The repo list as this app has it, and once more read from the desktop when the folder is not in it: it may be a minute old. */
async function find(cwd: string): Promise<HandedFolder | null> {
  let until = Date.now() + WAIT_MS, readAt = 0;
  for (;;) {
    const w = core().world, f = folderFor(cwd, w.repos);
    if (f?.repo || (readAt && w.reposAt > readAt) || Date.now() >= until) return f;
    if (w.reposAt > 0 && !readAt) { readAt = w.reposAt; until = Date.now() + AGAIN_MS; w.refreshRepos(); }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

/** `ask` = the share sheet, where the person picks. */
export async function takeHandover(s: SharedItems, h: Handover, ask: (s: SharedItems) => void): Promise<void> {
  const c = core(), away = otherDesktopAt(h.at);
  if (away) { c.say.toast(OTHER_DESKTOP(away)); return; }
  const f = await find(h.cwd);
  if (!f) { core().say.toast(NOT_IN_LIST); ask({ files: [], text: s.text }); return; }
  // "\f" is what parts the prompts of a chain (`openSend`): another app hands over one.
  const text = s.text.replaceAll("\f", "\n"), there = core().compose.loadSheetDraft(SEND_DRAFT);
  if (there.trim() && there !== text && !(await core().say.confirm(KEEP_ASK))) { core().say.toast(KEPT); return; }
  core().say.track("overlay:share.handover");
  const repo: RepoTarget | null = f.repo;
  core().nav.openSend({
    prompts: [text],
    // Of the way it starts only "plan" is taken over: no other app picks a mode that asks less.
    target: { kind: "repo", cwd: f.cwd, ...(h.plan ? { launch: { permissionMode: "plan" as const } } : {}) },
    cwdHint: f.cwd, ...(repo ? { repoId: repo.id } : {}),
    origin: repo ? FROM_APP : FROM_APP_FOLDER(f.cwd), settle: true,
  });
}
