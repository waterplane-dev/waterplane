/**
 * **What the Android apps screen knows about each app** — pure: no React, no storage, no clock of its own.
 *
 * One row is one PACKAGE. What is known about it comes from four places, and each answers something else:
 *  - the desktop's facts (`readiness`): which repo builds it, its newest APK, its build buttons, its rule;
 *  - this phone's download records: what is here, what is coming, and what each APK says it is;
 *  - the install log, this phone's lines only: which version went on, and what failed;
 *  - the phone itself (`sources`): what is installed NOW, by whom, and (a newer shell) at which version.
 *
 * The rule the screen stands on: **nothing is announced as a problem before something really failed.** An
 * unknown stays unknown (`unsure`), never a guess and never a warning. docs/notes/android-apps-architecture.md §6.
 */
import { familyKey, isPlayBuild, isSignatureConflict } from "@waterplane/shared";
import type { InstallCaps, InstallSources, PullRecord } from "@waterplane/sdk";
import type { AppRepoFacts, InstallLogEntry } from "../shared/wire.mts";

/** The part of a download record this module reads. */
export type AppRecord = Pick<PullRecord, "state" | "attempts" | "received" | "error" | "rate" | "evicted" | "cleanedAt" | "pkg" | "pkgLabel" | "pkgVersion" | "pkgCode"
  | "pkgAsks" | "install" | "installError" | "installedAt" | "installAuto" | "updatedAt" | "nextRetryAt" | "lastProgressAt"> & {
  item: Pick<PullRecord["item"], "id" | "repoId" | "repoName" | "name" | "relPath" | "size" | "mtime"> & { repoDir?: string; src?: string };
};

/** One build of an app, wherever it is: on the desktop, coming, or on this phone. */
export interface AppBuild {
  name: string;
  /** When the desktop wrote it. */
  at: number;
  size?: number;
  repoId?: string;
  relPath?: string;
  /** Its download on this phone, where there is one. */
  rec?: AppRecord;
  /** Only where the APK itself said so (it was read on this phone), never out of a file name. */
  version?: string;
}

/** Why Android asks on every update of an app, whatever its switch would say. */
export type Asks = "app" | "handed" | "owner" | "play";

/**
 * - `failed`: its newest build did not install
 * - `update`: a newer build waits for a tap
 * - `coming`: a newer build goes on by itself
 * - `ok`: the newest build known is on this phone
 * - `unsure`: on this phone, but nobody recorded which build
 * - `new`: not on this phone, a build exists
 * - `none`: not on this phone, no build yet
 */
export type AppState = "failed" | "update" | "coming" | "ok" | "unsure" | "new" | "none";

export interface AppRow {
  key: string;
  /** Keys this same app had before its package was known (a file's, the plain package of a suffixed one). `rowAt` follows them. */
  was?: readonly string[];
  /** Absent for a build nobody has read yet: its package is known once it is on this phone. */
  pkg?: string;
  label: string;
  repo?: string;
  facts?: AppRepoFacts;
  state: AppState;
  installed: boolean;
  /** What is on the phone now. */
  version?: string;
  installedAt?: number;
  installedAuto?: boolean;
  /** The newest build, where it is not the one on the phone (`failed`, `update`, `coming`, `unsure`, `new`). */
  next?: AppBuild;
  /** `failed`: the installer's own words. */
  error?: string;
  /** Updates by itself: allowed on this phone AND fetched from its repo. */
  auto: boolean;
  asks?: Asks;
  /** The Play Store installed it and keeps it up to date. */
  byPlayStore?: boolean;
  /** Its repo has a newer app file that nobody has read, so it may be this app's: "the newest build" is not claimed. */
  unread?: boolean;
}

/** The row a key stands for, also after the app got its real name while a page or a build held the old one. */
export const rowAt = (rows: readonly AppRow[], key: string): AppRow | undefined =>
  rows.find((r) => r.key === key) ?? rows.find((r) => r.was?.includes(key));
/** What a map by row key holds for this row, under any key it had. */
export function ofRow<T>(m: ReadonlyMap<string, T> | null | undefined, r: Pick<AppRow, "key" | "was">): T | undefined {
  if (!m?.size) return undefined;
  for (const k of [r.key, ...(r.was ?? [])]) { const v = m.get(k); if (v !== undefined) return v; }
  return undefined;
}

export interface ListInput {
  /** null = the desktop has not said yet. */
  facts: readonly AppRepoFacts[] | null;
  records: readonly AppRecord[];
  log: readonly InstallLogEntry[];
  /** This phone's id in the log. */
  me: string;
  allow: readonly string[];
  caps: InstallCaps;
  /** null = the phone could not say (an old shell, or not answered yet): then the log decides. */
  sources: InstallSources | null;
  /** This phone's own switch over everything that comes by itself. */
  phoneOn: boolean;
  now: number;
}

// ── what happened on this phone ───────────────────────────────────────

/** One finished install attempt on THIS phone, from the log or from a record the desktop has not heard of yet. */
export interface Attempt {
  pkg: string; at: number; ok: boolean;
  version?: string; code?: number; file?: string; error?: string; auto?: boolean;
  /** When the desktop wrote that file; only a record knows. */
  mtime?: number;
}

/** Newest first. A record and its own log line are one attempt; the record knows more. */
export function attemptsHere(log: readonly InstallLogEntry[], records: readonly AppRecord[], me: string): Attempt[] {
  const out = new Map<string, Attempt>();
  for (const e of log) {
    if (e.deviceId !== me) continue;
    out.set(`${e.pullId}:${e.at ?? 0}`, { pkg: e.pkg, at: e.at ?? e.reportedAt, ok: e.outcome === "installed", version: e.version, code: e.code, file: e.file, error: e.error, auto: e.auto });
  }
  for (const r of records) {
    if (!r.pkg || (r.install !== "installed" && r.install !== "failed")) continue;
    out.set(`${r.item.id}:${r.installedAt ?? 0}`, {
      pkg: r.pkg, at: r.installedAt ?? r.updatedAt, ok: r.install === "installed", version: r.pkgVersion || undefined, code: r.pkgCode || undefined,
      file: r.item.name, error: r.installError, auto: r.installAuto, mtime: r.item.mtime || undefined,
    });
  }
  return [...out.values()].sort((a, b) => b.at - a.at);
}

/** The person closed Android's question, or the app went away while it stood: the build still waits, nothing failed. */
export const wasCancelled = (error: string | undefined): boolean => !!error && /ABORTED|cancelled|canceled|was abandoned/i.test(error);
/** The build is older than the app on the phone: not an update at all. */
export const wasOlder = (error: string | undefined): boolean => !!error && /VERSION_DOWNGRADE/i.test(error);

// ── which app a file is ───────────────────────────────────────────────

const base = (rel: string): string => rel.split("/").pop() ?? rel;
const famOf = (repo: string | undefined, file: string): string => `${repo ?? ""}\n${familyKey(base(file))}`;

/** Which package a repo's file name stands for, as every install so far has shown it (any phone's: the name is the desktop's). */
export function nameFamilies(log: readonly InstallLogEntry[], records: readonly AppRecord[]): Map<string, string> {
  const seen = new Map<string, { pkg: string; at: number }>();
  const learn = (repo: string | undefined, file: string | undefined, pkg: string | undefined, at: number) => {
    if (!file || !pkg) return;
    const k = famOf(repo, file), had = seen.get(k);
    if (!had || at >= had.at) seen.set(k, { pkg, at });
  };
  for (const e of log) learn(e.repo, e.file, e.pkg, e.at ?? e.reportedAt);
  for (const r of records) learn(r.item.repoName, r.item.name, r.pkg, r.updatedAt);
  return new Map([...seen].map(([k, v]) => [k, v.pkg]));
}

const apksOf = (f: AppRepoFacts) => f.newestApks ?? (f.newestApk ? [f.newestApk] : []);
const isApk = (name: string): boolean => /\.apk$/i.test(name);

/** Does the repo's rule bring this app's builds to the phone? `apps` says so outright; an older host has only the file rule. */
export const repoFetches = (f: AppRepoFacts | undefined): boolean =>
  !f || f.autoPull.apps === true || (f.autoPull.enabled && f.autoPull.newestMatches !== false);

// ── the rows ──────────────────────────────────────────────────────────

/** Two clocks (the desktop writes, the phone installs) may disagree by this much. */
const SKEW_MS = 120_000;

interface Candidate { builds: AppBuild[]; facts?: AppRepoFacts; repo?: string; was?: string[]; loose?: AppBuild; alone?: boolean }

function recordFor(records: readonly AppRecord[], repoId: string, rel: string, at: number): AppRecord | undefined {
  const same = records.filter((r) => r.item.repoId === repoId && r.item.relPath === rel);
  return same.find((r) => Math.abs(r.item.mtime - at) < 2000) ?? same.find((r) => !r.item.mtime);
}

/** Is `b` newer than what is on the phone? null = nobody can say. */
function isNewer(b: AppBuild, now: { version?: string; code?: number; at?: number; file?: string; mtime?: number } | null): boolean | null {
  if (!now) return null;
  const code = b.rec?.pkgCode;
  if (code && now.code && code !== now.code) return code > now.code;
  if (now.at === undefined) return b.version && now.version ? b.version !== now.version : null;
  if (now.mtime) return b.at > now.mtime + 1000;
  if (now.file && now.file === b.name) return b.at > now.at + SKEW_MS;
  return b.at > now.at;
}

function asksOf(pkg: string | undefined, builds: readonly AppBuild[], caps: InstallCaps, sources: InstallSources | null): Asks | undefined {
  if (isPlayBuild(caps)) return "play";
  if (builds.some((b) => b.rec?.item.src)) return "handed";
  if (builds.some((b) => b.rec?.pkgAsks)) return "app";
  const s = pkg ? sources?.byPkg[pkg] : undefined;
  const owner = s && (s.updateOwner ?? s.installer);
  return s && owner !== sources?.self ? "owner" : undefined;
}

/** Every app this phone or its desktop has something to say about, by name. */
export function appList(x: ListInput): AppRow[] {
  const tries = attemptsHere(x.log, x.records, x.me);
  const fams = nameFamilies(x.log, x.records);
  const cands = new Map<string, Candidate>();
  const at = (key: string): Candidate => { let c = cands.get(key); if (!c) cands.set(key, c = { builds: [] }); return c; };
  const add = (key: string, b: AppBuild, repo?: string) => {
    const c = at(key);
    c.repo ??= repo;
    if (!c.builds.some((o) => (b.rec && o.rec === b.rec) || (o.repoId === b.repoId && o.relPath === b.relPath && Math.abs(o.at - b.at) < 2000))) c.builds.push(b);
  };
  const isInstalled = (pkg: string): boolean => (x.sources ? !!x.sources.byPkg[pkg] : tries.some((t) => t.pkg === pkg && t.ok));
  const knownHere = (pkg: string): boolean => isInstalled(pkg) || x.allow.includes(pkg) || tries.some((t) => t.pkg === pkg);

  // What is on this phone already, or on its way: each names its own package once it was read.
  for (const r of x.records) {
    if (!isApk(r.item.name)) continue;
    const pkg = r.pkg ?? fams.get(famOf(r.item.repoName, r.item.name));
    if (!pkg || (r.evicted && !r.cleanedAt && !isInstalled(pkg))) continue;
    add(pkg, { name: r.item.name, at: r.item.mtime || r.updatedAt, size: r.item.size || undefined, repoId: r.item.repoId, relPath: r.item.relPath, rec: r, version: r.pkgVersion || undefined }, r.item.repoName || undefined);
  }

  // On the phone now, put there by this app at some time: shown with or without a repo.
  for (const p of new Set([...tries.map((t) => t.pkg), ...x.allow])) {
    if (isInstalled(p)) at(p).repo ??= x.log.find((e) => e.pkg === p && e.repo)?.repo;
  }

  // What the desktop has, repo by repo (a repo that builds two apps has two facts and one list of files).
  const repos = new Map<string, AppRepoFacts[]>();
  for (const f of x.facts ?? []) repos.set(f.repoId, [...(repos.get(f.repoId) ?? []), f]);
  for (const facts of repos.values()) {
    const first = facts[0];
    if (!first) continue;
    const mine = (f: AppRepoFacts): string[] => [f.pkg, ...(f.variants ?? [])].filter((p): p is string => !!p);
    const sole = facts.length === 1 && mine(first).length === 1 ? mine(first)[0] : undefined;
    const loose: AppBuild[] = [];
    for (const a of apksOf(first)) {
      const rec = recordFor(x.records, first.repoId, a.rel, a.mtime);
      const b: AppBuild = { name: base(a.rel), at: a.mtime, size: a.size, repoId: first.repoId, relPath: a.rel, rec, version: rec?.pkgVersion || undefined };
      const pkg = rec?.pkg ?? fams.get(famOf(first.repoName, a.rel)) ?? sole;
      if (pkg) add(pkg, b, first.repoName); else loose.push(b);
    }
    // One row per app the repo names: the variants this phone knows, else the plain package.
    let unmet = 0;
    const met: string[] = [], waiting: string[] = [];
    for (const f of facts) {
      const names = mine(f);
      const known = names.filter((p) => knownHere(p) || cands.has(p));
      for (const p of known) { const c = at(p); c.facts ??= f; c.repo ??= f.repoName; c.was = names.filter((n) => !known.includes(n)); met.push(p); }
      if (known.length) continue;
      unmet++;
      if (names[0]) waiting.push(names[0]);
      // A file of this repo that nobody has read yet stands in for it below, so it is not said twice.
      if (loose.length >= unmet || !names[0]) continue;
      const c = at(names[0]);
      c.facts ??= f; c.repo ??= f.repoName;
    }
    for (const b of loose.slice(0, unmet)) {
      const c = at(`file:${first.repoId}/${familyKey(b.relPath ?? b.name)}`);
      c.builds.push(b); c.facts ??= first; c.repo ??= first.repoName;
      if (unmet === 1) c.was = waiting;
    }
    // Every app here is known, and still there is a file nobody has read: whose it is, only opening it tells.
    if (!unmet && loose[0]) for (const p of met) { const c = at(p); c.loose = loose[0]; c.alone = met.length === 1; }
    // An app the repo's files were read as, which its gradle file does not name.
    for (const [key, c] of cands) if (!c.facts && c.repo === first.repoName && !key.startsWith("file:")) c.facts = first;
  }
  const rows: AppRow[] = [];
  for (const [key, c] of cands) {
    const pkg = key.startsWith("file:") ? undefined : key;
    const row = toRow(key, pkg, c, tries.filter((t) => t.pkg === pkg), x, !!pkg && isInstalled(pkg));
    if (!row) continue;
    // Known by its package now; the file it came from had a key of its own until then.
    const files = pkg ? c.builds.filter((b) => b.repoId).map((b) => `file:${b.repoId}/${familyKey(b.relPath ?? b.name)}`) : [];
    const was = [...new Set([...(c.was ?? []), ...files])].filter((k) => !cands.has(k));
    rows.push(withLoose(was.length ? { ...row, was } : row, c));
  }
  return nameApart(rows).sort((a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key));
}

function toRow(key: string, pkg: string | undefined, c: Candidate, tries: readonly Attempt[], x: ListInput, installed: boolean): AppRow | null {
  const builds = [...c.builds].sort((a, b) => b.at - a.at);
  const lines = x.log.filter((e) => e.pkg === pkg);
  const label = builds.find((b) => b.rec?.pkgLabel)?.rec?.pkgLabel ?? lines.find((e) => e.label)?.label
    ?? (pkg || builds.length === 0 || c.facts ? c.repo : undefined) ?? pkg ?? builds[0]?.name ?? key;
  const src = pkg ? x.sources?.byPkg[pkg] : undefined;
  const last = tries.find((t) => t.ok);
  // The phone's own answer wins over the log: something else may have installed it since.
  const elsewhere = !!src?.version && !!last && last.version !== src.version;
  const now = !installed ? null
    : last && !elsewhere ? { version: src?.version ?? last.version, code: src?.code ?? last.code, at: last.at, file: last.file, mtime: last.mtime }
    : src?.version ? { version: src.version, code: src.code } : null;
  const asks = asksOf(pkg, builds, x.caps, x.sources);
  const auto = !!pkg && !asks && x.allow.includes(pkg) && repoFetches(c.facts);
  const row: AppRow = {
    key, pkg, label, repo: c.repo, facts: c.facts, installed, auto, state: "none", asks,
    version: now?.version, installedAt: now?.at, installedAuto: now?.at !== undefined ? last?.auto : undefined,
  };
  // A build that is older than the app, or that failed for good while a later one did not, is not on offer.
  const attemptOf = (b: AppBuild) => tries.find((t) => (t.file === b.name || (!!b.rec && t.mtime === b.rec.item.mtime)) && t.at >= b.at - SKEW_MS);
  const offered = builds.filter((b) => { const t = attemptOf(b); return !(t && !t.ok && wasOlder(t.error)); });
  // Only the Play Store updates what it installed.
  const store = installed && (src?.updateOwner ?? src?.installer) === "com.android.vending" && x.sources?.self !== "com.android.vending";

  if (!installed) {
    const b = offered[0];
    if (!b && !c.facts?.builds.length) return null;
    const t = b && attemptOf(b);
    if (!b) return row;
    // Refused for its key while an older copy was there: that copy is gone now, so nothing is in the way.
    const cleared = !!x.sources && isSignatureConflict(t?.error);
    return t && !t.ok && !wasCancelled(t.error) && !cleared ? { ...row, next: b, state: "failed", error: t.error } : { ...row, next: b, state: "new" };
  }
  if (store) return { ...row, state: "ok", byPlayStore: true };
  const newest = offered[0];
  if (!newest) return { ...row, state: "ok" };
  if (attemptOf(newest)?.ok && last && attemptOf(newest) === last && !elsewhere) return { ...row, state: "ok" };
  const newer = isNewer(newest, now);
  if (newer === false) return { ...row, state: "ok" };
  if (newer === null) return { ...row, state: "unsure", next: newest };
  const t = attemptOf(newest);
  if (t && !t.ok && !wasCancelled(t.error) && t.at > (last?.at ?? 0)) return { ...row, state: "failed", next: newest, error: t.error };
  return { ...row, state: comesByItself(row, newest, x) ? "coming" : "update", next: newest };
}

/** A newer file of its repo that nobody has read: offered where this is the repo's only app here (and checked before it is installed), never called an update. */
function withLoose(row: AppRow, c: Candidate): AppRow {
  const b = c.loose;
  if (!b || row.state !== "ok" || row.byPlayStore) return row;
  if (row.installedAt !== undefined && b.at <= row.installedAt + SKEW_MS) return row;
  if (c.builds.some((o) => o.at >= b.at)) return row;
  return c.alone ? { ...row, state: "unsure", next: b, unread: true } : { ...row, unread: true };
}

/** How soon after its download the phone's own install shows. */
const START_MS = 30_000;

/** Will this newer build go on with nobody tapping? Only said while something is really on its way. */
function comesByItself(row: AppRow, b: AppBuild, x: ListInput): boolean {
  if (!row.auto || !x.caps.canInstall || x.caps.plainRoute || !x.phoneOn) return false;
  const r = b.rec;
  if (!r || r.evicted) return false;
  if (r.state === "queued" || r.state === "downloading") return true;
  // Complete: the phone starts the install at once or not at all, so one that has lain here longer waits for a tap.
  return r.state === "done" && (r.install === "queued" || r.install === "installing" || (!r.install && x.now - r.updatedAt < START_MS));
}

/** Two apps with one name ("Sprechende Bilder" and its debug build) say which is which. */
function nameApart(rows: AppRow[]): AppRow[] {
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.label, (n.get(r.label) ?? 0) + 1);
  return rows.map((r) => {
    if ((n.get(r.label) ?? 0) < 2) return r;
    const twins = rows.filter((o) => o.label === r.label && o.pkg);
    const shortest = Math.min(...twins.map((o) => o.pkg?.length ?? 0));
    const tail = r.pkg && r.pkg.length > shortest ? r.pkg.split(".").pop() : r.pkg ? undefined : r.next?.name;
    return tail ? { ...r, label: `${r.label} (${tail})` } : r;
  });
}

// ── groups, and the numbers on them ───────────────────────────────────

export type Group = "needs" | "coming" | "ok" | "unsure" | "absent";
export const GROUPS: readonly Group[] = ["needs", "coming", "ok", "unsure", "absent"];

/** ONE function for a group's rows, its number, the launcher's count and the door's cut. */
export function groupOf(r: AppRow): Group {
  switch (r.state) {
    case "failed": return "needs";
    case "update": return "needs";
    case "coming": return "coming";
    case "ok": return "ok";
    case "unsure": return "unsure";
    default: return "absent";
  }
}

export const needsYou = (rows: readonly AppRow[]): AppRow[] => rows.filter((r) => groupOf(r) === "needs");

/** Rows by group. `held` (key → group) keeps a tapped row where it was until the list is left (R-ui-149). */
export function grouped(rows: readonly AppRow[], held?: ReadonlyMap<string, Group>): { group: Group; rows: AppRow[]; n: number }[] {
  return GROUPS.map((group) => {
    const here = rows.filter((r) => (ofRow(held, r) ?? groupOf(r)) === group);
    return { group, rows: here, n: here.filter((r) => groupOf(r) === group).length };
  }).filter((g) => g.rows.length > 0);
}

/** The rows of one repo: what its door opens. */
export const ofRepo = (rows: readonly AppRow[], repo: string): AppRow[] => rows.filter((r) => r.repo === repo || r.facts?.repoName === repo);

/** On this phone, could update by itself, and does not: the row's own mark and the one-time card read this one answer. */
export const updatesByTap = (r: AppRow): boolean => r.installed && !r.auto && !r.asks && !r.byPlayStore && !!r.pkg;
/** The apps the one-time card asks about: those, minus the ones the person already answered for. */
export function askable(rows: readonly AppRow[], decided: readonly string[]): AppRow[] {
  return rows.filter((r) => updatesByTap(r) && !decided.includes(r.pkg ?? ""));
}

// ── a phone-wide reason why nothing can go on ─────────────────────────

export type PhoneStop = "access" | "route" | "downloads" | null;

/** The ONE thing about this phone that stops apps, and only while an app is there to be stopped. */
export function phoneStop(rows: readonly AppRow[], x: Pick<ListInput, "caps" | "phoneOn">): PhoneStop {
  if (!x.caps.supported || !rows.length) return null;
  if (x.caps.plainRoute && rows.some((r) => r.next)) return "route";
  if (!x.caps.canInstall && rows.some((r) => r.next || r.auto)) return "access";
  if (!x.phoneOn && rows.some((r) => r.auto)) return "downloads";
  return null;
}

// ── versions ──────────────────────────────────────────────────────────

/** One line of an app's version list: what became of it on this phone, repeats of the same outcome folded. */
export interface VersionLine { version?: string; file?: string; at: number; ok: boolean; auto?: boolean; error?: string; times: number }

export function versionLines(row: AppRow, tries: readonly Attempt[]): VersionLine[] {
  const out: VersionLine[] = [];
  for (const t of tries) {
    if (t.pkg !== row.pkg || wasCancelled(t.error)) continue;
    const prev = out[out.length - 1];
    if (prev && !prev.ok && !t.ok && (t.version ? prev.version === t.version : prev.file === t.file)) { prev.times++; continue; }
    out.push({ version: t.version, file: t.file, at: t.at, ok: t.ok, auto: t.auto, error: t.error, times: 1 });
  }
  return out;
}

/** What the household's other phones have of it: the newest install of each, a phone seen in the last two months. */
export function otherPhones(pkg: string | undefined, log: readonly InstallLogEntry[], me: string, now: number): { name: string; version?: string; at: number }[] {
  const by = new Map<string, { name: string; version?: string; at: number }>();
  for (const e of log) {
    if (!pkg || e.pkg !== pkg || e.deviceId === me || e.outcome !== "installed") continue;
    const at = e.at ?? e.reportedAt;
    if (now - at > 60 * 86_400_000) continue;
    // A phone nobody can name is not listed: it may well be this one, under the id it had before a reinstall.
    const name = e.deviceName || e.deviceModel;
    if (!name) continue;
    const had = by.get(name);
    if (!had || at > had.at) by.set(name, { name, version: e.version, at });
  }
  return [...by.values()].sort((a, b) => b.at - a.at);
}
