/**
 * What the Downloads screen lists, and the words of its top row. Pure (`sectionsLogic.test.mjs`).
 */
import { isApkRow } from "@waterplane/shared";

export interface SectionRecord {
  state: string;
  evicted?: boolean;
  /** Set when the bytes were cleared BECAUSE the app is installed. */
  cleanedAt?: number;
  pkg?: string;
  item: { name: string; mime?: string; mtime?: number; ts?: number };
}

export interface Sections<R> {
  /** Queued, downloading, paused or failed. An APK is here like any other file while it comes. */
  coming: R[];
  /** Finished files whose bytes this phone holds, newest first. */
  files: R[];
  /** Finished once, bytes cleared since: not "on this phone", and a tap fetches it again. */
  cleared: R[];
  /** Finished apps the apps' own screen lists: not drawn on Downloads at all. */
  inApps: R[];
}

/**
 * THE split: every section's count, rows and "delete all" read this one answer, so they cannot disagree.
 * `hasApps`: a screen for this phone's apps exists (`AppsLine`). Without it an APK is an ordinary file,
 * and so is one whose app could not be read (no `pkg`).
 */
export function splitDownloads<R extends SectionRecord>(records: readonly R[], hasApps: boolean): Sections<R> {
  const out: Sections<R> = { coming: [], files: [], cleared: [], inApps: [] };
  for (const r of records) {
    if (r.state !== "done") out.coming.push(r);
    // Its bytes went after the install: the app's page has it. Gone without one, no other list would show it.
    else if (hasApps && r.pkg && isApkRow(r.item) && (!r.evicted || r.cleanedAt)) out.inApps.push(r);
    else if (r.evicted) out.cleared.push(r);
    else out.files.push(r);
  }
  const made = (r: R) => r.item.mtime || r.item.ts || 0;
  out.files.sort((a, b) => made(b) - made(a));
  return out;
}

export interface RuleRepo {
  worktreePath: string;
  repoName: string;
  branch: string;
  isPrimary: boolean;
}

/** The repos that get a switch: primary checkouts, plus the one the page was opened for, which comes first. */
export function ruleRepos<R extends RuleRepo>(repos: readonly R[], rulesFor?: string): R[] {
  const first = repos.filter((r) => r.worktreePath === rulesFor);
  return [...first, ...repos.filter((r) => r.isPrimary && r.worktreePath !== rulesFor)];
}

/** A worktree is told apart from its repo by its branch. */
export const ruleRepoName = (r: RuleRepo): string => (r.isPrimary ? r.repoName : `${r.repoName} · ${r.branch}`);

/** How many listed repos have their file rule on; null while any rule is still unread (never a guess). */
export function reposOn(repos: readonly RuleRepo[], configs: ReadonlyMap<string, { enabled: boolean }>): number | null {
  if (!repos.length) return null;
  let n = 0;
  for (const r of repos) {
    const c = configs.get(r.worktreePath);
    if (!c) return null;
    if (c.enabled) n++;
  }
  return n;
}

/** The state on the "What comes by itself" row. A part that is not known is left out. */
export function byItselfWords(o: { auto: boolean; hasApps: boolean; on: number | null }): string {
  if (!o.auto) return "off";
  const parts: string[] = [];
  if (o.hasApps) parts.push("your apps");
  if (o.on !== null && !(o.on === 0 && o.hasApps)) {
    parts.push(o.on === 0 ? "no repos" : o.on === 1 ? "1 repo" : `${o.on} repos`);
  }
  return parts.join(", ") || "on";
}
