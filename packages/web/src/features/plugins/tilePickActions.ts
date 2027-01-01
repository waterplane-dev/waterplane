/**
 * Selecting pictures in the enlarged tile and handing them to the annotator (R-plugins-071). The ONE writer of
 * `picks`. One selection for every tile: a watch and a phone can go into one hand-over. The bytes are copied
 * at the tap, so a picture that ages out of the history (or the next live reading) cannot take it away. In memory
 * only; nothing leaves the phone until the person sends it from the annotator.
 */
import { core } from "../../sdk";
import { allPlugins, enlargedAt, picking, picks, type TilePick } from "./store";
import { closeTile } from "./tileActions";
import { historyBlob } from "./tileHistoryActions";
import { tileRepoPath } from "./tileLogic";
import { PICKS_MAX, pickAbout, pickCaption, pickFacts, pickFileName, pickKey, pickTime, type ShownPicture } from "./tilePicksLogic";

const reading = (key: string): boolean => picking.get().includes(key);
const startReading = (key: string): void => picking.set([...picking.get(), key]);
const doneReading = (key: string): void => picking.set(picking.get().filter((k) => k !== key));

/** The bytes of a `data:` URL (the live picture is one). */
function dataBlob(src: string): Blob | null {
  const m = /^data:(image\/(?:png|jpeg));base64,(.*)$/s.exec(src);
  if (!m) return null;
  try { return new Blob([Uint8Array.from(atob(m[2]!), (c) => c.charCodeAt(0))], { type: m[1] }); } catch { return null; }
}

async function readPick(tileId: string, title: string, p: ShownPicture): Promise<TilePick | null> {
  const b = p.kind === "past" ? await historyBlob(tileId, p.entry.id) : dataBlob(p.src) ?? { error: "it could not be read." };
  if (!(b instanceof Blob)) { core().say.toast(`Could not take that picture: ${b.error}`); return null; }
  const at = pickTime(p);
  const file = new File([b], pickFileName(title, at, b.type), { type: b.type });
  return { key: pickKey(tileId, p), file, facts: pickFacts(title, p), caption: pickCaption(p), app: pickAbout(p)?.app ?? null, at, url: URL.createObjectURL(file) };
}

/** Select the picture on screen, or take it out again. */
export async function togglePick(tileId: string, title: string, p: ShownPicture): Promise<void> {
  const key = pickKey(tileId, p);
  if (picks.get().some((x) => x.key === key)) { dropPick(key); return; }
  if (reading(key)) return;
  if (picks.get().length + picking.get().length >= PICKS_MAX) {
    core().say.toast(`${PICKS_MAX} pictures are the most at once: annotate them, or take one out`);
    return;
  }
  startReading(key);
  try {
    const got = await readPick(tileId, title, p);
    if (got) picks.set([...picks.get(), got]);
  } finally { doneReading(key); }
}

export function dropPick(key: string): void {
  const gone = picks.get().find((x) => x.key === key);
  if (!gone) return;
  URL.revokeObjectURL(gone.url);
  picks.set(picks.get().filter((x) => x.key !== key));
}

export function clearPicks(): void {
  for (const p of picks.get()) URL.revokeObjectURL(p.url);
  picks.set([]);
}

/** Once the screen change just asked for has landed: opening a sheet while the close's history pop is still on its way loses the sheet. */
function afterPop(fn: () => void): void {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    window.removeEventListener("popstate", run);
    setTimeout(fn, 0);
  };
  window.addEventListener("popstate", run);
  setTimeout(run, 500);
}

/**
 * To the annotator: the selected pictures, or with none selected the one on screen. Several take the route of every
 * multi-image pick (one combined picture, or each in turn). The result lands in the box of the session on screen
 * when the tile was opened there (or on the card of that session's repo); else in the Send sheet aimed at the
 * card's repo, where the person picks who gets it.
 */
export async function annotatePicks(tileId: string, title: string, shown: ShownPicture | null): Promise<void> {
  const c = core();
  const { active, activeRepo, repos } = c.world;
  const at = enlargedAt.get();
  const inSession = !!active && !!activeRepo && (at === null || tileRepoPath(repos, activeRepo) === at);
  // From a view of the start page there is no card: aimed at the repo the tile is on for, else the first, and changed in the Send sheet.
  const on = at === null ? allPlugins.get()?.find((p) => p.manifest.id === tileId)?.tile?.repos ?? [] : [at];
  const repo = inSession ? activeRepo : repos.find((r) => on.includes(r.worktreePath)) ?? (at === null ? repos[0] : undefined);
  if (!repo) { c.say.toast("No known repo to send these to: open the tile from a repo's card or a session"); return; }
  let list = picks.get();
  if (!list.length && shown) {
    const key = pickKey(tileId, shown);
    if (reading(key)) return;
    startReading(key);
    try {
      const one = await readPick(tileId, title, shown);
      if (!one) return;
      URL.revokeObjectURL(one.url);
      list = [one];
    } finally { doneReading(key); }
  }
  if (!list.length) return;
  const files = list.map((p) => p.file), facts = list.map((p) => p.facts);
  c.say.track("action:tile.annotate");
  clearPicks();
  if (inSession) {
    closeTile();
    afterPop(() => core().files.attachFiles(files, repo.id, { facts }));
    return;
  }
  // The tile stays under the Send sheet, so Back returns to it. The sheet's own entry has to land before the
  // annotator covers it, or closing the annotator has no Send sheet to return to.
  c.nav.openSend({ target: { kind: "repo", cwd: repo.worktreePath }, cwdHint: repo.worktreePath, repoId: repo.id, origin: `From ${title}` });
  setTimeout(() => core().files.annotate(repo, files, "send", facts), 50);
}
