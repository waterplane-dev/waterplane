/**
 * **What is under way for each app, and the calls that move it on** — the stores and the boot half of
 * `appFlow.ts` (which decides everything and is what the tests run).
 *
 * It runs from the manifest's `boot`, with no sheet mounted: a build takes minutes, and the person was told
 * they can leave. A tap here is the only thing that starts an install or a build. The one thing that follows by
 * itself is the last step of that same tap (fetch, then install), and *installing is the yes* (`appSwitch.ts`).
 */
import {
  core, createStore, deviceId, fetchBuild, fireFateNow, phoneDownloads, stopFetch, repoBuilds, shellInstall, watchConnStatus, watchFires,
  watchPullRecords, type InstallCaps, type PullRecord,
} from "@waterplane/sdk";
import { appList, nameFamilies, rowAt, type AppBuild, type AppRow } from "./appList.ts";
import { apkOf, isHere, minePkgs, nextMove, whoseFile, type BuildWant, type Want } from "./appFlow.ts";
import { noteInstalls, switchOn } from "./appSwitch.ts";
import { facts, installLog, mem } from "./state.ts";
import { refreshFacts } from "./facts.ts";
import { refreshSources, sources } from "./installedNow.ts";

/** Updates tapped for, by the row's key. */
export const wants = createStore<ReadonlyMap<string, Want>>(new Map());
/** Builds started from an app's page, by the row's key. */
export const builds = createStore<ReadonlyMap<string, BuildWant>>(new Map());

let records: readonly PullRecord[] = [];
let caps: InstallCaps | null = null;

function setWant(key: string, w: Want | null): void {
  const next = new Map(wants.get());
  if (w) next.set(key, w); else next.delete(key);
  wants.set(next);
  tick();
}
function setBuild(key: string, b: BuildWant | null): void {
  const next = new Map(builds.get());
  if (b) next.set(key, b); else next.delete(key);
  builds.set(next);
  mem.write("builds", [...next]);
  tick();
}

// ── an update ─────────────────────────────────────────────────────────

const words = (e: unknown): string => (e instanceof Error && e.message ? e.message : "this phone's installer did not answer");

/** Put this build on the phone: fetched first where it is not here, then installed. */
export function putOn(key: string, b: AppBuild): void {
  const at = Date.now();
  const recId = b.rec && isHere(b.rec) ? b.rec.item.id
    : b.repoId && b.relPath ? fetchBuild({ repoId: b.repoId, repoDir: b.rec?.item.repoDir, repoName: b.rec?.item.repoName, relPath: b.relPath, name: b.name, size: b.size, mtime: b.at })
      : b.rec?.item.id;
  if (!recId) return;
  setWant(key, { recId, at });
  drive();
}

/**
 * "Updates by itself", switched on by a tap: a build that already waits goes on now, since a switch that is on
 * beside an update that waits for a tap would say two things. False = the desktop did not take it.
 */
export async function turnOn(rows: readonly AppRow[]): Promise<boolean> {
  const all = await switchOn(rows);
  const allowed = shellInstall.allowed();
  // This app last: installing it restarts the page.
  const waiting = rows.filter((r) => r.next && r.state === "update" && r.pkg && allowed.includes(r.pkg))
    .sort((a, b) => Number(a.pkg === caps?.self) - Number(b.pkg === caps?.self));
  for (const r of waiting) if (r.next) putOn(r.key, r.next);
  return all;
}

/** Stop a download on its way. What arrived is kept, so the same button later goes on from there. */
export function stopUpdate(row: AppRow, recId: string): void {
  for (const k of [row.key, ...(row.was ?? [])]) if (wants.get().has(k)) setWant(k, null);
  stopFetch(recId);
}

/** Ask Android's question again (it was closed, or never seen). */
export function askAgain(key: string, recId: string): void {
  setWant(key, { recId, at: Date.now(), sentAt: Date.now() });
  void shellInstall.install(recId).catch((e: unknown) => setWant(key, { recId, at: Date.now(), error: words(e) }));
}

/** How long a sentence stays on an app that is up to date. */
const SAID_MS = 10 * 60_000;

function driveWants(rowOf: (key: string) => AppRow | undefined): void {
  const now = Date.now();
  for (const [key, w] of wants.get()) {
    const rec = records.find((r) => r.item.id === w.recId);
    if (rec && !w.doneAt && isHere(rec)) { setWant(key, { ...w, doneAt: now }); continue; }
    const row = rowOf(key);
    // Up to date after all: the sentence has nothing left to say. "That file is another app" has: it is why nothing changed.
    if (w.error && row?.state === "ok" && (whoseFile(rec, row) !== "other" || now - w.at > SAID_MS)) { setWant(key, null); continue; }
    if (rec && isHere(rec) && !w.error && !w.sentAt && whoseFile(rec, row) === "other") {
      // Read on this phone, it turned out to be another app: it is in the list by its own name, and is not put on by this one's tap.
      const other = rec.pkgLabel || rec.pkg;
      if (w.built) { setWant(key, null); wrongButton(key, w.built, other); }
      else setWant(key, { ...w, at: now, error: `That file is another app: ${other}. It was not installed.` });
      continue;
    }
    // The shell installs an update itself only for an app that is on its list and already on the phone.
    const shellWill = !!row?.auto && row.installed && !!caps?.canInstall && w.doneAt !== undefined && w.doneAt > w.at + 500;
    const move = nextMove(w, rec, shellWill, now);
    if (move === "over") setWant(key, null);
    else if (move === "silent") setWant(key, { ...w, sentAt: undefined, error: "The phone did not say how the install went. Try again." });
    else if (move === "unnamed") setWant(key, { ...w, error: "The phone could not tell which app this file is, so it was not installed. You can still install it from Downloads." });
    else if (move === "gone") setWant(key, { ...w, error: "The download was removed before it was done. Try again." });
    else if (move === "install") {
      setWant(key, { ...w, sentAt: now });
      void shellInstall.install(w.recId).catch((e: unknown) => { setWant(key, { ...w, error: words(e) }); });
    }
  }
}

// ── a build ───────────────────────────────────────────────────────────

/** Run a repo's button for this app. */
export function buildApp(row: AppRow, button: { id: string; name: string }): void {
  const f = row.facts;
  if (!f) return;
  mem.write("buttons", { ...mem.read<Record<string, string>>("buttons", {}), [row.key]: button.id });
  const ackId = repoBuilds.run(f.repoDir, button.id);
  setBuild(row.key, {
    repoId: f.repoId, repoDir: f.repoDir, repoName: f.repoName, buildId: button.id, buildName: button.name, pkg: row.pkg, at: Date.now(),
    ...(ackId ? { ackId } : { error: "This app cannot start builds." }),
  });
}
/** The button the person last used for this app. */
export function usedButton(row: AppRow): string | undefined {
  const by = mem.read<Record<string, string>>("buttons", {});
  return [row.key, ...(row.was ?? [])].map((k) => by[k]).find(Boolean);
}
export function dropBuild(row: AppRow): void { for (const k of [row.key, ...(row.was ?? [])]) if (builds.get().has(k)) setBuild(k, null); }

/** The button made some other app. It is forgotten, so the next tap asks again where there is a choice. */
function wrongButton(key: string, b: BuildWant, other?: string): void {
  const { [key]: _gone, ...rest } = mem.read<Record<string, string>>("buttons", {});
  mem.write("buttons", rest);
  setBuild(key, { ...b, error: `"${b.buildName}" made another app${other ? ` (${other})` : ""}, not this one.` });
}

/** This connection: since when it is open (a build tapped offline starts only then, however long ago the tap was), and the runs
 *  this phone does not know with the time the desktop was asked about each. */
const link = { since: 0, missing: new Map<string, number>() };
/** A desktop that was asked and does not name a run within this has forgotten it. */
const FORGOT_MS = 60_000;

function driveBuilds(rowOf: (key: string) => AppRow | undefined): void {
  const now = Date.now();
  for (const [key, b] of builds.get()) {
    if (b.error) { if (now - b.at > 24 * 3_600_000) setBuild(key, null); continue; }
    if (!b.runId) {
      const fate = b.ackId ? fireFateNow(b.ackId) : null;
      if (fate?.kind === "acked" && fate.runId) { setBuild(key, { ...b, runId: fate.runId }); continue; }
      if (fate?.kind === "refused" || fate?.kind === "dropped") {
        setBuild(key, { ...b, error: fate.reason ? `The desktop did not start the build: ${fate.reason.replace(/\.$/, "")}.` : "The build was not started." });
        // Refused is final, and said here with the button to try again: its row would stand in the send queue as a stuck send of words nobody typed.
        // After this very receipt: until it is through, a row the background link sent still counts as on its way, and stays.
        const { ackId } = b;
        if (fate.kind === "refused" && ackId) queueMicrotask(() => core().queue.verbs.removeQueued(ackId));
        continue;
      }
      if (fate?.kind === "pending") continue;
      // The page was loaded anew since the tap, so its receipt is gone: the run is known by its button and its time.
      const run = repoBuilds.runs().find((r) => r.repoDir === b.repoDir && r.buildId === b.buildId && r.startedAt > b.at - 5000);
      if (run) setBuild(key, { ...b, runId: run.runId });
      else if (now - Math.max(b.at, link.since) > 5 * 60_000 && core().conn.status === "open") setBuild(key, { ...b, error: "The build was not started." });
      continue;
    }
    const run = repoBuilds.runs().find((r) => r.runId === b.runId);
    if (!run) {
      if (core().conn.status !== "open") continue;
      const since = link.missing.get(b.runId);
      if (since === undefined) { link.missing.set(b.runId, now); repoBuilds.ask(b.repoDir); }
      else if (now - since > FORGOT_MS) setBuild(key, { ...b, runId: undefined, error: "The desktop does not remember how this build ended." });
      continue;
    }
    link.missing.delete(b.runId);
    if (run.status === "running") continue;
    if (run.status === "failed") { setBuild(key, { ...b, error: "The build failed." }); continue; }
    if (run.status === "cancelled") { setBuild(key, { ...b, error: "The build was stopped." }); continue; }
    const row = rowOf(key);
    const mine = minePkgs(row, b.pkg);
    const others = (facts.get().apps ?? []).filter((f) => f.repoId === b.repoId).flatMap((f) => [f.pkg ?? "", ...(f.variants ?? [])]).filter((p) => p && !mine.includes(p));
    const apk = apkOf(run, mine, others, nameFamilies(installLog.get().doc.entries, records), b.repoName);
    if (apk === "none") { setBuild(key, { ...b, error: "The build finished, but it made no app file." }); continue; }
    if (apk === "other") { wrongButton(key, b); refreshFacts(true); continue; }
    if (apk.stale && row?.state === "ok") { setBuild(key, { ...b, error: "Nothing changed since the build you have." }); refreshFacts(true); continue; }
    setBuild(key, null); // before the fetch: starting a download tells this module at once
    const recId = fetchBuild({ repoId: apk.repoId, repoDir: b.repoDir, repoName: b.repoName, relPath: apk.relPath, name: apk.name, size: apk.size, mtime: apk.mtime });
    // Switched on, it installs by itself: the shell does it, and the want is the fallback. Off, it waits for the tap.
    if (row?.auto && row.installed) setWant(key, { recId, at: now, built: b });
    refreshFacts(true);
  }
}

// ── the boot ──────────────────────────────────────────────────────────

/** The rows with no screen mounted. */
export function rowsNow(): AppRow[] {
  return appList({
    facts: facts.get().apps, records, log: installLog.get().doc.entries, me: deviceId(), allow: shellInstall.allowed(),
    caps: caps ?? { supported: true, canInstall: true, silent: true }, sources: sources.get(), phoneOn: phoneDownloads.on(), now: Date.now(),
  });
}

/** One look at a time: a step that starts a download or an install is told of it while it is still running. */
const looking = { now: false, again: false };
function drive(): void {
  if (looking.now) { looking.again = true; return; }
  looking.now = true;
  try {
    // Bounded: whatever is still open after a few rounds is looked at again a second later (`tick`).
    for (let n = 0; n === 0 || (looking.again && n < 5); n++) { looking.again = false; look(); }
  } finally { looking.now = false; }
}
function look(): void {
  if (!wants.get().size && !builds.get().size) return;
  const rows = rowsNow();
  const rowOf = (key: string) => rowAt(rows, key);
  // An app that got its real name takes along what is under way for it.
  for (const [key, w] of wants.get()) { const to = rowOf(key)?.key; if (to && to !== key && !wants.get().has(to)) { setWant(key, null); setWant(to, w); } }
  for (const [key, b] of builds.get()) { const to = rowOf(key)?.key; if (to && to !== key && !builds.get().has(to)) { setBuild(key, null); setBuild(to, b); } }
  driveBuilds(rowOf);
  driveWants(rowOf);
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** Is anything still moving? A sentence that waits to be read needs no clock. */
const moving = (): boolean => [...wants.get().values(), ...builds.get().values()].some((x) => !x.error);
/** While something is under way it is looked at every second: an installer that says nothing changes no record. */
function tick(): void {
  if (timer || !moving()) return;
  timer = setTimeout(() => { timer = null; drive(); tick(); }, 1000);
}

/** Attach to the downloads, the builds and the link, once for the page's life. Returns the cleanup. */
export function startAppRuns(): () => void {
  if (!shellInstall.supported()) return () => undefined;
  const kept = mem.read<[string, BuildWant][]>("builds", []);
  if (Array.isArray(kept) && kept.length) builds.set(new Map(kept));
  void shellInstall.status().then((s) => {
    caps = s.caps;
    // An installer file is of no use once its app is on the phone: always cleared, and no switch about it.
    if (s.cleanup === false) void shellInstall.setCleanAfterInstall(true).catch(() => undefined);
    firsts();
  });
  const firsts = () => {
    const f = facts.get().apps;
    if (!caps || !f || !installLog.get().toldAt) return; // not known yet what was here before
    noteInstalls({ records, log: installLog.get().doc.entries, caps, rows: rowsNow(), online: core().conn.status === "open" });
  };
  // A run that ended with an app file: the repos are read again, so its row knows the new build.
  let ended = "";
  const noteRuns = () => {
    const now = repoBuilds.runs().filter((r) => r.status === "done" && r.artifacts?.some((a) => /\.apk$/i.test(a.name))).map((r) => r.runId).join();
    if (now === ended) return;
    ended = now;
    refreshFacts(true);
  };
  let done = "";
  const offs = [
    watchPullRecords((r) => {
      records = r;
      // A finished download or install changes what the desktop's newest build is worth here.
      const now = r.filter((x) => /\.apk$/i.test(x.item.name)).map((x) => `${x.item.id}${x.state === "done" ? 1 : 0}${x.install ?? ""}`).join();
      if (now !== done) { done = now; refreshSources(records); firsts(); }
      drive();
    }),
    installLog.subscribe(() => { refreshSources(records); firsts(); }), facts.subscribe(() => { refreshSources(records); firsts(); }),
    watchFires(drive), repoBuilds.watch(() => { drive(); noteRuns(); }),
    watchConnStatus((s) => {
      if (s !== "open") return;
      link.since = Date.now();
      link.missing.clear();
      // The end of a run is said once. One that ended while this phone was away still reads "running" here, so every build is asked for again.
      for (const dir of new Set([...builds.get().values()].filter((b) => !b.error).map((b) => b.repoDir))) repoBuilds.ask(dir);
      refreshFacts();
      firsts();
      drive();
    }),
  ];
  // An app can be uninstalled or updated elsewhere: coming back is when that shows.
  const back = () => { if (document.visibilityState === "visible") refreshSources(records); };
  document.addEventListener("visibilitychange", back);
  link.since = Date.now();
  drive();
  tick();
  return () => { document.removeEventListener("visibilitychange", back); for (const off of offs) off(); if (timer) clearTimeout(timer); timer = null; };
}
