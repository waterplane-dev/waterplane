/**
 * The per-repo health index, kept current without being asked.
 *
 * The pure arithmetic is `shared/healthindex.ts`; this is the plumbing around
 * it: where the series file is, when the engine is run again, what is cached
 * for `/api/repos`, and the one push a called move earns.
 *
 *  - **Weekly refresh.** An hourly sweep runs `refreshRepoHealth` for every repo
 *    whose last host refresh is over 7 days old — SEQUENTIALLY, never two
 *    engines at once.
 *  - **A repo with no series is measured by the same sweep** (owner 2026-11-23:
 *    the readings show without setting anything up). It runs `update` ONLY and
 *    stays that way on the weekly runs until a person taps refresh: `narrate`
 *    and `html` write into the outbox, and nobody asked for those. The state dir
 *    is ignored locally first (`stateignore.ts`), a repo whose "Repo health
 *    series" offer was declined is left alone, and the first reading never
 *    pushes: its last week's marks are stored as already said.
 *  - **Boot computes without refreshing**, so the chip has a value at once.
 *  - **`/api/repos` reads the cache only** (`summaryFor`); the engine never runs
 *    in a request path. Unknown ⇒ absent, never 0. The cache is keyed to the
 *    series file's mtime+size: the file is also rewritten from OUTSIDE this
 *    host (a CLI re-cut, the VS Code extension), and a chip cached at boot
 *    then read "Health 112" beside an index view computing 98 off the file.
 *    A changed stamp re-derives the index from the file (one stat per call,
 *    no engine run).
 *  - **One push per repo per week**: `(week, kind)` last notified is persisted
 *    in `<STATE_DIR>/healthindex.json`, so a restart does not re-fire.
 *  - **A NEW severe alert pushes once** (see `maybeNotifySevere`): keyed
 *    `(week, alert:subject)` in the same state file, written before the push.
 *  - Failures degrade to absent + a reason, logged once; no push on error.
 *  - `WATERPLANE_HEALTH_WEEKLY=0` stops the refresh and the push (the chip and
 *    the route still read whatever series exists).
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  BRAND, LEGACY, healthIndexResponseOf, linesOfBytes, logTag, repoHealthIndexOf,
  type HealthIndexResponse, type NotifyOpen, type RepoHealthIndex,
} from "@waterplane/shared";
import { hostStateDir } from "./branddirs.js";
import { contextLimitsFor } from "./compliance.js";
import { discoverTargets } from "./repos.js";
import { canReadRepoHealth, refreshRepoHealth, resolveRepoHealthEngine } from "./repohealth.js";
import { engineApproved } from "./repohealthapproval.js";
import { env } from "./env.js";
import { readJsonGuarded, writeJsonAtomic } from "./jsonstore.js";
import { optInChoices } from "./setupprefs.js";
import { ensureStateDirIgnored } from "./stateignore.js";

const SWEEP_MS = Math.max(5_000, Number(env("HEALTH_SWEEP_MS") || 60 * 60_000));
/** A repo is refreshed when its last refresh is older than this. */
export const HEALTH_REFRESH_MS = 7 * 24 * 60 * 60_000;
/** After a refresh that did not succeed, wait this long before trying that repo again. */
const RETRY_MS = 6 * 60 * 60_000;
export const SERIES_FILE = "repohealth.jsonl";
/** Rows exist and size was measured, but none carries `lineMean`: an older engine wrote the series. */
export const STALE_ENGINE_REASON =
  `this series was measured by an older engine (size has no line-weighted mean) and needs re-measuring: rm <repo>/${BRAND.stateDirName}/repohealth.jsonl && node tools/repohealth.mjs update --root=<repo>`;

export interface HealthWatchDeps {
  root: string;
  /** Primary worktrees to consider. */
  repos(): Promise<{ id: string; repoName: string; worktreePath: string }[]>;
  /** Run the engine for one worktree; true when it finished cleanly. `measureOnly`
   *  = the `update` step alone, for a repo no person has ever refreshed. */
  refresh(wt: string, measureOnly: boolean): Promise<boolean>;
  /** May a repo with no series be measured for the first time? Default: yes. */
  mayStart?(wt: string): boolean;
  /** The context-weight warn line for this repo, or null. */
  warnChars(wt: string): number | null;
  notify(kind: "health", p: { title: string; body: string; tag: string; open: NotifyOpen }): void;
  now?(): number;
  /** The series file's text or its lines, or null when there is none. Default: the real file. */
  readSeries?(wt: string): string | Iterable<string> | null;
  /** A cheap stamp of the series file (mtime+size), or null when there is
   *  none; a change makes `summaryFor` re-derive. Default: `stat` of the real file. */
  seriesStamp?(wt: string): string | null;
  /** Default: `WATERPLANE_HEALTH_WEEKLY !== "0"`. */
  enabled?(): boolean;
  /** The state file; default `<STATE_DIR>/healthindex.json`. */
  statePath?: string;
}

interface Stored { lastRefresh?: number; /** Only ever measured by the sweep, never by a tap: the sweep runs `update` alone. */ auto?: true; notified?: string; /** `<week>:alert:<subject>` keys already pushed (current week only). */ alerted?: string[] }

/** The series file for a worktree: current state dir name first, then each legacy one. */
export function seriesPathOf(wt: string): string | null {
  for (const d of [BRAND.stateDirName, ...LEGACY.map((l) => l.stateDirName)]) {
    const p = join(wt, d, SERIES_FILE);
    if (existsSync(p)) return p;
  }
  return null;
}

function readSeriesFile(wt: string): Iterable<string> | null {
  const p = seriesPathOf(wt);
  if (!p) return null;
  try { return linesOfBytes(readFileSync(p)); } catch { return null; }
}

function seriesStampOf(wt: string): string | null {
  const p = seriesPathOf(wt);
  if (!p) return null;
  try { const st = statSync(p); return `${st.mtimeMs}:${st.size}`; } catch { return null; }
}

const keyOf = (wt: string): string => { try { return realpathSync(wt); } catch { return wt; } };

export class HealthWatch {
  private state = new Map<string, Stored>();
  private cache = new Map<string, RepoHealthIndex>();
  /** The series stamp each cache entry was derived from ("none" = no file). */
  private stamps = new Map<string, string>();
  private lastAttempt = new Map<string, number>();
  private logged = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private sweeping = false;
  private path: string;

  constructor(private deps: HealthWatchDeps) {
    this.path = deps.statePath ?? join(hostStateDir(deps.root), "healthindex.json");
    const raw = readJsonGuarded<any>(this.path, null);
    for (const [wt, v] of Object.entries<any>(raw?.repos ?? {})) {
      if (!v || typeof v !== "object") continue;
      this.state.set(wt, {
        lastRefresh: Number.isFinite(v.lastRefresh) ? v.lastRefresh : undefined,
        auto: v.auto === true ? true : undefined,
        notified: typeof v.notified === "string" ? v.notified : undefined,
        alerted: Array.isArray(v.alerted) ? v.alerted.filter((x: unknown) => typeof x === "string") : undefined,
      });
    }
  }

  private now(): number { return (this.deps.now ?? Date.now)(); }
  private weekly(): boolean { return (this.deps.enabled ?? (() => env("HEALTH_WEEKLY") !== "0"))(); }
  private text(wt: string): string | Iterable<string> | null { return (this.deps.readSeries ?? readSeriesFile)(wt); }
  private stamp(wt: string): string {
    try { return (this.deps.seriesStamp ?? seriesStampOf)(wt) ?? "none"; } catch { return "none"; }
  }

  /** Compute from existing series for every repo, WITHOUT refreshing; then start the sweep. */
  async start(): Promise<void> {
    if (this.timer) return;
    this.timer = setInterval(() => void this.sweep(), SWEEP_MS);
    this.timer.unref?.();
    try {
      for (const r of await this.deps.repos()) this.recompute(r.worktreePath);
    } catch (e) { this.logOnce("boot", e); }
    void this.sweep();
  }

  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  /**
   * The summary for `/api/repos`, or undefined. Served from the cache while the
   * series file is the one it was derived from; re-derived from the file (no
   * engine) when its stamp moved since — never a number older than the file.
   */
  summaryFor(wt: string): RepoHealthIndex | undefined {
    const k = keyOf(wt);
    if (this.stamps.get(k) !== this.stamp(wt)) this.recompute(wt);
    return this.cache.get(k);
  }

  /** The whole answer for the route, computed from the series file now (cheap, no engine). */
  respond(wt: string): HealthIndexResponse {
    const lr = this.state.get(keyOf(wt))?.lastRefresh;
    const lastRefresh = lr ? new Date(lr).toISOString() : null;
    try {
      return healthIndexResponseOf(this.text(wt), {
        warnChars: this.deps.warnChars(wt), now: this.now(), lastRefresh,
        noSeries: "this repo has no repo-health series yet", staleEngine: STALE_ENGINE_REASON,
      });
    } catch (e) {
      this.logOnce(wt, e);
      return { series: null, move: null, words: null, lastRefresh, reason: "the series could not be read" };
    }
  }

  /** Recompute one repo's cache from its series file. Returns the response used. */
  recompute(wt: string): HealthIndexResponse {
    const k = keyOf(wt);
    // Stamp BEFORE reading: a write landing mid-read leaves a stale stamp, so
    // the next call re-derives rather than keeping the half-old answer.
    this.stamps.set(k, this.stamp(wt));
    const r = this.respond(wt);
    const s = repoHealthIndexOf(r.series, r.move);
    if (s) this.cache.set(k, s); else this.cache.delete(k);
    return r;
  }

  /**
   * One push when the latest scored week has a severe alert subject the previous
   * scored week did not. Silent on the first scored week (no previous point) and
   * for a repo severe all along (the previous point is computed from the same
   * rows, so a re-measured history never reads as news). Sent together with a
   * move in the same sweep (`maybeNotify`); worst first.
   */
  private maybeNotifySevere(wt: string, r: HealthIndexResponse): { title: (name: string) => string; texts: string[] } | null {
    if (!this.weekly() || !r.series) return null;
    const pts = r.series.points;
    const last = pts[pts.length - 1];
    const prev = pts[pts.length - 2];
    if (!last || !prev) return null;
    // A gap week is a central or prereg definition change: its alerts are the new
    // definition's first reading, not news about the repo.
    if (last.gap) return null;
    const was = new Set(prev.alerts.filter((a) => a.level === "severe").map((a) => a.subject));
    const k = keyOf(wt);
    const st = this.state.get(k) ?? {};
    const done = new Set((st.alerted ?? []).filter((x) => x.startsWith(`${last.week}:`)));
    const fresh = last.alerts
      .filter((a) => a.level === "severe" && !was.has(a.subject) && !done.has(`${last.week}:alert:${a.subject}`))
      .sort((a, b) => a.score - b.score);
    if (!fresh.length) return null;
    // Remember BEFORE sending: a crash between the two loses a push, never repeats one.
    for (const a of fresh) done.add(`${last.week}:alert:${a.subject}`);
    this.state.set(k, { ...st, alerted: [...done] });
    this.persist();
    return { title: (name) => `${name}: severe health warning`, texts: fresh.map((a) => a.text) };
  }

  /**
   * ONE push per repo per sweep, because both kinds share a tag and the later
   * would silently replace the earlier. A new severe alert leads (title, its
   * texts), and a called move's body follows it; either alone is sent as itself.
   */
  private maybeNotify(wt: string, repoId: string, repoName: string, r: HealthIndexResponse): void {
    const { move, severe } = this.marksOf(wt, repoName, r);
    const tag = `health:${repoId}`;
    // A tap lands on this repo's health chart, never on the bare launcher.
    const open: NotifyOpen = { to: "repohealth", repoId };
    if (severe) {
      const body = [...severe.texts, ...(move ? [move.body] : [])].join("\n");
      this.deps.notify("health", { title: severe.title(repoName), body, tag, open });
    } else if (move) {
      this.deps.notify("health", { title: move.title, body: move.body, tag, open });
    }
  }

  /** What is news now, REMEMBERED as said. The caller sends it, or (a first reading) does not. */
  private marksOf(wt: string, repoName: string, r: HealthIndexResponse) {
    return { move: this.maybeNotifyMove(wt, repoName, r), severe: this.maybeNotifySevere(wt, r) };
  }

  private maybeNotifyMove(wt: string, repoName: string, r: HealthIndexResponse): { title: string; body: string } | null {
    if (!this.weekly() || !r.series || !r.move?.kind || !r.words) return null;
    const week = r.series.points[r.series.points.length - 1]?.week;
    if (!week) return null;
    const k = keyOf(wt);
    const mark = `${week}:${r.move.kind}`;
    const st = this.state.get(k) ?? {};
    if (st.notified === mark) return null;
    // Remember BEFORE sending: a crash between the two loses a push, never repeats one.
    this.state.set(k, { ...st, notified: mark });
    this.persist();
    const title = r.words.title.includes(repoName) ? r.words.title : `${repoName}: ${r.words.title}`;
    return { title, body: r.words.body };
  }

  /** Whether a repo with a series is due its weekly engine run. */
  due(wt: string): boolean {
    const k = keyOf(wt);
    const now = this.now();
    const last = this.state.get(k)?.lastRefresh;
    if (last !== undefined && now - last <= HEALTH_REFRESH_MS) return false;
    const tried = this.lastAttempt.get(k);
    return !(tried !== undefined && now - tried < RETRY_MS);
  }

  /** Note that a refresh succeeded (the manual route: `byPerson`) and recompute. */
  refreshed(wt: string, byPerson = true): HealthIndexResponse {
    const k = keyOf(wt);
    const st = this.state.get(k);
    this.state.set(k, { ...st, lastRefresh: this.now(), auto: byPerson ? undefined : st?.auto });
    this.persist();
    return this.recompute(wt);
  }

  async sweep(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const repos = await this.deps.repos();
      for (const r of repos) {
        const wt = r.worktreePath;
        try {
          const k = keyOf(wt);
          const first = this.text(wt) === null;
          if (first) this.cache.delete(k);
          const may = !first || (this.deps.mayStart?.(wt) ?? true);
          if (may && this.weekly() && this.due(wt)) {
            this.lastAttempt.set(k, this.now());
            // Before the run: one killed half-way has still written a series.
            if (first) { this.state.set(k, { ...this.state.get(k), auto: true }); this.persist(); }
            let ok = false;
            try { ok = await this.deps.refresh(wt, this.state.get(k)?.auto === true); } catch (e) { this.logOnce(wt, e); }
            if (ok) this.refreshed(wt, false);
          }
          if (first) {
            // A first reading is no news: store this week's marks, send nothing.
            if (this.text(wt) !== null) this.marksOf(wt, r.repoName, this.recompute(wt));
            continue;
          }
          this.maybeNotify(wt, r.id, r.repoName, this.recompute(wt));
        } catch (e) { this.logOnce(wt, e); }
      }
    } catch (e) { this.logOnce("sweep", e); } finally { this.sweeping = false; }
  }

  private logOnce(key: string, e: unknown): void {
    if (this.logged.has(key)) return;
    this.logged.add(key);
    console.log(`${logTag} health index · ${key}: ${e instanceof Error ? e.message : String(e)}`);
  }

  private persist(): void {
    try {
      mkdirSync(hostStateDir(this.deps.root), { recursive: true });
      const repos: Record<string, Stored> = {};
      for (const [k, v] of this.state) repos[k] = v;
      writeJsonAtomic(this.path, { version: 1, repos }, { space: 2 });
    } catch { /* an unwritable state dir means a re-notify after a restart, not a crash */ }
  }
}

/** The production wiring: the real discovery, engine and context-weight line. */
export function createHealthWatch(root: string, notify: HealthWatchDeps["notify"]): HealthWatch {
  return new HealthWatch({
    root, notify,
    repos: async () => (await discoverTargets(root)).filter((t) => t.isPrimary && t.kind !== "workspace").map((t) => ({ id: t.id, repoName: t.displayName || t.repoName /* the name a push SAYS; the id is the key */, worktreePath: t.worktreePath })),
    mayStart: (wt) => canReadRepoHealth(wt) && optInChoices(wt)["repo-health"] !== "declined",
    refresh: async (wt, measureOnly) => {
      // A repo's own committed engine never runs unapproved: skip, don't throw.
      // (The bundled engine's refresh drops the repo's own commands by itself.)
      if (resolveRepoHealthEngine(wt)?.kind === "repo" && !engineApproved(wt, root)) return false;
      if (measureOnly && !(await ensureStateDirIgnored(wt))) return false;
      return (await refreshRepoHealth(wt, { root }, null, { measureOnly })).last?.ok === true;
    },
    warnChars: (wt) => contextLimitsFor(wt).effective.maxChars ?? null,
  });
}
