/**
 * The tile history's BACKGROUND recorder (plugin API 2.18; owner 2026-12-05: record also when no phone
 * watches). One timer per plugin whose tile is live and on for at least one repo; each tick runs the
 * registry's own `readTile` path (which joins a read already in flight, so ticks never stack) and then
 * the plugin's `history()` pull. The next tick is armed only after the last one settled: every
 * `everyMs`, or `PLUGIN_TILE_RECORD_IDLE_MS` after a reading with no picture until one comes back.
 * Timers are unref'd, a halted host skips the tick, and a throwing tick is swallowed — it never
 * crashes the host. `sync()` is called whenever which plugins should record may have changed.
 */
import { PLUGIN_TILE_RECORD_DEFAULT_MS, PLUGIN_TILE_RECORD_IDLE_MS, PLUGIN_TILE_RECORD_MIN_MS } from "@waterplane/shared";

/** `WATERPLANE_TILE_RECORD_MS`: unset/unparsable ⇒ the default, 0 ⇒ off, else at least the floor. */
export function tileRecordEvery(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return PLUGIN_TILE_RECORD_DEFAULT_MS;
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || n < 0) return PLUGIN_TILE_RECORD_DEFAULT_MS;
  if (n === 0) return 0;
  return Math.max(PLUGIN_TILE_RECORD_MIN_MS, Math.floor(n));
}

export interface TileRecorderDeps {
  /** ms between ticks; 0 = never record in the background. */
  everyMs: number;
  /** Plugin ids that should record now (active, a tile, on for ≥1 repo). */
  wanted(): string[];
  /** One background reading + history pull; resolves true when the reading had a picture. */
  tick(pluginId: string): Promise<boolean>;
  /** True while the emergency halt holds: the tick is skipped, the timer kept. */
  halted(): boolean;
  idleMs?: number;
  setTimer?(fn: () => void, ms: number): unknown;
  clearTimer?(t: unknown): void;
}

export class TileRecorder {
  /** One record per plugin; a tick re-arms only while ITS record is still the one here. */
  private readonly timers = new Map<string, { t: unknown }>();
  private stopped = false;
  private readonly setT: (fn: () => void, ms: number) => unknown;
  private readonly clearT: (t: unknown) => void;

  constructor(private readonly deps: TileRecorderDeps) {
    this.setT = deps.setTimer ?? ((fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; });
    this.clearT = deps.clearTimer ?? ((t) => clearTimeout(t as NodeJS.Timeout));
  }

  /** The interval the phone is told, or null when nothing records in the background. */
  get everyMs(): number { return this.deps.everyMs; }

  /** Whether `pluginId` has a timer now. */
  running(pluginId: string): boolean { return this.timers.has(pluginId); }

  /** Start a timer for every wanted plugin without one; stop every timer no longer wanted. */
  sync(): void {
    if (this.stopped || this.deps.everyMs <= 0) return;
    let want: Set<string>;
    try { want = new Set(this.deps.wanted()); } catch { return; }
    for (const [id, rec] of this.timers) if (!want.has(id)) { this.clearT(rec.t); this.timers.delete(id); }
    for (const id of want) if (!this.timers.has(id)) this.arm(id, this.deps.everyMs);
  }

  private arm(id: string, ms: number, rec: { t: unknown } = { t: null }): void {
    rec.t = this.setT(() => { void this.run(id, rec); }, ms);
    this.timers.set(id, rec);
  }

  private async run(id: string, rec: { t: unknown }): Promise<void> {
    let hadFrame = true;
    try {
      if (!this.deps.halted()) hadFrame = await this.deps.tick(id);
    } catch { hadFrame = true; /* a throw is not "no picture": keep the normal pace */ }
    // Stopped, or no longer wanted while the tick ran (`sync` removed or replaced the record): no re-arm.
    if (this.stopped || this.timers.get(id) !== rec) return;
    this.arm(id, hadFrame ? this.deps.everyMs : (this.deps.idleMs ?? PLUGIN_TILE_RECORD_IDLE_MS), rec);
  }

  /** Shutdown: every timer cleared, nothing re-armed. */
  stop(): void {
    this.stopped = true;
    for (const rec of this.timers.values()) this.clearT(rec.t);
    this.timers.clear();
  }
}
