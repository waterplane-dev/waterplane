/**
 * What each of the host's own AI features cost: one row per hour, feature and model, in
 * `own-spend.json`. Two ways in, and a call takes exactly one: the headless seam
 * (`sidecar/sidecarclaude.ts`, a request that names its `feature`) and `Meter.record` (plugins and the
 * prompt router, which count their own calls).
 *
 * The dollars are the CLI's own `total_cost_usd` where the call carried it. Without it they are worked
 * out from the tokens; where even the cached part is unknown the input is priced as a 1-hour cache
 * write, which is how the CLI bills a one-off `-p` call, and the row says so (`est`).
 *
 * The first start reads the past back once: `usage-meter.json` at once, the CLI's own logs in the
 * background (`ownspend/pastcalls.ts`), both only up to that start (`since`), so no call is counted twice.
 */
import { join } from "node:path";
import { costOf, type MeterEvent, type OwnSpendDoc, type OwnSpendRow } from "@waterplane/shared";
import { hostStateDir } from "./branddirs.js";
import { isPlainObject, readJsonGuarded, writeJsonAtomic } from "./jsonstore.js";
import { readPastCalls } from "./ownspend/pastcalls.js";
import { slot } from "./slot.js";

export interface OwnCall {
  feature: string;
  model: string;
  inTok: number;
  outTok: number;
  cacheRead: number;
  cacheWrite: number;
  /** The 1-hour part of `cacheWrite`, where it was read. Absent = all of it. */
  cacheWrite1h?: number;
  usd?: number;
  /** `inTok` may hold cached tokens. */
  est?: boolean;
  ts: number;
}

const HOUR = 3_600_000;
/** What a bare alias meant when these calls ran; only for a call that reports no dollars. */
const ALIAS: Record<string, string> = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-6", opus: "claude-opus-5-6" };

interface Stored { since: number; past?: boolean; rows: OwnSpendRow[] }

export class OwnSpend {
  private s: Stored;
  private at = new Map<string, OwnSpendRow>();
  private readonly path: string;

  constructor(root: string, readonly enabled: boolean, metered: readonly MeterEvent[] = [], now = Date.now()) {
    this.path = join(hostStateDir(root), "own-spend.json");
    const old = enabled ? readJsonGuarded<Stored | null>(this.path, null, (v) => isPlainObject(v) && Array.isArray((v as Stored).rows)) : null;
    this.s = old ?? { since: now, rows: [] };
    for (const r of this.s.rows) this.at.set(keyOf(r.t, r.f, r.m), r);
    if (!old) for (const e of metered) this.add(meteredCall(e));
  }

  /** One call, now. */
  record(c: OwnCall): void {
    if (!this.enabled) return;
    this.add(c);
    this.save();
  }

  /** One of `Meter`'s events, with what the caller knew beyond it. */
  meter(ev: MeterEvent, more: { cacheRead?: number; cacheWrite?: number; usd?: number }): void { this.record(meteredCall(ev, more)); }

  doc(): OwnSpendDoc { return { rows: this.s.rows, since: this.s.since, ...(this.s.past ? {} : { filling: true }) }; }

  /** The one read of the CLI's older logs. A read cut short leaves no mark and starts over next time. */
  async fillPast(read: (before: number) => Promise<OwnCall[]> = readPastCalls): Promise<void> {
    if (!this.enabled || this.s.past) return;
    const calls = await read(this.s.since);
    for (const c of calls) this.add(c);
    this.s.past = true;
    this.save();
  }

  private add(c: OwnCall): void {
    const t = Math.floor(c.ts / HOUR) * HOUR;
    const k = keyOf(t, c.feature, c.model);
    let r = this.at.get(k);
    if (!r) {
      r = { t, f: c.feature, m: c.model, calls: 0, inTok: 0, outTok: 0, cacheRead: 0, cacheWrite: 0, usd: 0 };
      this.at.set(k, r);
      this.s.rows.push(r);
    }
    r.calls++; r.inTok += c.inTok; r.outTok += c.outTok; r.cacheRead += c.cacheRead; r.cacheWrite += c.cacheWrite;
    const usd = c.usd ?? priceOf(c);
    if (usd == null) r.unpriced = (r.unpriced ?? 0) + 1;
    else { r.usd += usd; if (c.usd == null && c.est) r.est = (r.est ?? 0) + 1; }
  }

  private save(): void {
    try { writeJsonAtomic(this.path, this.s); } catch { /* the row stays in memory and goes out with the next */ }
  }
}

const keyOf = (t: number, f: string, m: string): string => `${t}|${f}|${m}`;

function priceOf(c: OwnCall): number | null {
  const kinds = c.est
    ? { input: 0, output: c.outTok, cacheRead: 0, cacheWrite: c.inTok, cacheWrite1h: c.inTok }
    : { input: c.inTok, output: c.outTok, cacheRead: c.cacheRead, cacheWrite: c.cacheWrite, cacheWrite1h: c.cacheWrite1h ?? c.cacheWrite };
  const d = new Date(c.ts), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return costOf(kinds, ALIAS[c.model] ?? c.model, day)?.total ?? null;
}

/** A metered event's `inTok` holds the cached tokens; with the split they come out of it again. */
function meteredCall(e: MeterEvent, more: { cacheRead?: number; cacheWrite?: number; usd?: number } = {}): OwnCall {
  const split = more.cacheRead != null && more.cacheWrite != null;
  const read = split ? more.cacheRead! : 0, write = split ? more.cacheWrite! : 0;
  return {
    feature: e.kind, model: e.model, inTok: Math.max(0, e.inTok - read - write), outTok: e.outTok, cacheRead: read, cacheWrite: write, ts: e.ts,
    ...(more.usd != null ? { usd: more.usd } : e.costUsd > 0 ? { usd: e.costUsd } : split ? {} : { est: true }),
  };
}

const sink = slot<OwnSpend>("ownspend.sink");

/** Count one call of the headless seam. A process without a host (a test, a tool) keeps none. */
export function noteOwnCall(c: OwnCall): void { sink.peek()?.record(c); }

/** What `GET /api/tokenstats` carries of it: nothing while counting is switched off. */
export const ownSpendField = (): { own?: OwnSpendDoc } => { const s = sink.peek(); return s?.enabled ? { own: s.doc() } : {}; };

/** How long after the start the older logs are read: the sessions come first. */
const PAST_AFTER_MS = 60_000;

export function startOwnSpend(s: OwnSpend): void {
  sink.set(s);
  setTimeout(() => { s.fillPast().catch((e: Error) => console.error(`own spend: the older logs were not read: ${e.message}`)); }, PAST_AFTER_MS).unref();
}
