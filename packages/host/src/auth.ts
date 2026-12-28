/**
 * LAN password gate. waterplane's boundary is normally the Tailscale network identity
 * (loopback + Tailscale peers are trusted). When the LAN interface is bound
 * (WATERPLANE_ALLOW_PUBLIC=1) that boundary is gone for same-WiFi devices, so those
 * connections get password-gated here. The password is managed ONLY from the
 * trusted path (loopback / Tailscale) — a LAN caller can never set or change it.
 *
 * Model:
 *   - loopback  → always trusted (this is the management path; never gated).
 *   - tailscale → trusted, UNLESS `gateTailscale` is on (defense-in-depth toggle).
 *   - lan/other → always needs a valid token; if no password is set, no token can
 *                 be valid, so LAN is denied outright ("deny until set").
 *
 * Tokens are per-DEVICE rows in the paired-device ledger (`deviceledger.ts`,
 * `.waterplane/devices.json`, sha256 at rest), so they survive a host restart and each
 * one can be revoked on its own. A browser gets one after a correct password, as
 * an httpOnly cookie; the Android shell (whose cross-site cookie is withheld)
 * mints one over the trusted path (`POST /api/auth/token`) and carries it as
 * `Authorization: Bearer` on fetch and as the `<wsProtocol>-tok.<tok>` WebSocket
 * subprotocol on the upgrade — `tokenFromRequest` reads all three.
 * Changing/clearing the password drops every row — every gated device is
 * logged out. No token is valid while no password is set (deny-until-set).
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { readJsonGuardedDetail, writeJsonAtomic } from "./jsonstore.js";
import { NAME_SIGNIN_HOURS, type DeviceRow, type DeviceScope } from "@waterplane/shared";
import { peerKind, type PeerKind } from "./net.js";
import { DeviceLedger } from "./deviceledger.js";
import { PassiveGate, passiveAllows } from "./passive.js";
import { isOpaqueReadRoute } from "./origin.js";
import { isEncryptedSocket } from "./net.js";
import { BRAND, LEGACY } from "@waterplane/shared";
import { hostStateDir } from "./branddirs.js";

export const AUTH_COOKIE = BRAND.cookie;
/** Cookies set by past identities: still READ, so a paired browser stays signed in across the rename. */
const LEGACY_AUTH_COOKIES: readonly string[] = LEGACY.map((l) => l.cookie);
/** The cookie's lifetime in the browser. The token itself lives until it is
 *  revoked or the password changes. */
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MIN_LEN = 8;

interface Stored {
  salt: string;
  hash: string;
  /** Also require the password from Tailscale peers (loopback stays exempt). */
  gateTailscale?: boolean;
}

/** The feed row for an `auth.json` that was unreadable at boot (`AuthManager.lost`). */
export function authLostNotice(lost: NonNullable<AuthManager["lost"]>): { title: string; body: string; tag: string } {
  return {
    title: "Host password file was unreadable",
    body: "auth.json could not be read at start-up, so this host has no password: every LAN device is refused until one is set again. " +
      (lost.tailscaleGated
        ? "It may have required the password from Tailscale too, so Tailscale devices are refused as well; set the password again on the desktop itself (loopback). "
        : "Set the password again from Settings if you use LAN access. ") +
      (lost.movedTo ? `The damaged file is kept as ${lost.movedTo}.` : lost.unreadable ? "The file is left where it is: fix its permissions and restart to read it again." : "The file could not be moved aside."),
    tag: "auth-lost",
  };
}

export class AuthManager {
  private file: string;
  private stored: Stored | null = null;
  /**
   * Set when `auth.json` was PRESENT and unreadable at boot: where its bytes went,
   * and whether Tailscale stays gated. Deny-until-set already keeps every LAN peer
   * out with no password; the one thing a lost file could OPEN is the
   * `gateTailscale` defense-in-depth toggle, so when the damaged bytes mention it
   * (or could not be read at all) Tailscale is refused too until a person sets or
   * clears the password from the desktop (loopback is never gated). Fail closed.
   */
  lost: { movedTo: string | null; error: string; tailscaleGated: boolean; unreadable?: boolean } | null = null;
  /** Every issued token, hashed, one row per device. Survives restarts. */
  readonly devices: DeviceLedger;
  /** Passive devices' PIN and unlocks (`passive.ts`). */
  readonly passive: PassiveGate;

  constructor(root: string) {
    this.file = join(hostStateDir(root), "auth.json");
    this.devices = new DeviceLedger(root);
    this.passive = new PassiveGate(root);
    // Guarded: a corrupt auth.json is moved aside and logged (never silently
    // overwritten by the next save). The fallback is "no password", which is
    // still deny-until-set for every LAN peer — the gate never opens on a loss.
    const isStored = (v: unknown): boolean =>
      !!v && typeof (v as Stored).salt === "string" && typeof (v as Stored).hash === "string";
    // keepUnreadable: an unreadable file stays put, so every boot stays latched (moved
    // aside, boot 2 would find no file and open Tailscale tokenless with no notice).
    const read = readJsonGuardedDetail<Stored | null>(this.file, null, isStored, { keepUnreadable: true });
    this.stored = read.value;
    if (read.corrupt) {
      let bytes: string | null = null;
      try { bytes = read.corrupt.movedTo ? readFileSync(read.corrupt.movedTo, "utf8") : null; } catch { bytes = null; }
      const tailscaleGated = bytes === null || /gateTailscale/.test(bytes);
      this.lost = { movedTo: read.corrupt.movedTo, error: read.corrupt.error, tailscaleGated, unreadable: read.corrupt.unreadable };
    }
  }

  /** Moves on whenever the password changes or the Tailscale gate goes on. A pairing code made before
   *  that was made under looser rules, so `PairStore` ends it (R-security-041). */
  epoch = 0;

  /** Tailscale is held gated by a lost file (see `lost`) until a person decides. */
  private lockedTailscale(): boolean { return !!this.lost?.tailscaleGated; }

  private persist(): void {
    if (!this.stored) {
      try { rmSync(this.file, { force: true }); } catch { /* nothing to remove */ }
      return;
    }
    // Atomic: an in-place write truncated by a kill left a file that parsed as
    // "no password" on the next boot. 0600 from the first byte.
    writeJsonAtomic(this.file, this.stored, { mode: 0o600 });
  }

  isEnabled(): boolean { return !!this.stored; }
  /** On when switched on, when a lost file holds it, and while ANY passive
   *  device is paired: a passive phone must have no tokenless path on any
   *  network (R-connection-012), Tailscale included. */
  gateTailscale(): boolean { return !!this.stored?.gateTailscale || this.lockedTailscale() || (this.isEnabled() && this.devices.hasPassive()); }

  /** Set (or replace) the password. Rotates all tokens — every device re-logs. */
  setPassword(pw: string): void {
    if (!pw || pw.length < MIN_LEN) throw new Error(`password too short (min ${MIN_LEN})`);
    const salt = randomBytes(16).toString("hex");
    const hash = scryptSync(pw, salt, 32).toString("hex");
    // A file lost while it may have gated Tailscale keeps that gate on: turning
    // it off is a separate, explicit tap.
    const gate = this.stored?.gateTailscale || this.lockedTailscale();
    this.stored = gate ? { salt, hash, gateTailscale: true } : { salt, hash };
    this.epoch += 1;
    if (this.lost) this.lost = { ...this.lost, tailscaleGated: false };
    this.devices.clear();
    this.persist();
  }

  clearPassword(): void {
    this.stored = null;
    this.epoch += 1;
    if (this.lost) this.lost = { ...this.lost, tailscaleGated: false };
    this.devices.clear();
    this.persist();
  }

  setGateTailscale(on: boolean): void {
    if (!this.stored) return; // meaningless without a password
    if (!on && this.devices.hasPassive()) {
      throw new Error("A passive device is paired, so Tailscale stays gated — otherwise it could reach everything without its token. Revoke the passive device first.");
    }
    if (on && !this.stored.gateTailscale) this.epoch += 1;
    this.stored.gateTailscale = on;
    if (!on) delete this.stored.gateTailscale;
    this.persist();
  }

  verify(pw: string): boolean {
    if (!this.stored || !pw) return false;
    const got = scryptSync(pw, this.stored.salt, 32);
    const want = Buffer.from(this.stored.hash, "hex");
    return got.length === want.length && timingSafeEqual(got, want);
  }

  /** Mint a token for a new device row. Callers decide WHO may (a correct
   *  password, or an already-trusted caller); this only refuses while no
   *  password is set, because such a token could never pass the gate. `under`: see `DeviceRow.under`. */
  issueToken(deviceName: unknown, kind: PeerKind | null, scope?: DeviceScope, under?: string): { token: string; deviceId: string } {
    if (!this.isEnabled()) throw new Error("no password set on host");
    const { token, row } = this.devices.mint(deviceName, kind, Date.now(), scope, under);
    // A passive device switches the Tailscale gate on for good (R-connection-012):
    // stored, so it stays on after the passive row is revoked until a person
    // switches it off.
    if (scope === "passive" && this.stored && !this.stored.gateTailscale) { this.stored.gateTailscale = true; this.epoch += 1; this.persist(); }
    return { token, deviceId: row.id };
  }

  /** The device a token belongs to, or null. Null for every token while no
   *  password is set. With `kind`, also notes the device as seen (throttled), and a
   *  name sign-in (`under`) counts only where its browser can be: a loopback or Tailscale
   *  request under such a name, which is kind `unknown` BECAUSE of that name (`named`, from
   *  `unprovenName(...) !== null`). `unknown` alone is not enough: a peer that resets its
   *  connection has no address and is `unknown` too, and could replay the cookie over the
   *  Wi-Fi door. Whoever was sent the cookie by answering for the name cannot replay it
   *  over the Wi-Fi door or Funnel. */
  deviceFor(tok: string | undefined | null, kind?: PeerKind, named = false): DeviceRow | null {
    if (!tok || !this.isEnabled()) return null;
    const row = this.devices.lookup(tok);
    if (row?.under !== undefined && kind && !(kind === "unknown" && named)) return null;
    if (row && kind) this.devices.touch(row.id, kind);
    if (row) this.devices.settle(row.id);
    return row;
  }

  /** The token is a passive one and not unlocked right now: the allowlist applies. */
  restricted(tok: string | undefined | null): boolean {
    return this.passive.restricted(this.deviceFor(tok));
  }

  checkToken(tok: string | undefined | null, kind?: PeerKind, named = false): boolean {
    return this.deviceFor(tok, kind, named) !== null;
  }

  /** Key for read tickets: memory only, so a restart voids every ticket (the phone renews quietly). */
  private readonly ticketKey = randomBytes(32);

  /** A 1 h read ticket for this device: HMAC-signed `{deviceId, scope, exp}`. */
  mintReadTicket(row: DeviceRow, now = Date.now()): { ticket: string; exp: number } {
    const exp = now + READ_TICKET_MS;
    const body = Buffer.from(JSON.stringify({ deviceId: row.id, scope: row.scope === "passive" ? "passive" : "full", exp })).toString("base64url");
    return { ticket: `${body}.${this.ticketMac(body)}`, exp };
  }

  private ticketMac(body: string): string { return createHmac("sha256", this.ticketKey).update(body).digest("base64url"); }

  /** The live device row and the ticket's scope, or null: bad MAC, expired, or the row is gone. */
  readTicket(wt: string | null | undefined, now = Date.now()): { row: DeviceRow; scope: "full" | "passive" } | null {
    if (!this.isEnabled() || !wt || wt.length > 512) return null;
    const dot = wt.indexOf(".");
    if (dot < 1) return null;
    const body = wt.slice(0, dot);
    const mac = Buffer.from(wt.slice(dot + 1));
    const want = Buffer.from(this.ticketMac(body));
    if (mac.length !== want.length || !timingSafeEqual(mac, want)) return null;
    let t: { deviceId?: unknown; scope?: unknown; exp?: unknown };
    try { t = JSON.parse(Buffer.from(body, "base64url").toString("utf8")); } catch { return null; }
    if (typeof t.deviceId !== "string" || typeof t.exp !== "number" || t.exp <= now) return null;
    const row = this.devices.get(t.deviceId);
    if (!row) return null;
    return { row, scope: t.scope === "passive" ? "passive" : "full" };
  }

  /** Log a token out: its device row is deleted. */
  revoke(tok: string | undefined | null): void {
    const row = tok ? this.devices.lookup(tok) : null;
    if (row) this.devices.revoke(row.id);
  }

  /** Device `id`, just paired, had a sign-in here before, named by its hash (`PakeBoxBody.retire`): that one ends when the new one is first used. */
  replaces(id: string, hash: string): void { this.devices.replace(id, hash); }

  /** Whether a connection from `kind` must present a valid token to proceed. */
  needsToken(kind: PeerKind): boolean {
    if (kind === "loopback") return false;
    if (kind === "tailscale") return (this.isEnabled() && this.gateTailscale()) || this.lockedTailscale();
    return true; // lan / public / unknown — no password set ⇒ can't pass ⇒ denied
  }

  /** Whether a connection from `kind` may set/change/clear the password. Only the
   *  trusted path (loopback + Tailscale peers) manages auth — never LAN. */
  canManage(kind: PeerKind): boolean {
    return kind === "loopback" || kind === "tailscale";
  }
}

/** The WebSocket subprotocol prefix that carries a device token on the upgrade
 *  (a browser WebSocket can set no other header). */
export const WS_TOKEN_PROTOCOL_PREFIX = `${BRAND.wsProtocol}-tok.`;
/** Past identities' prefixes: an installed APK / cached bundle still offers one. */
const LEGACY_WS_TOKEN_PREFIXES: readonly string[] = LEGACY.map((l) => `${l.wsProtocol}-tok.`);
const WS_TOKEN_PREFIXES: readonly string[] = [WS_TOKEN_PROTOCOL_PREFIX, ...LEGACY_WS_TOKEN_PREFIXES];

/** Split a `Sec-WebSocket-Protocol` header into its offered protocols. */
function wsProtocols(h: string | string[] | undefined): string[] {
  const all = Array.isArray(h) ? h.join(",") : (h ?? "");
  return all.split(",").map((p) => p.trim()).filter(Boolean);
}

function bearer(h: string | undefined): string | null {
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]{1,256})\s*$/i.exec(h ?? "");
  return m?.[1] ?? null;
}

/**
 * The token a request carries, first found wins: the `BRAND.cookie` cookie (the
 * browser PWA), then `Authorization: Bearer <tok>` (the Android shell's fetch),
 * then a `<wsProtocol>-tok.<tok>` WebSocket subprotocol (its socket). Null when none.
 * Only ever an opaque string — validity is `AuthManager.deviceFor`'s question.
 */
export function tokenFromRequest(headers: IncomingHttpHeaders): string | null {
  const c = cookieToken(headers.cookie);
  if (c) return c;
  const b = bearer(headers.authorization);
  if (b) return b;
  for (const p of wsProtocols(headers["sec-websocket-protocol"])) {
    for (const pre of WS_TOKEN_PREFIXES) {
      if (p.startsWith(pre) && p.length > pre.length) return p.slice(pre.length);
    }
  }
  return null;
}

/**
 * `WebSocketServer`'s `handleProtocols`: answer with the first offered protocol
 * that is NOT a token carrier (the phone offers `[<wsProtocol>, "<wsProtocol>-tok.<tok>"]`
 * and gets the base protocol back (an older client offers its own name; any non-token one is echoed)), so the token is never echoed in a response header.
 * Nothing but a token offered ⇒ `false`, no protocol selected — and a browser
 * then fails the handshake, which is why the client must offer a base protocol.
 */
export function selectWsProtocol(protocols: Set<string>): string | false {
  for (const p of protocols) if (!WS_TOKEN_PREFIXES.some((pre) => p.startsWith(pre))) return p;
  return false;
}

/** Pull the auth token out of a request's Cookie header. */
export function cookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (name === AUTH_COOKIE || LEGACY_AUTH_COOKIES.includes(name)) return part.slice(eq + 1).trim();
  }
  return null;
}

/** Build the Set-Cookie header value for a freshly issued token. Not `Secure` in general —
 *  LAN access is plain HTTP — but `secure` for a login at the browser certificate's name: a cookie
 *  belongs to a name on every port, and whoever answers for that name on plain HTTP would be sent it.
 *  `HttpOnly` keeps it out of page JS, `SameSite=Lax`
 *  is enough for same-origin fetch + WS upgrade. `nameOnly` is a sign-in that ends by itself
 *  (`DeviceRow.under`). No `Domain`, so it is sent to this exact name only; no cookie can be held to
 *  a port, nor (`__Host-`, `Secure`) to a name on plain HTTP. */
export function authCookie(tok: string, secure = false, nameOnly = false): string {
  const ttl = nameOnly ? NAME_SIGNIN_HOURS * 60 * 60 * 1000 : TOKEN_TTL_MS;
  return `${AUTH_COOKIE}=${tok}; Path=/; HttpOnly;${secure ? " Secure;" : ""} SameSite=Lax; Max-Age=${Math.floor(ttl / 1000)}`;
}

export function clearAuthCookie(): string[] {
  // Expire the legacy-named cookies too, so a logout really logs the browser out.
  return [AUTH_COOKIE, ...LEGACY_AUTH_COOKIES].map((n) => `${n}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export const READ_TICKET_MS = 60 * 60 * 1000;

/** `url` with any `wt` query parameter removed: the only form of a URL that may reach a log or a share. */
export function stripWt(url: string): string {
  const q = url.indexOf("?");
  if (q < 0) return url;
  const kept = url.slice(q + 1).split("&").filter((kv) => kv.split("=")[0] !== "wt");
  return kept.length ? `${url.slice(0, q)}?${kept.join("&")}` : url.slice(0, q);
}

/**
 * The `?wt=` read ticket as a credential: honoured ONLY on an opaque read route, ONLY on the host's
 * own TLS socket, ONLY for GET/HEAD, only while the device row lives, and held to the ticket's scope
 * (a passive row's ticket gets what `passiveAllows` gives a passive token, nothing more).
 * `queuedApk` is the auto-pull question `passiveAllows` asks.
 */
export function admitReadTicket(
  auth: AuthManager,
  r: { url: string | undefined; method: string; path: string; socket: object },
  queuedApk: (repoId: string, relPath: string) => boolean,
  now = Date.now(),
): DeviceRow | null {
  if (!isEncryptedSocket(r.socket) || !isOpaqueReadRoute(r.path, r.method)) return null;
  const u = new URL(r.url ?? "/", "http://localhost");
  const hit = auth.readTicket(u.searchParams.get("wt"), now);
  if (!hit || hit.row.under !== undefined) return null; // a name sign-in counts under its name only
  if ((hit.scope === "passive" || hit.row.scope === "passive") && !passiveAllows(r.method, r.path, u.searchParams, queuedApk)) return null;
  return hit.row;
}

export { peerKind, type PeerKind };
