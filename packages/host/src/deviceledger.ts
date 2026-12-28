/**
 * The paired-device ledger: one row per phone/browser that holds a token for
 * this desktop, in `<STATE_DIR>/devices.json` (mode 0600).
 *
 * A token is 32 random bytes, base64url, handed out ONCE and kept on disk only
 * as its sha256 — a copy of the file lets nobody in. Lookup hashes the
 * presented token and compares it against EVERY row with `timingSafeEqual`, no
 * early exit, so the time taken says nothing about which row (if any) was close.
 *
 * Revoke = delete the row: its token is dead on the next request. A password
 * change DROPS EVERY ROW (not just the hashes): every gated device has to log
 * in again anyway, and a row with no token would be a device in the list that
 * can no longer do anything — a lie about who is paired.
 *
 * Paired again, a phone names its old sign-in, and that one ends when the new one is first USED
 * (`replaces`, `settle`), never when it is handed out: the person may still say no on the phone, which
 * then drops the new one and keeps the old, and a reply lost on the way must not sign the phone out.
 *
 * A row made under a name only the local network vouches for (`under`) ends by itself
 * (`deviceEndsAt`): from that moment it is as good as revoked, and the next write drops it.
 *
 * `lastSeenAt`/`lastKind` are written at most once per `DEVICE_SEEN_THROTTLE_MS`
 * per device, so a busy socket is not a disk write per request.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { cleanDeviceRow, deviceEndsAt, deviceSeenDue, normalizeDeviceName, sortDevices, type DeviceRow, type DeviceScope, type PeerKind } from "@waterplane/shared";
import { hostStateDir } from "./branddirs.js";
import { readJsonGuarded, writeJsonAtomic } from "./jsonstore.js";

interface StoredRow extends DeviceRow {
  tokenHash: string;
  /** The hash of the sign-in this one takes the place of, until it is used. */
  replaces?: string;
}

const isHash = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

/** Past this many rows the least recently seen is dropped on the next mint —
 *  a browser that logs in every week must not grow the file for ever. */
export const DEVICE_LEDGER_MAX = 200;

export function hashToken(tok: string): string {
  return createHash("sha256").update(tok, "utf8").digest("hex");
}

export class DeviceLedger {
  readonly file: string;
  private rows: StoredRow[] = [];
  private removedListeners: Array<(ids: string[]) => void> = [];

  constructor(root: string) {
    this.file = join(hostStateDir(root), "devices.json");
    this.load();
  }

  private load(): void {
    try {
      const j = readJsonGuarded<any>(this.file, null);
      const list: unknown[] = Array.isArray(j?.devices) ? j.devices : [];
      const seen = new Set<string>();
      for (const raw of list) {
        const row = cleanDeviceRow(raw);
        const { tokenHash: h, replaces } = (raw ?? {}) as { tokenHash?: unknown; replaces?: unknown };
        if (!row || !isHash(h) || seen.has(row.id)) continue;
        seen.add(row.id);
        delete row.current;
        this.rows.push({ ...row, tokenHash: h, ...(isHash(replaces) ? { replaces } : {}) });
      }
    } catch { this.rows = []; }
  }

  /** Rows that still count at `now`. */
  private live(now: number): StoredRow[] {
    return this.rows.filter((r) => { const end = deviceEndsAt(r); return end === null || now < end; });
  }

  private persist(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    writeJsonAtomic(this.file, { devices: this.rows }, { mode: 0o600 });
    try { chmodSync(this.file, 0o600); } catch { /* best effort */ }
  }

  /** Issue a token for a new device. The token is returned here and nowhere else.
   *  `scope` is stored on the row (only "passive" exists; absent = full); `under` makes it a name sign-in. */
  mint(name: unknown, kind: PeerKind | null, now = Date.now(), scope?: DeviceScope, under?: string): { token: string; row: DeviceRow } {
    const token = randomBytes(32).toString("base64url");
    let id: string;
    do { id = randomBytes(9).toString("base64url"); } while (this.rows.some((r) => r.id === id));
    const row: StoredRow = {
      id, name: normalizeDeviceName(name) ?? "device", createdAt: now, lastSeenAt: now, lastKind: kind, tokenHash: hashToken(token),
      ...(scope === "passive" ? { scope } : {}),
      ...(under !== undefined ? { under } : {}),
    };
    this.rows = this.live(now);
    this.rows.push(row);
    if (this.rows.length > DEVICE_LEDGER_MAX) {
      this.rows.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
      this.rows.length = DEVICE_LEDGER_MAX;
    }
    this.persist();
    return { token, row: publicRow(row) };
  }

  /** The row a token belongs to, or null. Constant-time over the whole ledger. */
  lookup(tok: string | null | undefined, now = Date.now()): DeviceRow | null {
    return tok && tok.length <= 256 ? this.byHash(hashToken(tok), now) : null;
  }

  /** The row whose token has this hash, or null. A hash admits nobody: `lookup` makes it from a token. */
  private byHash(hash: string, now = Date.now()): DeviceRow | null {
    const want = Buffer.from(hash, "hex");
    let hit: StoredRow | null = null;
    for (const r of this.rows) {
      if (timingSafeEqual(Buffer.from(r.tokenHash, "hex"), want) && !hit) hit = r;
    }
    return hit && this.live(now).includes(hit) ? publicRow(hit) : null;
  }

  /** Row `id` takes the place of the sign-in whose token has this hash, once it is used. An unknown hash is nothing. */
  replace(id: string, hash: string): void {
    const r = this.rows.find((x) => x.id === id);
    const old = r && isHash(hash) ? this.byHash(hash) : null;
    if (!r || !old || old.id === id) return;
    r.replaces = hash;
    this.persist();
  }

  /** Row `id` was used: the sign-in it takes the place of ends now, and what that one was to replace, if it was never used. */
  settle(id: string): void {
    let r = this.rows.find((x) => x.id === id);
    if (!r?.replaces) return;
    const gone: string[] = [];
    while (r?.replaces) {
      const hash: string = r.replaces;
      delete r.replaces;
      r = this.rows.find((x) => x.tokenHash === hash && x.id !== id);
      if (r) gone.push(r.id);
    }
    this.rows = this.rows.filter((x) => !gone.includes(x.id));
    this.persist();
    if (gone.length) this.removed(gone);
  }

  /** The public row for an id, or null. */
  get(id: string, now = Date.now()): DeviceRow | null {
    const r = this.live(now).find((x) => x.id === id);
    return r ? publicRow(r) : null;
  }

  /** Note that a device was just seen; writes at most once per throttle window. */
  touch(id: string, kind: PeerKind, now = Date.now()): boolean {
    const r = this.rows.find((x) => x.id === id);
    if (!r || !deviceSeenDue(r.lastSeenAt, now)) return false;
    r.lastSeenAt = now;
    r.lastKind = kind;
    this.persist();
    return true;
  }

  /** The rows as the phone sees them (never a hash), `current` marked. */
  list(currentId?: string | null, now = Date.now()): DeviceRow[] {
    return sortDevices(this.live(now).map((r) => {
      const row = publicRow(r);
      if (currentId && r.id === currentId) row.current = true;
      return row;
    }));
  }

  /** Be told which device ids were deleted (revoke, sign-out, password change) — what was bound
   *  to them (an APNs registration) goes with them. A listener that throws is ignored. */
  onRemoved(fn: (ids: string[]) => void): void { this.removedListeners.push(fn); }

  private removed(ids: string[]): void {
    for (const fn of this.removedListeners) { try { fn(ids); } catch { /* the revoke stands */ } }
  }

  /** Delete a device's row; its token is dead at once. `false` ⇒ no such row. */
  revoke(id: string): boolean {
    const n = this.rows.length;
    this.rows = this.rows.filter((r) => r.id !== id);
    if (this.rows.length === n) return false;
    this.persist();
    this.removed([id]);
    return true;
  }

  /** Delete every row (password set/changed/cleared). */
  clear(): void {
    if (!this.rows.length) return;
    const ids = this.rows.map((r) => r.id);
    this.rows = [];
    this.persist();
    this.removed(ids);
  }

  get size(): number { return this.rows.length; }

  /** Some paired device is passive — `AuthManager` then holds Tailscale gated. */
  hasPassive(): boolean { return this.rows.some((r) => r.scope === "passive"); }
}

function publicRow(r: StoredRow): DeviceRow {
  return { id: r.id, name: r.name, createdAt: r.createdAt, lastSeenAt: r.lastSeenAt, lastKind: r.lastKind, ...(r.scope === "passive" ? { scope: r.scope } : {}), ...(r.under !== undefined ? { under: r.under } : {}) };
}
