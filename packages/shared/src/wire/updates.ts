/**
 * The updates view's DTOs: waterplane itself plus plugins from the waterplane org.
 * Mirrors `UpdateInfo` (wire/repo.ts) for naming. Every optional field absent means the
 * host did not say — never a guess. Nothing here applies itself: a check is a read.
 */

import type { PluginMaturityLevel } from "../pluginmaturity.js";

export type SelfUpdateMode = "tarball" | "npm" | "checkout" | "unknown";

/** What a plugin is installed as. `local` = put there by hand: shown, never updated by the manager. */
export interface InstalledPlugin {
  id: string;
  version: string;
  source: "manager" | "local";
  /** The tag or branch the manager cloned. Absent on `local`. */
  ref?: string;
  commit?: string;
  dir: string;
}

export interface CatalogLatest {
  kind: "tag" | "branch";
  ref: string;
  commit?: string;
  /** Release notes, display-only. */
  notes?: string;
}

export interface CatalogEntry {
  /** `owner/name` on GitHub. */
  repo: string;
  url: string;
  name: string;
  description: string;
  maturity: PluginMaturityLevel;
  /** null = nothing installable was found; see `problems`. */
  latest: CatalogLatest | null;
  installed: InstalledPlugin | null;
  /**
   * True only when `url` is on github.com under the `BRAND.githubOrg` org (judged by URL host plus
   * org, never by the `repo` label). "from waterplane-dev" is shown only when this is true.
   */
  fromOrg: boolean;
  /** Refusals in words: no manifest, has dependencies, apiVersion too new, id clash. */
  problems: string[];
  /** Installed by the manager, and `latest` has not waited long enough here (`UpdatesStatus.wait`): not an update yet. */
  waiting?: UpdateWaiting;
}

/** The one length the switch offers: how many days a new version waits on a desktop that waits. */
export const UPDATE_WAIT_DAYS = 7;

/**
 * A newer version this desktop holds back because it has not known it for `UpdatesStatus.wait.days`
 * days. The days count from when THIS desktop first saw exactly that version (`host/updates/wait.ts`),
 * never from a date the release or a commit gives itself. A person can take it anyway: the apply then
 * names `id` back (`UpdatesTarget`'s `early`).
 */
export interface UpdateWaiting {
  /** Exactly what an early install takes: the version, or the commit for a checkout or a plugin. Absent = the last check did not say, so there is nothing to name back yet. */
  id?: string;
  /** The same in words: "0.1.50", "3 new commits on origin/main", "v1.2.0". */
  latest: string;
  /** When this desktop first saw it (ms). Absent = known from an older check, so its days have not started. */
  seenAt?: number;
  /** When it stops waiting (ms). Absent with `seenAt`. */
  readyAt?: number;
  /** When an older one that waits too is offered (ms), if that is before `readyAt`. */
  nextAt?: number;
}

export interface SelfUpdateInfo {
  mode: SelfUpdateMode;
  current: string;
  latest?: string;
  notes?: string;
  /**
   * True when the update button can run: a tarball install (the signed updater), an npm install
   * (`npm i -g` of the shown version) or a git checkout (fast-forward, `npm ci`, build). False = no
   * button, and `why` says so.
   */
  canApply: boolean;
  /** The command the button runs (npm/checkout), shown so a person can run it by hand instead. */
  command?: string;
  /** A checkout only: the folder `command` runs in (the phone's "in shell" button `cd`s there first). */
  dir?: string;
  /** Why there is no button, in words (only when `canApply` is false). */
  why?: string;
  /** What the npm/checkout button does NOT do that the tarball updater does (no signature check, no roll back). */
  caveat?: string;
  /**
   * A checkout only: commits on `upstream` not in HEAD, as of the last check; absent = not read. On a
   * desktop that waits, only the ones that have waited long enough; the rest are `waiting`.
   */
  behind?: number;
  /** A checkout only: the branch it follows, e.g. `origin/main`. */
  upstream?: string;
  /** The version a roll-back would return to. */
  rollbackTo?: string;
  /** When the state snapshot a roll-back puts back was taken (ms epoch); absent = no snapshot. */
  rollbackStateAt?: number;
  /** Receipt of the last apply/rollback, verbatim, kept across a restart. */
  lastResult?: { ok: boolean; message: string; at: number };
  /** A newer version than the one offered here, held back by `UpdatesStatus.wait`. `latest` is then the newest that has waited. */
  waiting?: UpdateWaiting;
}

export interface UpdatesStatus {
  self: SelfUpdateInfo;
  catalog: CatalogEntry[];
  /** ms since epoch of the last check; absent = never checked. */
  checkedAt?: number;
  /** The last check's failure as a sentence. */
  error?: string;
  autoCheck: boolean;
  /** ms since epoch before which "check now" answers from the cache (10 min after an ok check, 30 s after a failed one); absent = a check is allowed now. */
  nextCheckAt?: number;
  /** The last apply (install, update, self, restart), verbatim; absent = none yet. */
  lastApply?: UpdatesLastApply;
  /** How many days a new version waits here before it is offered; 0 = no wait. Absent = an older host, which cannot wait. */
  wait?: { days: number };
}

export type UpdatesTarget =
  /** `early` = the `UpdateWaiting.id` the person was shown: take exactly that one before its days are over. */
  | { kind: "self"; early?: string }
  | { kind: "self-rollback" }
  | { kind: "plugin-install"; repo?: string; url?: string; /** The commit the phone displayed; the install is refused when the clone is a different one. */ commit?: string }
  | { kind: "plugin-update"; id: string; early?: string }
  /** Restart this desktop's host (after a plugin update). Refused in words when nothing would start it again. */
  | { kind: "restart" };

/**
 * What an apply leaves to do.
 *  - `restarting`: the host is restarting ITSELF now (self update, self rollback, the restart target);
 *    the link drops and comes back.
 *  - `offer`: a plugin update that needs a restart the host can do on request (`{kind:"restart"}`).
 *  - `manual`: a person must restart the desktop (nothing supervises it).
 *  - `none`: nothing to restart.
 */
export type UpdatesRestart = "restarting" | "offer" | "manual" | "none";

/** The last apply of any kind, kept across a dropped link and a restart: what a reconnecting phone reads. */
export interface UpdatesLastApply {
  target: UpdatesTarget;
  ok: boolean;
  message: string;
  restart: UpdatesRestart;
  at: number;
}

/** One row of the updates view that counts as "an update". */
export type UpdateDue =
  | { kind: "self"; current: string; latest: string }
  | { kind: "plugin"; id: string; repo: string; from: string | undefined; to: string };

function ver(s: string | undefined): number[] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(s ?? "");
  return m ? [+m[1]!, +m[2]!, +m[3]!] : null;
}

/** True only when `b` is known to be newer than `a`; unparseable versions are never "newer". */
export function newerVersion(a: string, b: string): boolean {
  const x = ver(a), y = ver(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i]! > x[i]!;
  return false;
}

/** "7 days", "1 day". */
export const waitDays = (days: number): string => `${days} day${days === 1 ? "" : "s"}`;

/** "3 new commits on origin/main": what stands where a version would for a checkout. "newer" = beyond the ones already on offer. */
export function checkoutLatestWords(behind: number, upstream: string | undefined, word: "new" | "newer" = "new"): string {
  return `${behind} ${word} commit${behind === 1 ? "" : "s"}${upstream ? ` on ${upstream}` : ""}`;
}

/**
 * THE bucketing function: which rows count as "an update". The count on the control and the list it
 * opens both come from this, never two copies of the edge.
 *  - self: `latest` newer than `current` AND (the button can apply it OR a command is given); a
 *    checkout instead when its last check saw commits on its upstream (`behind` > 0);
 *  - plugin: manager-installed only (`local` is managed by the person), with a newer tag, or a
 *    branch whose head commit is known on both sides and differs.
 * A version that still waits (`waiting`) is none: nothing nags for it, the row says it and takes it on a tap.
 */
export function updatesDue(status: Pick<UpdatesStatus, "self" | "catalog"> | null | undefined): UpdateDue[] {
  const out: UpdateDue[] = [];
  if (!status) return out;
  const s = status.self;
  if (s.mode === "checkout") {
    // A checkout follows its branch, not the release: due when the last check saw new commits on it.
    if (s.behind && s.behind > 0) out.push({ kind: "self", current: s.current, latest: checkoutLatestWords(s.behind, s.upstream) });
  } else if (s.latest && newerVersion(s.current, s.latest) && (s.canApply || !!s.command)) {
    out.push({ kind: "self", current: s.current, latest: s.latest });
  }
  for (const e of status.catalog) {
    const i = e.installed, l = e.latest;
    if (!i || !l || e.waiting || !pluginNewer(e)) continue;
    out.push({ kind: "plugin", id: i.id, repo: e.repo, from: i.ref, to: l.ref });
  }
  return out;
}

/** Is the newest version of an installed plugin one the manager would move it to? The wait (`waiting`) is a separate question. */
export function pluginNewer(e: Pick<CatalogEntry, "installed" | "latest" | "problems">): boolean {
  const i = e.installed, l = e.latest;
  if (!i || !l || i.source !== "manager" || e.problems.length > 0) return false;
  if (l.kind === "branch") return !!l.commit && !!i.commit && l.commit !== i.commit;
  const a = ver(i.ref), b = ver(l.ref);
  return !!i.ref && l.ref !== i.ref && (a && b ? newerVersion(i.ref, l.ref) : true);
}
