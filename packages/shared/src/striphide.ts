/**
 * Where the session screen's "new N" strip (web `features/images` `NewImagesStrip`)
 * is switched off, and the one predicate both the strip and the arrival
 * handler ask. Its X offers four answers: clear what is there (nothing
 * remembered), this session, this repo, everywhere.
 *
 * A repo is named by `stripRepoKey` (its folder name, with the twin-telling
 * `where` when two clones share one), so every worktree of it is covered and
 * the Settings note can print the key as it is.
 *
 * The repo and everywhere answers are one SYNCED setting (`LS.newStripHide`):
 * a decision about what the person wants to see follows them to their other
 * phone. The session answer is per device and dies with the session's id, so
 * it is a short capped list (`LS.newStripSessOff`), never synced.
 * Settings › Look and feel › "new files strip: show again" reads and resets both.
 */

export type StripHide = { all: boolean; repos: string[] };
export const STRIP_SHOWN: StripHide = { all: false, repos: [] };

/** Session ids kept: a session lives days, not hundreds of opens. */
export const SESS_OFF_CAP = 100;

/** How a repo is named in `repos`: every worktree of a clone shares it. */
export function stripRepoKey(r: { repoName: string; where?: string }): string {
  return r.where ? `${r.where}${r.repoName}` : r.repoName;
}

/** A stored value of any shape back to a `StripHide`; junk reads as shown. */
export function cleanStripHide(raw: unknown): StripHide {
  if (!raw || typeof raw !== "object") return STRIP_SHOWN;
  const r = raw as { all?: unknown; repos?: unknown };
  const repos = Array.isArray(r.repos) ? [...new Set(r.repos.filter((x): x is string => typeof x === "string" && x !== ""))] : [];
  return { all: r.all === true, repos };
}

export function cleanSessOff(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string" && x !== "").slice(-SESS_OFF_CAP) : [];
}

/** THE predicate: no strip (and no collecting) for this session. */
export function stripHidden(hide: StripHide, sessOff: readonly string[], sessionId: string, repoKey: string | undefined): boolean {
  return hide.all || (!!repoKey && hide.repos.includes(repoKey)) || sessOff.includes(sessionId);
}

export function withRepoHidden(hide: StripHide, repoKey: string): StripHide {
  return hide.repos.includes(repoKey) ? hide : { ...hide, repos: [...hide.repos, repoKey] };
}

export function withSessOff(list: readonly string[], sessionId: string): string[] {
  return list.includes(sessionId) ? [...list] : [...list, sessionId].slice(-SESS_OFF_CAP);
}

/** Anything switched off at all — the Settings row's reset is offered only then. */
export function anyStripHidden(hide: StripHide, sessOff: readonly string[]): boolean {
  return hide.all || hide.repos.length > 0 || sessOff.length > 0;
}

/** The Settings row's note: what is off, in words. */
export function stripHideNote(hide: StripHide, sessOff: readonly string[]): string {
  if (hide.all) return "Hidden in every session of every repo. Files a turn makes are still in Images & documents.";
  const parts: string[] = [];
  if (hide.repos.length) parts.push(`hidden in ${hide.repos.join(", ")}`);
  if (sessOff.length) parts.push(`hidden in ${sessOff.length} session${sessOff.length > 1 ? "s" : ""} on this phone`);
  if (!parts.length) return "";
  const s = parts.join("; ");
  return `${s[0]?.toUpperCase()}${s.slice(1)}. Files a turn makes are still in Images & documents.`;
}

export type StripHideScope = "clear" | "session" | "repo" | "all";

/** The receipt for each answer — the three that remember name the way back. */
export function stripHideToast(scope: StripHideScope, repoName: string): string {
  const back = "Settings › Look and feel › new files strip shows it again";
  if (scope === "clear") return "cleared — files from the next turns still show here";
  if (scope === "session") return `new files hidden for this session — ${back}`;
  if (scope === "repo") return `new files hidden in every ${repoName} session — ${back}`;
  return `new files hidden everywhere — ${back}`;
}
