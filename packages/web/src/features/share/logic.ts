/**
 * The share sheet's pure half: what a share holds, and which sessions it may
 * go to.
 */
import type { RepoTarget } from "@waterplane/shared";

/**
 * Is `active` the session a share just asked to open at `root`? Exactly that folder, or — for a
 * WORKSPACE, whose new session starts in the topic folder the person names (R-workspaces-004) —
 * a folder inside it.
 */
export function startedAt(root: string, isWorkspace: boolean, active: string): boolean {
  return active === root || (isWorkspace && active.startsWith(root.endsWith("/") ? root : `${root}/`));
}

/** "2 pictures · 1 file · text" — what a share holds, by the routing it will
 *  get (pictures go through the annotator, everything else straight up). */
export function shareSummary(s: { files: readonly { type: string; name: string }[]; text: string }): string {
  const pics = sharePictures(s);
  const rest = s.files.length - pics;
  const parts: string[] = [];
  if (pics) parts.push(`${pics} picture${pics === 1 ? "" : "s"}`);
  if (rest) parts.push(`${rest} file${rest === 1 ? "" : "s"}`);
  if (s.text) parts.push("text");
  return parts.join(" · ") || "nothing";
}
/** How many of a share's files are pictures (the annotator's kind). */
export function sharePictures(s: { files: readonly { type: string; name: string }[] }): number {
  return s.files.filter((f) => isPictureLike(f)).length;
}
const isPictureLike = (f: { type: string; name: string }) =>
  f.type ? f.type.startsWith("image/") && f.type !== "image/svg+xml" : /\.(png|jpe?g|gif|webp|heic|bmp)$/i.test(f.name);

/** The sessions a share may go to besides the one on screen: live ones only,
 *  the on-screen one left out (it has its own row), in the listing's order. */
export function shareOtherSessions<S extends { id: string; running: boolean }>(sessions: readonly S[], activeId: string | null | undefined): S[] {
  return sessions.filter((s) => s.running && s.id !== activeId);
}

const bare = (dir: string): string => (dir.length > 1 && dir.endsWith("/") ? dir.slice(0, -1) : dir);
/** Where a handed-over prompt would run: a repo of the list, or (`repo` null) a folder beside the listed ones. */
export interface HandedFolder { cwd: string; repo: RepoTarget | null }
/**
 * The folder another app named, looked up in the list. In a listed repo it is that repo. Beside one, in the same folder as the
 * repos are, it may be a new folder the list does not show; the sheet then names it in full. Anywhere else on the desktop: null.
 */
export function folderFor(raw: string, repos: readonly RepoTarget[]): HandedFolder | null {
  const cwd = bare(raw);
  // One that cannot be read off the screen as it is (a control character, one that turns the writing round) is no folder.
  if (!cwd.startsWith("/") || /[\p{Cc}\p{Cf}]/u.test(cwd) || cwd.split("/").some((x) => x === "." || x === "..")) return null;
  const inside = (root: string): boolean => cwd === root || cwd.startsWith(`${root}/`);
  const rootOf = (r: RepoTarget): string => bare(r.worktreePath);
  const repo = repos.filter((r) => inside(rootOf(r))).sort((a, b) => b.worktreePath.length - a.worktreePath.length)[0];
  if (repo) return { cwd: repo.worktreePath, repo };
  const beside = repos.some((r) => { const up = rootOf(r).split("/").slice(0, -1).join("/"); return r.isPrimary && up !== "" && inside(up); });
  return beside ? { cwd, repo: null } : null;
}
