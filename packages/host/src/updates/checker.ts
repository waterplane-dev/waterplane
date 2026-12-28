/**
 * The update check: waterplane itself + the plugin catalogue, cached and broadcast.
 *
 * Mirrors `UpdateChecker` (`../update.ts`) in shape: a timer, a cached reading, `onChange`. Differences
 * that matter: the daily timer starts minutes AFTER boot (never in the boot preflight), an on-demand
 * check has a 10-minute floor (the API allows 60 unauthenticated calls an hour), and a FAILED check
 * keeps the previous catalogue and says why in a sentence — `checkedAt` is always the last GOOD check.
 *
 * `status()` re-joins "installed" on every read, so a plugin installed a second ago shows as such
 * without another network call. Nothing here applies anything (CLAUDE.md: nothing applies itself).
 *
 * A desktop that waits before new versions (`wait.ts`): the cache stays what is newest, each check notes
 * when that was first seen, and `status()` cuts it to what has waited. `selfTake` / `pluginTake` say what a
 * tap may install, so the applier never decides it from the raw cache.
 */
import { join } from "node:path";
import { BRAND, checkoutLatestWords, envName, pluginNewer } from "@waterplane/shared";
import type { CatalogEntry, CatalogLatest, UpdatesLastApply, UpdatesStatus } from "@waterplane/shared";
import { env } from "../env.js";
import { readJsonGuarded, writeJsonAtomic } from "../jsonstore.js";
import { fetchCatalog, joinInstalled } from "./catalog.js";
import type { RawCatalogEntry } from "./catalog.js";
import { GithubError, askGithubNow, githubNow } from "./github.js";
import type { InstalledWithUrl } from "./installrecord.js";
import { isOrgUrl, remoteLatest, repoLabel } from "./remote.js";
import { holdSelf, realSelfDeps, recount, selfBase, selfLatest, sightSelf } from "./self.js";
import type { SelfDeps, SelfLatest } from "./self.js";
import { NO_DATE, UpdateWait, hasWaited, pluginSeenId, readyAt, waitRefusal } from "./wait.js";
import type { Seen } from "./wait.js";

export const CHECK_FLOOR_MS = 10 * 60_000;
/** After a FAILED attempt the floor is short: a person who fixed their network and taps "check now" gets a real check. */
export const CHECK_FLOOR_FAILED_MS = 30_000;
export const CHECK_EVERY_MS = 24 * 3_600_000;
export const FIRST_CHECK_DELAY_MS = 5 * 60_000;
export const UPDATES_FILE = "updates.json";

interface Cache {
  checkedAt?: number;
  attemptedAt?: number;
  error?: string;
  raw: RawCatalogEntry[];
  self?: SelfLatest;
  /** Newest at each URL-installed repo outside the org catalogue (or why it could not be read). */
  remote?: Record<string, { latest: CatalogLatest | null; problem?: string }>;
  lastResult?: { ok: boolean; message: string; at: number };
  /** The last apply of any kind (plugin results included), for a phone whose link dropped. */
  lastApply?: UpdatesLastApply;
}

export interface CheckerDeps {
  /** `hostStateDir(root)`: the cache lives at `<stateDir>/updates.json`. */
  stateDir: string;
  installed: () => InstalledWithUrl[];
  /** The synced `updates.autoCheck` setting (default on). */
  autoCheck: () => boolean;
  onChange: (status: UpdatesStatus) => void;
  /** `prev` = the cached catalogue, so an unchanged release is not re-read. */
  fetchCatalog?: (prev: readonly RawCatalogEntry[]) => Promise<RawCatalogEntry[]>;
  /** Newest at a repo outside the org catalogue; default `remote.ts`. */
  remoteLatest?: (url: string, pin: boolean) => Promise<CatalogLatest>;
  self?: SelfDeps;
  /** GitHub's date (`github.ts`), what the days of `wait.ts` are counted by: carried on from its last answer, and asked for now. */
  date?: { now: () => number | null; ask: () => Promise<number | null> };
  now?: () => number;
  firstDelayMs?: number;
}

export const OFF_SENTENCE = `Update checks are switched off on this desktop (${envName("UPDATE_CHECK")}=0).`;

/** `WATERPLANE_UPDATE_CHECK=0` forces every check off, the daily one and a tap alike. */
export const checkForcedOff = (): boolean => { const v = env("UPDATE_CHECK"); return v === "0" || v === "false" || v === "off"; };

/** The synced setting's stored string → on/off; anything unreadable is the default, on. */
export function autoCheckFrom(raw: unknown): boolean {
  return !(raw === "false" || raw === "0" || raw === "off");
}

const newestWords = (l: CatalogLatest): string => (l.kind === "tag" ? l.ref : checkoutLatestWords(1, l.ref));

export class UpdatesChecker {
  private cache: Cache;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  /** How often HEAD moved here: an update can finish while a check is still reading. */
  private moves = 0;
  private readonly path: string;
  private readonly self: SelfDeps;
  private readonly now: () => number;
  private readonly date: NonNullable<CheckerDeps["date"]>;
  private readonly wait: UpdateWait;

  constructor(private deps: CheckerDeps) {
    this.path = join(deps.stateDir, UPDATES_FILE);
    this.self = deps.self ?? realSelfDeps;
    this.now = deps.now ?? Date.now;
    this.date = deps.date ?? { now: githubNow, ask: askGithubNow };
    this.wait = new UpdateWait(deps.stateDir);
    this.cache = readJsonGuarded<Cache>(this.path, { raw: [] }, (v) => !!v && typeof v === "object" && Array.isArray((v as Cache).raw));
  }

  /** The cached reading, with "installed" joined fresh. Never touches the network. */
  status(): UpdatesStatus {
    const c = this.cache;
    const off = checkForcedOff();
    const next = off ? null : this.nextManualCheckAt();
    return {
      self: this.selfRow().info,
      catalog: this.catalogRows(),
      ...(c.checkedAt ? { checkedAt: c.checkedAt } : {}),
      ...(off ? { error: OFF_SENTENCE } : c.error ? { error: c.error } : {}),
      autoCheck: !off && this.deps.autoCheck(),
      wait: { days: this.wait.days },
      ...(c.lastApply ? { lastApply: c.lastApply } : {}),
      ...(next ? { nextCheckAt: next } : {}),
    };
  }

  /** When a manual check is next allowed, or null when it is allowed now. A failed attempt waits less than an ok one. */
  private nextManualCheckAt(): number | null {
    const at = this.cache.attemptedAt;
    if (!at) return null;
    const t = at + (this.cache.error ? CHECK_FLOOR_FAILED_MS : CHECK_FLOOR_MS);
    return t > this.now() ? t : null;
  }

  /**
   * The org catalogue joined with what is installed, plus one row for every manager install that is
   * NOT in it (installed by URL): `source: "manager"`, its `latest` from the cached remote check, or
   * null with a sentence saying why.
   */
  private catalogRows(): CatalogEntry[] {
    const installed = this.deps.installed();
    const rows = joinInstalled(this.cache.raw, installed);
    const seen = new Set(rows.flatMap((r) => (r.installed ? [r.installed.id] : [])));
    for (const i of installed) {
      if (i.source !== "manager" || seen.has(i.id) || !i.url) continue;
      const { url, ...inst } = i;
      const r = this.cache.remote?.[url];
      rows.push({
        repo: repoLabel(url), url, name: i.id, description: "", maturity: "unrated",
        latest: r?.latest ?? null, installed: inst, fromOrg: isOrgUrl(url),
        problems: r?.latest ? [] : [r?.problem ?? "Not checked yet."],
      });
    }
    return this.wait.days ? rows.map((r) => this.holdPlugin(r)) : rows;
  }

  /** For what the screen SAYS: until GitHub was heard (after a restart) this desktop's own clock will do. A tap is held to `date` alone. */
  private shownNow(): number { return this.date.now() ?? this.now(); }

  /** A plugin's newest version that has not waited here yet says so; unlike this product's own row, an older one is not offered instead. */
  private holdPlugin(r: CatalogEntry): CatalogEntry {
    if (!r.latest || !pluginNewer(r)) return r;
    const id = pluginSeenId(r.latest), s = this.wait.plugin(r.repo);
    const seen = s && s.id === id ? s : undefined;
    if (seen && hasWaited(seen, this.wait.days, this.shownNow())) return r;
    return { ...r, waiting: {
      ...(id ? { id } : {}),
      latest: newestWords(r.latest),
      ...(seen ? { seenAt: seen.at, readyAt: readyAt(seen, this.wait.days) } : {}),
    } };
  }

  /** The switch: how many days a new version waits here, 0 = none. What is newest and was never seen while it was on is looked at now, so its days start today. */
  setWait(days: number): void {
    this.wait.setDays(days);
    this.refresh();
    if (!days) return;
    const st = this.status();
    if (!this.cache.self || [st.self, ...st.catalog].some((r) => r.waiting && r.waiting.seenAt === undefined)) void this.check({ force: true });
  }

  /** Before a tap takes what has waited (`selfTake`, `pluginTake`): ask GitHub for the date. */
  async hearDate(): Promise<void> { if (this.wait.days) await this.date.ask(); }

  /**
   * What the button on this product's own row takes. `early` = the version or commit a person was shown and
   * wants today: exactly that. Null = whatever is newest when it runs (a desktop that does not wait).
   * A string refuses, in words.
   */
  selfTake(early?: string): Pick<Seen, "id" | "digest"> | string | null {
    if (early) return this.wait.self.find((s) => s.id === early) ?? { id: early };
    const days = this.wait.days;
    if (!days) return null;
    const now = this.date.now();
    if (now === null) return `${NO_DATE}. Nothing was installed.`;
    const { info, offer } = this.selfRow(now);
    if (offer) return offer;
    return info.waiting ? waitRefusal(info.waiting.latest, days, info.waiting.seenAt) : "The last check found nothing newer, so there is nothing to install.";
  }

  /** May this installed plugin go to its newest version? The refusal in words, or null. `row` is `status()`'s. */
  pluginTake(name: string, row: CatalogEntry | undefined, early?: string): string | null {
    const id = row?.latest ? pluginSeenId(row.latest) : undefined;
    if (early !== undefined) return early === id ? null : `The newest version of ${name} is not the one you were shown any more. Check for updates and look again.`;
    if (!this.wait.days) return null;
    const now = this.date.now();
    if (now === null) return `${NO_DATE}.`;
    // By the ledger, not by the row: one whose commit is not known has no row that waits, and would be fetched as it stands today.
    const known = row && this.wait.plugin(row.repo), seen = known && known.id === id ? known : undefined;
    if (seen && hasWaited(seen, this.wait.days, now)) return null;
    return waitRefusal(row?.latest ? newestWords(row.latest) : `the newest version of ${name}`, this.wait.days, seen?.at);
  }

  /** Daily timer: the first run a few minutes after boot (later if the cache is fresh), then every 24 h. */
  start(): void {
    if (this.timer) return;
    if (this.cache.self?.commit) void this.selfMoved().then(() => this.refresh()); // a checkout pulled by hand and restarted: its cached count is from before
    const since = this.now() - (this.cache.attemptedAt ?? 0);
    const wait = Math.max(this.deps.firstDelayMs ?? FIRST_CHECK_DELAY_MS, CHECK_EVERY_MS - since);
    const arm = (ms: number) => {
      this.timer = setTimeout(() => { void this.check({ timer: true }).finally(() => arm(CHECK_EVERY_MS)); }, ms);
      this.timer.unref?.();
    };
    arm(wait);
  }

  stop(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; }

  /** Broadcast `status()` again (an apply changed what is installed; no network, no floor). */
  refresh(): void { this.deps.onChange(this.status()); }

  /**
   * A checkout's HEAD may have moved: count what the last check read again from where it is now. No network;
   * not readable = left as it was; read by an older host, which kept no commit to count to = the count goes.
   */
  async selfMoved(): Promise<void> {
    this.moves++;
    const mode = this.self.mode(), c = this.cache.self;
    if (mode.kind !== "checkout" || !c || !this.self.ahead) return;
    if (!c.commit) { const { behind: _old, ...rest } = c; this.cache.self = rest; this.persist(); return; }
    try {
      const behind = (await this.self.ahead(mode.root, [c.commit])).get(c.commit) ?? 0;
      const seen = await recount(this.wait.self, mode.root, this.self);
      this.cache.self = { ...c, behind };
      this.persist();
      if (this.wait.self.length) this.wait.setSelf(seen);
    } catch { /* the next check counts again */ }
  }

  /** The row about this product, and what a desktop that waits offers from it. */
  private selfRow(now = this.shownNow()): { info: UpdatesStatus["self"]; offer: Seen | null } {
    const c = this.cache, base = selfBase(this.self), cs = c.self;
    const info: UpdatesStatus["self"] = {
      ...base,
      ...(cs ? { latest: cs.latest, ...(cs.notes ? { notes: cs.notes } : {}) } : {}),
      // `behind` belongs to a checkout only: a cache written by another install mode never carries over.
      ...(base.mode === "checkout" && cs && typeof cs.behind === "number" ? { behind: cs.behind, ...(cs.upstream ? { upstream: cs.upstream } : {}) } : {}),
      ...(c.lastResult ? { lastResult: c.lastResult } : {}),
    };
    if (!this.wait.days) return { info, offer: null };
    const cut = holdSelf(info, cs?.commit, this.wait.self, this.wait.days, now, this.self);
    if (this.date.now() === null) delete cut.info.command; // a tap is held to the date, a pasted command to nothing
    return cut;
  }

  /** Record the receipt of an apply/rollback (P3), kept across a restart. */
  setLastResult(r: { ok: boolean; message: string }): void {
    this.cache.lastResult = { ...r, at: this.now() };
    this.persist();
    this.deps.onChange(this.status());
  }

  /** Record the outcome of ANY apply (plugin install/update, self, restart); persisted and broadcast with the status. */
  setLastApply(r: Omit<UpdatesLastApply, "at">): void {
    this.cache.lastApply = { ...r, at: this.now() };
    this.persist();
    this.deps.onChange(this.status());
  }

  /**
   * Check now. Resolves true when a check RAN (its outcome was broadcast through `onChange`), false
   * when none did — switched off, inside the floor (10 min after an ok attempt, 30 s after a failed one; manual only), or one already running —
   * so the caller can answer the asker from `status()` itself. `force` skips the floor (`setWait`).
   */
  async check(opts: { timer?: boolean; force?: boolean } = {}): Promise<boolean> {
    if (checkForcedOff() || this.running) return false;
    if (opts.timer && !this.deps.autoCheck()) return false;
    const now = this.now();
    if (!opts.timer && !opts.force && this.nextManualCheckAt() !== null) return false;
    this.running = true;
    try { await this.look(now); } finally { this.running = false; }
    this.persist();
    this.deps.onChange(this.status());
    return true;
  }

  private async look(now: number): Promise<void> {
    this.cache.attemptedAt = now;
    const moves = this.moves;
    // The three parts fail independently: a failing part keeps its previous reading and says why in
    // its own sentence; `checkedAt` moves only when all of them were read.
    const fails: string[] = [];
    const why = (e: unknown) => (e instanceof GithubError ? e.message : e instanceof Error ? e.message : String(e)).replace(/\.+$/, "");
    let raw = this.cache.raw, sl = this.cache.self, read = false;
    try { raw = await (this.deps.fetchCatalog ?? ((prev) => fetchCatalog(undefined, prev)))(this.cache.raw); } catch (e) { fails.push(`Could not read the list of plugins: ${why(e)}.`); }
    try { sl = await selfLatest(this.self); read = true; } catch (e) { fails.push(`Could not check for a newer ${BRAND.slug}: ${why(e)}.`); }
    let remote = this.cache.remote;
    try { remote = await this.checkRemotes(raw); } catch (e) { fails.push(`Could not check the plugins installed by address: ${why(e)}.`); }
    const seenAt = this.wait.days ? await this.date.ask() : null; // null = nothing is dated: one carried on from an earlier answer can be behind
    if (this.wait.days && seenAt === null) fails.push(`Could not count the days a new version waits: ${NO_DATE}.`);
    if (read && seenAt !== null) {
      try { this.wait.setSelf(await sightSelf(sl!, this.wait.self, seenAt, this.self)); } catch (e) { fails.push(`Could not count the days of the newest ${BRAND.slug}: ${why(e)}.`); }
    }
    this.cache = { ...this.cache, raw, self: sl, remote, ...(fails.length ? { error: fails.join(" ") } : { checkedAt: now, error: undefined }) };
    if (this.moves !== moves) await this.selfMoved();
    if (seenAt !== null) {
      // The rows of the reading just stored; a plugin that could not be read keeps what is known of it.
      this.wait.setPlugins(new Map(this.catalogRows().filter((r) => r.installed?.source === "manager").map((r) => [r.repo, r.latest ? pluginSeenId(r.latest) : undefined])), seenAt);
    }
  }

  /** Each URL-installed plugin the org catalogue does not hold: one failure is that row's sentence, never the check's. */
  private async checkRemotes(raw: readonly RawCatalogEntry[]): Promise<NonNullable<Cache["remote"]>> {
    const out: NonNullable<Cache["remote"]> = {};
    const inOrg = new Set(joinInstalled(raw, this.deps.installed()).flatMap((r) => (r.installed ? [r.installed.id] : [])));
    for (const i of this.deps.installed()) {
      if (i.source !== "manager" || !i.url || inOrg.has(i.id) || out[i.url]) continue;
      try { out[i.url] = { latest: await (this.deps.remoteLatest ?? remoteLatest)(i.url, this.wait.days > 0) }; } catch (e) {
        out[i.url] = { latest: null, problem: `Could not check ${i.url} for a newer version: ${e instanceof Error ? e.message.replace(/\.+$/, "") : String(e)}.` };
      }
    }
    return out;
  }

  private persist(): void {
    try { writeJsonAtomic(this.path, this.cache); } catch { /* a cache that cannot be written is re-read next check */ }
  }
}
