/**
 * **What is happening to an app right now, and what comes next** — pure: the stores and the calls are `appRun.ts`.
 *
 * Two things can be under way, each started by one tap: an UPDATE (the build is fetched if it is not here, then
 * installed) and a BUILD (the desktop builds, the APK is fetched, and it installs by itself only where the app's
 * switch says so). `busyOf` is the one wording of both, for the row, the page and the build's own line.
 */
import type { BuildRun } from "@waterplane/shared";
import { familyKey } from "@waterplane/shared";
import type { AppRecord, AppRow } from "./appList.ts";

/** An update a person tapped for. Held in memory: once the page is gone, the phone's own notification takes over. */
export interface Want {
  /** The download it waits for. */
  recId: string;
  at: number;
  /** First seen complete. */
  doneAt?: number;
  /** Handed to the phone's installer. */
  sentAt?: number;
  /** It could not be started; the sentence. */
  error?: string;
  /** Not tapped for by itself: the last step of this build, so only a file that really is the app goes on. */
  built?: BuildWant;
}

/** A build a person started from an app's page. Kept on the phone until it is over: a build outlives the screen. */
export interface BuildWant {
  repoId: string; repoDir: string; repoName: string;
  buildId: string; buildName: string;
  /** The app it is for, where it is known. */
  pkg?: string;
  at: number;
  ackId?: string;
  runId?: string;
  /** It ended without an app; the sentence. `runId` then leads to its output. */
  error?: string;
}

export interface Busy {
  title: string;
  detail?: string;
  /** 0–100; absent = it runs, and nobody can say how far it is. */
  pct?: number;
  /** Stopped: only a tap moves it on. */
  stuck?: "retry" | "ask-again";
  /** A download on its way: a tap can stop it. */
  stoppable?: true;
}

const mb = (n: number): string => (n < 10e6 ? (n / 1e6).toFixed(1) : String(Math.round(n / 1e6)));

/** How long the last good runs of a button took, the middle one; null = it never ran here. */
export function usualMs(runs: readonly BuildRun[], repoDir: string, buildId: string): number | null {
  const took = runs.filter((r) => r.repoDir === repoDir && r.buildId === buildId && r.status === "done" && r.finishedAt)
    .slice(0, 5).map((r) => (r.finishedAt ?? 0) - r.startedAt).filter((n) => n > 0).sort((a, b) => a - b);
  return took[Math.floor(took.length / 2)] ?? null;
}

const minutes = (ms: number): string => (ms < 60_000 ? "less than a minute" : `about ${Math.round(ms / 60_000)} min`);

/** No byte for this long is said, so a bar that stands still does not read as one that works. */
const QUIET_MS = 20_000;

function downloadBusy(rec: AppRecord, online: boolean, since: number, now: number): Busy | null {
  if (rec.state === "done") return null;
  const size = rec.item.size;
  const pct = size ? Math.min(100, (rec.received / size) * 100) : undefined;
  const got = size && rec.received ? `${mb(rec.received)} of ${mb(size)} MB` : undefined;
  if (rec.state === "failed") return { title: "The download stopped", detail: rec.error, pct, stuck: "retry" };
  if (rec.state === "paused") return { title: "The download is paused", detail: got, pct, stuck: "retry" };
  if (!online && rec.state === "queued") return { title: "Waiting for the desktop…", detail: got, pct, stoppable: true };
  // `attempts` counts the tries in a row that moved nothing. It stands until a try ENDS, so a speed says this one works.
  const quiet = (rec.attempts >= 2 && !rec.rate) || now - Math.max(since, rec.lastProgressAt ?? 0) > QUIET_MS;
  const still = "Nothing is arriving right now. It goes on by itself.";
  return { title: "Downloading…", detail: quiet ? (got ? `${got}. ${still}` : still) : got, pct, stoppable: true };
}

export interface BusyInput {
  row: Pick<AppRow, "next" | "state"> & Partial<Pick<AppRow, "auto" | "installed">>;
  want?: Want;
  build?: BuildWant;
  /** The record the want waits for. */
  rec?: AppRecord;
  runs: readonly BuildRun[];
  online: boolean;
  now: number;
}

/** null = nothing is under way. */
export function busyOf(x: BusyInput): Busy | null {
  if (x.build && !x.build.error) {
    const run = x.runs.find((r) => r.runId === x.build?.runId);
    if (!run && !x.online) return { title: "Waiting for the desktop…", detail: "The build starts when it is reachable." };
    const usual = usualMs(x.runs, x.build.repoDir, x.build.buildId);
    const ran = run ? x.now - run.startedAt : 0;
    const then = x.row.auto && x.row.installed ? "It installs by itself at the end." : "It then waits here for your tap.";
    return {
      title: "Building on the desktop…",
      detail: `${usual ? `Usually ${minutes(usual)}. ` : ""}You can leave this page. ${then}`,
      ...(usual && run ? { pct: Math.min(95, (ran / usual) * 100) } : {}),
    };
  }
  const rec = x.rec ?? x.row.next?.rec;
  if (rec?.install === "installing" || rec?.install === "queued") return { title: "Installing…" };
  if (rec?.install === "asked") return { title: "Android asks you to confirm", detail: "Closed its question? Ask again.", stuck: "ask-again" };
  if (x.want?.sentAt) return { title: "Installing…" };
  if (rec && (x.want || x.row.state === "coming" || rec.state === "downloading")) {
    const d = downloadBusy(rec, x.online, x.want?.at ?? rec.updatedAt, x.now);
    if (d) return d;
  }
  if (x.want) return { title: "Installing…" };
  return x.row.state === "coming" ? { title: "Installing…" } : null;
}

// ── what a want does next ─────────────────────────────────────────────

/** A silent install the shell starts itself shows within this; past it the page asks for the install. */
export const SHELL_GRACE_MS = 8000;
/** An installer that never answered is not waited for longer. */
const SENT_MAX_MS = 60_000;

/** `silent`: the installer never said how it went; `gone`: the download was taken away; `unnamed`: the phone cannot tell whose file it is.
 *  All three are said, never left to look like nothing was tapped. */
export type Move = "wait" | "install" | "over" | "silent" | "gone" | "unnamed";

/** Is a finished download the app it was fetched for? A file names its app only once the phone has read it. */
export function whoseFile(rec: AppRecord | undefined, row: Pick<AppRow, "pkg"> | undefined): "same" | "other" | "unread" {
  if (!rec?.pkg) return "unread";
  return !row?.pkg || rec.pkg === row.pkg ? "same" : "other";
}

/** `shellWill`: the phone installs this one itself once the download is complete. */
export function nextMove(w: Want, rec: AppRecord | undefined, shellWill: boolean, now: number): Move {
  // A failed want stays on screen until the record itself tells an end (also one that came late).
  if (!rec) return w.error || now - w.at <= 10_000 ? "wait" : w.built ? "over" : "gone";
  if ((rec.install === "installed" || rec.install === "failed") && (rec.installedAt ?? rec.updatedAt) >= (w.sentAt ?? w.at)) return "over";
  if (rec.install === "installing" || rec.install === "queued" || (rec.install === "asked" && !w.error)) return "over"; // the record says it from here on
  if (w.error) return "wait";
  if (w.sentAt) return now - w.sentAt > SENT_MAX_MS ? "silent" : "wait";
  if (rec.state !== "done" || rec.evicted) return "wait";
  // The phone says "done" first and whose file it is in a second message: nothing is put on before that, a tapped one neither.
  // Never named: a build's own file stays and waits for a tap, a tapped one ends in a sentence.
  if (!rec.pkg) return now - (w.doneAt ?? now) < SHELL_GRACE_MS ? "wait" : w.built ? "over" : "unnamed";
  if (shellWill && now - (w.doneAt ?? now) < SHELL_GRACE_MS) return "wait";
  return "install";
}

/** Are the bytes of this record on the phone, so an install needs no download first? */
export const isHere = (rec: AppRecord | undefined): boolean => !!rec && rec.state === "done" && !rec.evicted;

// ── what a build does next ────────────────────────────────────────────

/** The packages a build started for this app may turn out to be: a first build may carry the suffix its gradle file names. */
export const minePkgs = (row: Pick<AppRow, "pkg" | "installed" | "facts"> | undefined, started?: string): string[] => {
  const pkg = row?.pkg ?? started;
  return !pkg ? [] : row && !row.installed ? [...new Set([pkg, ...(row.facts?.variants ?? [])])] : [pkg];
};

type Made = NonNullable<BuildRun["artifacts"]>[number];
/**
 * Which APK of a finished run is this app's: the one whose name has stood for it, else one nobody has read yet.
 * One that stands for ANOTHER app of the repo (`others`) is never it: building one app must not install its neighbour.
 * A name that stood for a package the repo no longer names (the app got a new id) says nothing: the file is read first.
 */
export function apkOf(run: BuildRun, mine: readonly string[], others: readonly string[], fams: ReadonlyMap<string, string>, repoName: string): Made | "none" | "other" {
  const apks = (run.artifacts ?? []).filter((a) => /\.apk$/i.test(a.name));
  const whose = (a: Made) => fams.get(`${repoName}\n${familyKey(a.name)}`);
  const best = (of: Made[]) => of.find((a) => /outbox\//.test(a.relPath)) ?? of[0];
  const named = best(apks.filter((a) => mine.includes(whose(a) ?? "")));
  const hit = named ?? best(apks.filter((a) => !whose(a))) ?? best(apks.filter((a) => !others.includes(whose(a) ?? "")));
  return hit ?? (apks.length ? "other" : "none");
}

/** Which of a repo's buttons makes this app. `run` = one tap builds it; `form` = it asks something first; `pick` = the person says once. */
export type BuildPlan =
  | { kind: "none" }
  | { kind: "run"; id: string; name: string }
  | { kind: "form"; id: string; name: string }
  | { kind: "pick"; from: { id: string; name: string; asks?: true }[] };

export function buildPlan(row: Pick<AppRow, "facts" | "pkg" | "repo">, remembered: string | undefined, runs: readonly BuildRun[], fams: ReadonlyMap<string, string>): BuildPlan {
  const all = row.facts?.builds ?? [];
  const apk = all.filter((b) => b.apk);
  const one = (b: { id: string; name: string; asks?: true }): BuildPlan => ({ kind: b.asks ? "form" : "run", id: b.id, name: b.name });
  const known = apk.find((b) => b.id === remembered);
  if (known) return one(known);
  if (!apk.length) return { kind: "none" };
  if (apk.length === 1 && apk[0]) return one(apk[0]);
  // The button whose last run left this very app.
  const made = runs.find((r) => r.repoDir === row.facts?.repoDir && r.status === "done" && !!row.pkg
    && (r.artifacts ?? []).some((a) => /\.apk$/i.test(a.name) && fams.get(`${row.repo ?? ""}\n${familyKey(a.name)}`) === row.pkg));
  const from = apk.find((b) => b.id === made?.buildId);
  return from ? one(from) : { kind: "pick", from: apk };
}
