/**
 * What the updates view says about waterplane ITSELF: the install mode, the newest release and
 * whether the update button can run, with the command it runs (or why there is none).
 *
 * A tarball (install.sh) install gets the signed updater, which verifies the publisher's signature
 * and can roll back. An npm install's button runs `npm i -g` of the shown version; a checkout's
 * fast-forwards to its upstream and rebuilds (`selfother.ts`) — both say what they skip (`caveat`).
 * `latestRelease` reads `release.json` under the signature check; a failure throws, so the caller
 * keeps its previous reading. Nothing here changes the machine; a checkout's check runs `git fetch`.
 *
 * `sightSelf` notes what the check saw for a desktop that waits (`wait.ts`), and `holdSelf` cuts the row to
 * what has waited: the newest version that has, and the newer one as `waiting`.
 */
import { BRAND, checkoutLatestWords } from "@waterplane/shared";
import type { SelfUpdateInfo } from "@waterplane/shared";
import { compareVersions, currentMode, installedVersions, latestRelease, releaseDigest, releaseSource, rollbackTarget, snapDirFor } from "../cli/selfupdate.js";
import { readSnapshot } from "../cli/statesnap.js";
import type { InstallMode } from "../cli/selfupdate.js";
import { identity } from "../cli/index.js";
import { ghJson } from "./github.js";
import { VERSION, checkoutAhead, checkoutBehind, checkoutCommand, npmCommand, npmDigest, windowsBuilt } from "./selfother.js";
import { commitSteps, hasWaited, noteSeen, readyAt, versionSteps, waitCut } from "./wait.js";
import type { Seen } from "./wait.js";

export interface SelfDeps {
  mode: () => InstallMode;
  current: () => string;
  /** The newest published version; throws when it cannot be read. */
  latest: () => Promise<string>;
  /** Release notes for `version`, display-only; absent when there are none. Never throws. */
  notes: (version: string) => Promise<string | undefined>;
  installed: (dataDir: string) => string[];
  /** A checkout's commits behind its upstream (after a fetch) and the commit the upstream stands at; throws git's words. */
  behind?: (root: string) => Promise<{ behind: number; upstream: string; commit?: string }>;
  /** A checkout: how many commits each of `ids` is ahead of HEAD, only for those between HEAD and its upstream. No network. */
  ahead?: (root: string, ids: readonly string[]) => Promise<Map<string, number>>;
  /** What identifies the files of `version` for this kind of install (`Seen.digest`), or null when it is not published (any more). Throws when that cannot be read. */
  digest?: (version: string) => Promise<string | null>;
  /** A checkout on the Windows drive run from WSL: its packages install on Windows (`selfother.ts`). */
  windowsBuilt?: (root: string) => boolean;
  /** When the state snapshot a roll-back to `version` would restore was taken (ms), or null. */
  snapshotAt?: (dataDir: string, version: string) => number | null;
}

async function githubNotes(version: string): Promise<string | undefined> {
  try {
    const rel = await ghJson<{ tag_name?: string; body?: string | null }>(`/repos/${BRAND.githubOrg}/${BRAND.slug}/releases/latest`);
    return rel.tag_name?.replace(/^v/, "") === version && rel.body ? rel.body : undefined;
  } catch {
    return undefined; // notes are display-only: a miss is no notes, not a failed check
  }
}

export const realSelfDeps: SelfDeps = {
  mode: currentMode,
  current: () => identity().version,
  latest: async () => (await latestRelease(releaseSource(null))).version,
  notes: githubNotes,
  installed: installedVersions,
  behind: checkoutBehind,
  ahead: checkoutAhead,
  digest: (version) => (currentMode().kind === "npm" ? npmDigest(version) : releaseDigest(releaseSource(null), version)),
  windowsBuilt,
  snapshotAt: (dataDir, version) => readSnapshot(snapDirFor(dataDir, version))?.at ?? null,
};

const onWindows = (deps: SelfDeps): boolean => { const m = deps.mode(); return m.kind === "checkout" && (deps.windowsBuilt?.(m.root) ?? false); };

/** The install-shaped half: mode, current, button or command. Synchronous, offline. */
export function selfBase(deps: SelfDeps = realSelfDeps): SelfUpdateInfo {
  const mode = deps.mode();
  const current = deps.current();
  switch (mode.kind) {
    case "tarball":
      const rollbackTo = rollbackTarget(deps.installed(mode.dataDir), mode.version) ?? undefined;
      const rollbackStateAt = rollbackTo ? (deps.snapshotAt?.(mode.dataDir, rollbackTo) ?? undefined) : undefined;
      return { mode: "tarball", current, canApply: true, rollbackTo, ...(rollbackStateAt ? { rollbackStateAt } : {}) };
    case "npm":
      return { mode: "npm", current, canApply: true, command: npmCommand("latest"), caveat: "npm checks the package's integrity, not the publisher's signature as the install.sh updater does, and there is no roll back: going back means installing the older version the same way." };
    case "checkout":
      return { mode: "checkout", current, canApply: true, command: checkoutCommand(onWindows(deps)), dir: mode.root, caveat: "This updates the git checkout to its branch's newest commits: no signature check and no roll back. It refuses when the checkout has changes or commits of its own." };
    default:
      return { mode: "unknown", current, canApply: false, why: "This install is not one the updater recognises, so it cannot update it. Reinstall from the release to get updates." };
  }
}

/** One reading of what is newest: the release, and for a checkout its branch (`commit` = where the upstream stands). */
export interface SelfLatest { latest: string; notes?: string; behind?: number; upstream?: string; commit?: string }

/**
 * The newest release (and notes) when it is newer than what runs; `latest` is set only then. A
 * checkout also reads how far it is behind its upstream (a `git fetch`); that part failing leaves it
 * absent rather than failing the release read. Throws when the release cannot be read.
 */
export async function selfLatest(deps: SelfDeps = realSelfDeps): Promise<SelfLatest> {
  const latest = await deps.latest();
  const cmp = compareVersions(deps.current(), latest);
  const out: SelfLatest = { latest, notes: cmp === -1 ? await deps.notes(latest) : undefined };
  const mode = deps.mode();
  if (mode.kind === "checkout" && deps.behind) {
    try { Object.assign(out, await deps.behind(mode.root)); } catch { /* absent: the row says nothing about commits */ }
  }
  return out;
}

/**
 * What this desktop has seen, after a check that read `sl`. A checkout keeps only commits that are still a
 * step from HEAD to its branch's head (`checkoutAhead`). Of the versions, one that was taken back is
 * forgotten and one whose files were replaced starts again. Throws, in words, when the newest one could not
 * be looked at closely enough to be counted; the caller then keeps what was known.
 */
export async function sightSelf(sl: SelfLatest, seen: readonly Seen[], now: number, deps: SelfDeps = realSelfDeps): Promise<Seen[]> {
  const mode = deps.mode(), current = deps.current();
  if (mode.kind === "unknown") return [];
  if (mode.kind === "checkout") {
    if (!sl.commit) throw new Error("the branch this checkout follows could not be read");
    return recount(noteSeen(seen, sl.commit, now), mode.root, deps);
  }
  const kept: Seen[] = [];
  for (const s of seen) {
    // Not newer than what runs: done with. Newer than the newest: it was published, and taken back since.
    if (compareVersions(current, s.id) !== -1 || compareVersions(s.id, sl.latest) === 1) continue;
    let digest: string | null;
    try { digest = await deps.digest!(s.id); } catch { kept.push(s); continue; } // not readable now is no verdict
    if (digest !== null) kept.push(digest === s.digest ? s : { id: s.id, at: now, digest });
  }
  if (compareVersions(current, sl.latest) !== -1 || kept.some((s) => s.id === sl.latest)) return kept;
  if (!VERSION.test(sl.latest)) throw new Error(`${JSON.stringify(sl.latest)} is not a version number`); // it goes into a command a person copies
  const digest = await deps.digest!(sl.latest);
  if (digest === null) throw new Error(`${sl.latest} is announced, but its files are not there yet`);
  return noteSeen(kept, sl.latest, now, digest);
}

/** A checkout's sightings, counted from where HEAD is now (no network); one that is no step any more is gone. */
export async function recount(seen: readonly Seen[], root: string, deps: SelfDeps = realSelfDeps): Promise<Seen[]> {
  const ahead = await deps.ahead!(root, seen.map((s) => s.id));
  return seen.flatMap((s) => { const n = ahead.get(s.id); return n ? [{ ...s, ahead: n }] : []; });
}

/**
 * The row of a desktop that waits: `info` (what is newest) cut to the newest version that has waited, with
 * the newer one as `waiting`. The hand command goes where the button goes, or it would be the way around;
 * nothing to offer = no command.
 */
export function holdSelf(info: SelfUpdateInfo, commit: string | undefined, seen: readonly Seen[], days: number, now: number, deps: SelfDeps = realSelfDeps): { info: SelfUpdateInfo; offer: Seen | null } {
  if (!info.canApply) return { info, offer: null };
  const { latest, notes, behind, command, ...rest } = info;
  const checkout = info.mode === "checkout";
  const { offer, nextAt } = !checkout && !latest ? { offer: null, nextAt: null } : waitCut(seen, days, now, checkout ? commitSteps : versionSteps(info.current, latest!, compareVersions));
  const newestId = checkout ? commit : latest;
  const newest = seen.find((s) => s.id === newestId);
  const newer = checkout ? (behind ?? 0) > 0 : !!latest && compareVersions(info.current, latest) === -1;
  const out: SelfUpdateInfo = { ...rest };
  if (command && offer) out.command = checkout ? checkoutCommand(onWindows(deps), offer.id) : npmCommand(offer.id);
  if (checkout) {
    if (behind !== undefined) out.behind = offer?.ahead ?? 0;
  } else {
    if (offer) out.latest = offer.id;
    // The notes are the newest version's: only where that is the one version the row names.
    if (notes && (!offer || offer.id === latest)) out.notes = notes;
  }
  if (newer && !(newest && hasWaited(newest, days, now))) {
    out.waiting = {
      ...(newestId ? { id: newestId } : {}),
      latest: checkout ? checkoutLatestWords((behind ?? 0) - (offer?.ahead ?? 0), info.upstream, offer ? "newer" : "new") : latest!,
      ...(newest ? { seenAt: newest.at, readyAt: readyAt(newest, days) } : {}),
      ...(nextAt && newest && nextAt < readyAt(newest, days) ? { nextAt } : {}),
    };
  }
  return { info: out, offer };
}
