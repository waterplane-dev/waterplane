/**
 * Waiting before a new version: a desktop can hold an update back until it has known it for a week.
 *
 * Why: this product is built and signed on one machine. Whoever takes that machine over can publish an
 * update that verifies. A desktop that has to survive that takes only what has been out long enough for
 * somebody to notice. The switch is off until a person sets it, and a person can take one version early.
 *
 * **The days count from when THIS desktop first saw exactly that version, by GitHub's date** (`github.ts`
 * `askGithubNow`). Never from a date a release or a commit carries: whoever holds the publishing machine writes
 * those. Nor by this desktop's own clock: it takes its time from the network, unsigned, so whoever is on that
 * network can put it a week ahead; and a machine without a clock battery starts in the past. "Exactly":
 * - a checkout: the commit at the head of its branch, as long as it is still on that branch and nothing
 *   newer there reverts it (`selfother.ts` `checkoutAhead`);
 * - an install.sh or npm install: the version AND what identifies its files (`Seen.digest`), so other
 *   files put under a known version start at zero, and a version that was taken back is forgotten;
 * - a plugin: its tag and the commit the tag stood at, or the branch's head commit.
 * Counted at every check while the switch is on, and at no other time.
 *
 * `<state dir>/update-wait.json` holds the switch and the sightings, and `statesnap.ts` never restores it:
 * a roll back must not flip the switch. A file that is there but damaged reads as "waits" with nothing
 * seen, and is written back so the next boot still waits (`halt.ts`'s rule). Nothing here installs.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { UPDATE_WAIT_DAYS, dateText, logTag, waitDays } from "@waterplane/shared";
import type { CatalogLatest } from "@waterplane/shared";
import { readJsonGuardedDetail, writeJsonAtomic } from "../jsonstore.js";

export const WAIT_FILE = "update-wait.json";
/** The longest wait a client may ask for. */
export const MAX_WAIT_DAYS = 90;
export const DAY_MS = 24 * 3_600_000;
/** Sightings are kept this long (and the newest older one), whatever the switch says. */
const KEEP_MS = (MAX_WAIT_DAYS + 30) * DAY_MS;
/** A branch looked at every ten minutes would fill the file: of commits seen this close together only the ends stay. */
const APART_MS = 6 * 3_600_000;

/** Something a check saw as the newest, and when this desktop first saw exactly that. */
export interface Seen {
  /** A version, a commit, or `pluginSeenId`'s. */
  id: string;
  /** ms since epoch, by GitHub's date. */
  at: number;
  /** What identifies a version's files: the archive checksum the publisher signed, or npm's own integrity string. */
  digest?: string;
  /** A checkout: commits from HEAD to this one, as of the last look. */
  ahead?: number;
}

export const readyAt = (s: Pick<Seen, "at">, days: number): number => s.at + days * DAY_MS;

export const hasWaited = (s: Seen, days: number, now: number): boolean => now >= readyAt(s, days);

/**
 * `list` with `id` in it, dated now unless it is known already (whether its files are still the same is
 * `sightSelf`'s question). Oldest first; commits (no `digest`) are thinned, versions are few.
 */
export function noteSeen(list: readonly Seen[], id: string, now: number, digest?: string): Seen[] {
  if (list.some((s) => s.id === id)) return [...list];
  const rest = [...list];
  const last = rest.at(-1), before = rest.at(-2);
  // Only the middle one of three goes, so a row of quick looks can never keep the oldest from ageing.
  if (digest === undefined && last && before && last.at - before.at < APART_MS) rest.pop();
  rest.push({ id, at: now, ...(digest !== undefined ? { digest } : {}) });
  const past = rest.filter((s) => s.at <= now - KEEP_MS).at(-1);
  return rest.filter((s) => s === past || s.at > now - KEEP_MS);
}

export interface Steps { forward: (s: Seen) => boolean; beyond: (a: Seen, b: Seen) => boolean }

/**
 * What a desktop that waits offers: of the sightings that lead forward from what runs here, the farthest
 * one that has waited. `nextAt` = when the next one beyond it is offered.
 */
export function waitCut(seen: readonly Seen[], days: number, now: number, { forward, beyond }: Steps): { offer: Seen | null; nextAt: number | null } {
  const steps = seen.filter(forward);
  const offer = steps.filter((s) => hasWaited(s, days, now)).reduce<Seen | null>((far, s) => (!far || beyond(s, far) ? s : far), null);
  const later = steps.filter((s) => !hasWaited(s, days, now) && (!offer || beyond(s, offer))).map((s) => readyAt(s, days));
  return { offer, nextAt: later.length ? Math.min(...later) : null };
}

/**
 * `waitCut`'s two questions for version numbers. One above `latest`, the newest that is published now, was
 * taken back. `cmp` is `compareVersions` (handed in: `cli/selfupdate.ts` imports this file).
 */
export const versionSteps = (current: string, latest: string, cmp: (a: string, b: string) => -1 | 0 | 1 | null): Steps =>
  ({ forward: (s) => cmp(current, s.id) === -1 && cmp(s.id, latest) !== 1, beyond: (a, b) => cmp(b.id, a.id) === -1 });

/** The same two for commits: `ahead` was counted when they were last looked at. */
export const commitSteps: Steps = { forward: (s) => (s.ahead ?? 0) > 0, beyond: (a, b) => (a.ahead ?? 0) > (b.ahead ?? 0) };

/** What a plugin's newest version is known by, or undefined when its commit is not known: a tag can be moved. */
export const pluginSeenId = (l: Pick<CatalogLatest, "kind" | "ref" | "commit">): string | undefined =>
  l.commit ? (l.kind === "tag" ? `${l.ref}@${l.commit}` : l.commit) : undefined;

const day = (ms: number): string => dateText(ms, "yyyy-mm-dd");

/** GitHub's date was not heard, so nothing can be said to have waited. */
export const NO_DATE = "GitHub did not answer, and its date is what the days are counted by";

/** Why a version is not taken: for a terminal, and for a phone too old to know about the wait. */
export function waitRefusal(latest: string, days: number, seenAt: number | undefined): string {
  const rule = `This desktop waits ${waitDays(days)} before it takes a new version.`;
  if (seenAt === undefined) return `${rule} It has not started to count for ${latest}; that begins with the next check for updates.`;
  return `${rule} It first saw ${latest} on ${day(seenAt)}, so that is offered from ${day(readyAt({ at: seenAt }, days))}.`;
}

interface Stored { days: number; self: Seen[]; plugins: Record<string, Seen> }

const isSeen = (v: unknown): v is Seen => !!v && typeof v === "object" && typeof (v as Seen).id === "string" && Number.isFinite((v as Seen).at);
const isStored = (v: unknown): v is Stored => {
  const o = v as Stored | null;
  return !!o && typeof o === "object" && Number.isFinite(o.days) && o.days >= 0 && Array.isArray(o.self) && o.self.every(isSeen)
    && !!o.plugins && typeof o.plugins === "object" && Object.values(o.plugins).every(isSeen);
};
const none = (): Stored => ({ days: 0, self: [], plugins: {} });
const damaged = (): Stored => ({ days: UPDATE_WAIT_DAYS, self: [], plugins: {} });

/** The daemon's copy: read once, written on every change. */
export class UpdateWait {
  private s: Stored;
  private readonly path: string;

  constructor(stateDir: string) {
    this.path = join(stateDir, WAIT_FILE);
    const r = readJsonGuardedDetail<Stored>(this.path, none(), isStored);
    this.s = r.corrupt ? damaged() : r.value;
    // Moved aside: put "waits" back under the real name, or the next boot finds no file and waits for nothing.
    if (r.corrupt?.movedTo) this.save();
  }

  get days(): number { return this.s.days; }
  get self(): readonly Seen[] { return this.s.self; }
  plugin(repo: string): Seen | undefined { return Object.hasOwn(this.s.plugins, repo) ? this.s.plugins[repo] : undefined; }

  setDays(days: number): void { this.s = { ...this.s, days }; this.save(); }
  setSelf(self: Seen[]): void { this.s = { ...this.s, self }; this.save(); }

  /** The newest version of every installed plugin, by repo. New = dated now; undefined = not read this time, so what is known stays; a repo no longer named is forgotten. */
  setPlugins(newest: ReadonlyMap<string, string | undefined>, now: number): void {
    const plugins: Record<string, Seen> = {};
    for (const [repo, id] of newest) {
      const known = this.plugin(repo);
      if (known && (id === undefined || known.id === id)) plugins[repo] = known;
      else if (id !== undefined) plugins[repo] = { id, at: now };
    }
    this.s = { ...this.s, plugins };
    this.save();
  }

  private save(): void {
    try { writeJsonAtomic(this.path, this.s); }
    catch (e) { console.error(`${logTag} updates: could not save ${WAIT_FILE}; what it says holds until this process ends`, e); }
  }
}

/** The same file for another process (`<slug> update` in a shell), which never writes it. Damaged reads as "waits". */
export function readWait(stateDir: string): { days: number; self: readonly Seen[] } {
  let text: string;
  try { text = readFileSync(join(stateDir, WAIT_FILE), "utf8"); } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? none() : damaged();
  }
  try { const v: unknown = JSON.parse(text); return isStored(v) ? v : damaged(); } catch { return damaged(); }
}
