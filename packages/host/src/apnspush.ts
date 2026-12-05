/**
 * APNs: the iOS shell's own push, beside Web Push (`webpush.ts`). The shell registers a device token
 * (`POST /api/push/apns`); every `PushManager.notify` also goes here, so every place the host pushes
 * reaches an iPhone too. On `node:http2` + `node:crypto` alone — no dependency.
 *
 * Credentials are the HOST's: an APNs auth key (.p8) read from `WATERPLANE_APNS_KEY_FILE`, with
 * `WATERPLANE_APNS_KEY_ID`, `WATERPLANE_APNS_TEAM_ID` and `WATERPLANE_APNS_TOPIC` (the app's bundle id).
 * Any of them missing or unusable ⇒ the sender is OFF, said once in the log, never a crash. The key's
 * bytes and a whole device token never reach a log line (`tokenTail`).
 *
 * What to do with a refusal is `apnsRefusal`'s one rule: a token APNs says is dead is dropped; a
 * problem with this desktop's key or topic is said once and the subscription kept; anything else
 * waits for the next notify. Nothing is retried inside a notify.
 */
import { connect, constants, type ClientHttp2Session, type IncomingHttpHeaders, type OutgoingHttpHeaders } from "node:http2";
import { createHash, createPrivateKey, sign, type KeyObject } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { envName, isHostId } from "@waterplane/shared";
import { readJsonGuarded, writeJsonAtomic } from "./jsonstore.js";
import { env } from "./env.js";
import { hostStateDir } from "./branddirs.js";
import { pushPayloadFit, type PushPayload } from "./webpush.js";

/** One registered iPhone. `hostId` is the PHONE's id for this desktop (its saved-host row), so a
 *  tap on a phone holding several desktops says whose alert it was (`host:<id>|…`). */
export interface ApnsSub {
  kind: "apns";
  token: string;
  bundleId: string;
  env: "production" | "sandbox";
  hostId?: string;
  /** The paired device whose token made this registration (`DeviceLedger` id). Absent when the
   *  request carried no device token (an ungated tailnet). A revoked device's rows are dropped. */
  deviceId?: string;
  at: number;
}

export interface ApnsConfig {
  keyId: string;
  teamId: string;
  topic: string;
  key: KeyObject;
}

/** APNs refuses an alert payload over 4096 bytes (413). */
export const APNS_LIMIT = 4096;
/** A provider token is good for an hour; APNs refuses one refreshed more than every 20 minutes. */
export const APNS_JWT_REUSE_MS = 50 * 60_000;
export const APNS_JWT_MIN_REFRESH_MS = 20 * 60_000;
/** How many phones one desktop keeps; past it the oldest registration goes. */
export const APNS_MAX_SUBS = 20;
/** How long APNs may hold an alert for a phone that is off: four weeks, as Web Push's TTL. */
const APNS_EXPIRY_S = 2_419_200;
const SEND_DEADLINE_MS = 30_000;
/** An idle connection to APNs is closed after this. */
const IDLE_MS = 10 * 60_000;
/** The same refusal from the same phone is logged once per hour. */
const REPEAT_LOG_MS = 60 * 60_000;

export const APNS_ORIGIN = { production: "https://api.push.apple.com", sandbox: "https://api.sandbox.push.apple.com" } as const;

const b64u = (b: Buffer | string): string => Buffer.from(b).toString("base64url");
const byteLen = (s: string): number => Buffer.byteLength(s, "utf8");

/** A device token for a log line: never the whole token. */
export function tokenTail(token: string): string {
  return `…${token.slice(-6)}`;
}

/** An APNs device token as the shell sends it: hex, 32 bytes today, up to 100 allowed. */
export function cleanToken(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().toLowerCase();
  return /^[0-9a-f]{64,200}$/.test(t) && t.length % 2 === 0 ? t : null;
}

const BUNDLE_RE = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const APPLE_ID_RE = /^[A-Z0-9]{10}$/;

/** A registration body, checked field by field; a sentence for the first bad one. */
export function parseApnsRegistration(body: unknown, now: number): ApnsSub | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (b.kind !== undefined && b.kind !== "apns") return { error: "kind must be \"apns\"" };
  const token = cleanToken(b.token);
  if (!token) return { error: "token must be an APNs device token in hex" };
  const bundleId = typeof b.bundleId === "string" && b.bundleId.length <= 155 && BUNDLE_RE.test(b.bundleId) ? b.bundleId : null;
  if (!bundleId) return { error: "bundleId must be an app bundle id" };
  if (b.env !== "production" && b.env !== "sandbox") return { error: "env must be \"production\" or \"sandbox\"" };
  if (b.hostId !== undefined && b.hostId !== null && !isHostId(b.hostId)) return { error: "hostId must be a host id" };
  const sub: ApnsSub = { kind: "apns", token, bundleId, env: b.env, at: now };
  if (typeof b.hostId === "string") sub.hostId = b.hostId;
  return sub;
}

/**
 * The host's APNs credentials, from the four env knobs; `off` names what is missing (never a value).
 * `read` and `load` are the env reader and the file read, so a test needs neither.
 */
export function apnsConfigFrom(
  read: (k: string) => string | undefined = env,
  load: (path: string) => string = (p) => readFileSync(p, "utf8"),
): { config: ApnsConfig } | { off: string } {
  const file = read("APNS_KEY_FILE")?.trim();
  const keyId = read("APNS_KEY_ID")?.trim();
  const teamId = read("APNS_TEAM_ID")?.trim();
  const topic = read("APNS_TOPIC")?.trim();
  const missing = [!file && envName("APNS_KEY_FILE"), !keyId && envName("APNS_KEY_ID"), !teamId && envName("APNS_TEAM_ID"), !topic && envName("APNS_TOPIC")].filter(Boolean);
  if (missing.length === 4) return { off: "no APNs key is set up on this desktop" };
  if (missing.length) return { off: `${missing.join(", ")} not set` };
  if (!APPLE_ID_RE.test(keyId!)) return { off: `${envName("APNS_KEY_ID")} is not a 10-character key id` };
  if (!APPLE_ID_RE.test(teamId!)) return { off: `${envName("APNS_TEAM_ID")} is not a 10-character team id` };
  if (!BUNDLE_RE.test(topic!)) return { off: `${envName("APNS_TOPIC")} is not a bundle id` };
  let pem: string;
  try { pem = load(file!); } catch (e) { return { off: `the APNs key file could not be read (${(e as NodeJS.ErrnoException).code ?? "error"})` }; }
  let key: KeyObject;
  try { key = createPrivateKey(pem); } catch { return { off: "the APNs key file is not a private key in PEM form" }; }
  if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") return { off: "the APNs key file is not a P-256 key" };
  return { config: { keyId: keyId!, teamId: teamId!, topic: topic!, key } };
}

/** The provider token: ES256 over `{alg, kid}` · `{iss, iat}` (APNs' token-based auth). */
export function apnsJwt(cfg: Pick<ApnsConfig, "keyId" | "teamId" | "key">, nowMs: number): string {
  const unsigned = `${b64u(JSON.stringify({ alg: "ES256", kid: cfg.keyId }))}.${b64u(JSON.stringify({ iss: cfg.teamId, iat: Math.floor(nowMs / 1000) }))}`;
  const signature = sign("sha256", Buffer.from(unsigned), { key: cfg.key, dsaEncoding: "ieee-p1363" });
  return `${unsigned}.${b64u(signature)}`;
}

/**
 * What a tap hands `window.shellOpen` — Android's `tapTarget` exactly: the session, else
 * `plugin:<id>`, else the whole item as `notif:<json>` (its words are in the alert, so the body is
 * left out); wrapped `host:<hostId>|…` when the phone named its id for this desktop. Null: nothing.
 */
export function apnsTarget(p: PushPayload, hostId?: string): string | null {
  let target: string | null = null;
  if (p.sessionId) target = p.sessionId;
  else if (p.plugin) target = `plugin:${p.plugin}`;
  else if (p.id && p.kind) {
    const { body: _body, pull: _pull, ...item } = p;
    target = `notif:${JSON.stringify(item)}`;
  }
  if (hostId && isHostId(hostId)) return `host:${hostId}|${target ?? ""}`;
  return target;
}

/** The APNs JSON for an already-fitted payload. */
function apnsJson(p: PushPayload, hostId?: string): string {
  const attention = p.level === "attention";
  const aps: Record<string, unknown> = { alert: { title: p.title, body: p.body } };
  if (attention) aps.sound = "default";
  const thread = p.sessionId ?? (p.plugin ? `plugin:${p.plugin}` : p.kind);
  if (thread) aps["thread-id"] = thread;
  const target = apnsTarget(p, hostId);
  return JSON.stringify(target === null ? { aps } : { aps, wp: { target } });
}

/**
 * The payload as APNs JSON, under `APNS_LIMIT`. Fitting is `pushPayloadFit`'s one rule (words cut
 * first, then the longest tap target dropped); the budget it fits to is lowered by whatever the
 * APNs wrapping adds until the whole body fits. Null when nothing that fits can be sent.
 */
export function apnsBody(p: PushPayload, hostId?: string): { text: string | null; dropped: string[] } {
  let budget = APNS_LIMIT;
  for (let i = 0; i < 12 && budget > 64; i++) {
    const fit = pushPayloadFit(p, budget);
    if (fit.text === null) return { text: null, dropped: fit.dropped };
    const text = apnsJson(JSON.parse(fit.text) as PushPayload, hostId);
    const over = byteLen(text) - APNS_LIMIT;
    if (over <= 0) return { text, dropped: fit.dropped };
    budget -= over + 8;
  }
  return { text: null, dropped: [] };
}

/**
 * The ONE rule for an APNs refusal (status + the `reason` in its JSON body).
 * `gone`: the token is dead or not this app's — drop the subscription.
 * `provider-token`: APNs refused the JWT — mint a fresh one next time (not before 20 min), keep the sub.
 * `config`: this desktop's key, team or topic is wrong — said once, sub kept, fixed on the desktop.
 * `transient`: everything else (429, 5xx, 413, a network error) — kept, the next notify tries.
 */
export function apnsRefusal(status: unknown, reason: unknown): "gone" | "provider-token" | "config" | "transient" {
  const r = typeof reason === "string" ? reason : "";
  if (status === 410 || r === "Unregistered" || r === "BadDeviceToken" || r === "DeviceTokenNotForTopic") return "gone";
  if (r === "ExpiredProviderToken" || r === "InvalidProviderToken" || r === "MissingProviderToken") return "provider-token";
  if (status === 403 || r === "BadTopic" || r === "TopicDisallowed" || r === "MissingTopic" || r === "BadEnvironmentKeyInToken") return "config";
  return "transient";
}

/** Thrown for any answer outside 2xx. */
export class ApnsRefused extends Error {
  constructor(readonly statusCode: number, readonly reason: string | undefined) {
    super(`APNs answered ${statusCode}${reason ? ` ${reason}` : ""}`);
  }
}

/**
 * The `apns-collapse-id` for a payload's `tag`: APNs takes at most 64 bytes, and a header value
 * must be plain visible ASCII (a CR, LF, NUL or a non-latin1 character breaks the request). A tag
 * that is already that is sent as it is, so a person reading the APNs console sees their tag;
 * anything else is replaced by the hex of its SHA-256, cut to 64 — same tag, same id.
 */
export function apnsCollapseId(tag: unknown): string | undefined {
  if (typeof tag !== "string" || !tag) return undefined;
  if (tag.length <= 64 && /^[\x21-\x7e]+$/.test(tag)) return tag;
  return createHash("sha256").update(tag, "utf8").digest("hex").slice(0, 64);
}

/** One open HTTP/2 connection per APNs origin, closed when idle or broken. */
export class ApnsPool {
  private sessions = new Map<string, ClientHttp2Session>();
  get(origin: string): ClientHttp2Session {
    const open = this.sessions.get(origin);
    if (open && !open.closed && !open.destroyed) return open;
    const s = connect(origin);
    const forget = (): void => { if (this.sessions.get(origin) === s) this.sessions.delete(origin); };
    // A broken connection is never reused: an error destroys it, a GOAWAY lets the streams in
    // flight finish and takes no new ones (`close`), and either way the next send dials again.
    s.on("error", () => { forget(); s.destroy(); });
    s.on("goaway", () => { forget(); s.close(); });
    s.on("close", forget);
    s.setTimeout(IDLE_MS, () => { forget(); s.close(); });
    s.unref();
    this.sessions.set(origin, s);
    return s;
  }
  /** Drop a connection that stopped answering: out of the pool and destroyed, so the next send
   *  dials a fresh one instead of queueing behind a dead peer. */
  drop(origin: string, s: ClientHttp2Session): void {
    if (this.sessions.get(origin) === s) this.sessions.delete(origin);
    s.destroy();
  }
  /** Whether a connection to `origin` is pooled (for tests). */
  has(origin: string): boolean { return this.sessions.has(origin); }
  close(): void {
    for (const s of this.sessions.values()) s.close();
    this.sessions.clear();
  }
}

/** POST one alert; resolves on 2xx, rejects with `ApnsRefused` (or a network error) otherwise. */
function send(pool: ApnsPool, origin: string, token: string, headers: OutgoingHttpHeaders, body: string, deadlineMs = SEND_DEADLINE_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    let session: ClientHttp2Session;
    try { session = pool.get(origin); } catch (e) { reject(e); return; }
    const req = session.request({
      [constants.HTTP2_HEADER_METHOD]: "POST",
      [constants.HTTP2_HEADER_PATH]: `/3/device/${token}`,
      "content-type": "application/json",
      "content-length": byteLen(body),
      ...headers,
    });
    let status = 0;
    let answer = "";
    // No answer in time: the CONNECTION is suspect, not just this stream (a half-open TCP link
    // queues every later send behind it), so it is dropped from the pool and destroyed.
    const deadline = setTimeout(() => {
      reject(Object.assign(new Error("APNs did not answer in time"), { code: "ETIMEDOUT" }));
      req.close(constants.NGHTTP2_CANCEL);
      pool.drop(origin, session);
    }, deadlineMs);
    req.on("response", (h: IncomingHttpHeaders) => { status = Number(h[constants.HTTP2_HEADER_STATUS]) || 0; });
    req.setEncoding("utf8");
    req.on("data", (c: string) => { if (answer.length < 4096) answer += c; });
    req.on("end", () => {
      clearTimeout(deadline);
      if (status >= 200 && status < 300) { resolve(); return; }
      let reason: string | undefined;
      try { const r = (JSON.parse(answer) as { reason?: unknown }).reason; if (typeof r === "string") reason = r.slice(0, 64); } catch { /* no body */ }
      reject(new ApnsRefused(status, reason));
    });
    req.on("error", (e) => { clearTimeout(deadline); reject(e); });
    req.end(body);
  });
}

/** The one send, held in an object so a test can stand in for the network. */
export const apnsTransport = { send };

/** What `register` answers: whether this desktop will actually send to it, and why not. */
export interface ApnsRegistered { ok: true; sending: boolean; why?: string }

export class ApnsManager {
  private subs: ApnsSub[];
  private path: string;
  private now: () => number;
  private read: { config: ApnsConfig } | { off: string };
  private jwt: { value: string; at: number } | null = null;
  private pool = new ApnsPool();
  private lastLogged = new Map<string, number>();
  /** Whether a paired device still exists; a registration made by one that does not is dropped. */
  private deviceLive: (id: string) => boolean = () => true;

  constructor(root: string, opts: { now?: () => number; config?: { config: ApnsConfig } | { off: string } } = {}) {
    this.now = opts.now ?? Date.now;
    this.path = join(hostStateDir(root), "apns-subs.json");
    this.subs = readJsonGuarded<ApnsSub[]>(this.path, [], Array.isArray).filter((s) => !!cleanToken(s?.token));
    this.read = opts.config ?? apnsConfigFrom();
    if ("off" in this.read) console.log(`[push] APNs is off: ${this.read.off} — iPhones that register get no OS alerts from this desktop`);
    else {
      const file = env("APNS_KEY_FILE");
      try { if (file && (statSync(file).mode & 0o077) !== 0) console.warn("[push] the APNs key file is readable by other users on this desktop; chmod 600 it"); } catch { /* best effort */ }
    }
  }

  /** Why this desktop will not send to a registration, or null when it will. */
  private refusal(sub: Pick<ApnsSub, "bundleId">): string | null {
    if ("off" in this.read) return `APNs is off on this desktop: ${this.read.off}`;
    if (sub.bundleId !== this.read.config.topic) return "this desktop's APNs key is set up for another app";
    return null;
  }

  register(sub: ApnsSub): ApnsRegistered {
    // Deduped by token: a re-registration (a new desktop id, a rotated env) replaces the old row.
    this.subs = this.subs.filter((s) => s.token !== sub.token);
    this.subs.push(sub);
    if (this.subs.length > APNS_MAX_SUBS) this.subs = this.subs.sort((a, b) => a.at - b.at).slice(-APNS_MAX_SUBS);
    this.save();
    const why = this.refusal(sub);
    return why ? { ok: true, sending: false, why } : { ok: true, sending: true };
  }

  /** Bind registrations to the device ledger: `live(id)` false ⇒ that device's rows are dropped
   *  at the next notify (and now, through `dropDevices`, when the revoke path calls it). */
  setDeviceCheck(live: (id: string) => boolean): void {
    this.deviceLive = live;
    this.dropDead();
  }

  /** Drop every registration made by these devices (revoked, signed out, password changed). */
  dropDevices(ids: readonly string[]): void {
    if (!ids.length) return;
    const before = this.subs.length;
    this.subs = this.subs.filter((s) => !s.deviceId || !ids.includes(s.deviceId));
    if (this.subs.length !== before) this.save();
  }

  private dropDead(): void {
    const before = this.subs.length;
    this.subs = this.subs.filter((s) => !s.deviceId || this.deviceLive(s.deviceId));
    if (this.subs.length !== before) this.save();
  }

  unregister(token: string): void {
    const t = cleanToken(token);
    if (!t) return;
    const before = this.subs.length;
    this.subs = this.subs.filter((s) => s.token !== t);
    if (this.subs.length !== before) this.save();
  }

  /** How many phones are registered (for tests and the store survey). */
  get count(): number { return this.subs.length; }

  private providerToken(cfg: ApnsConfig): string {
    const now = this.now();
    if (this.jwt && now - this.jwt.at < APNS_JWT_REUSE_MS) return this.jwt.value;
    this.jwt = { value: apnsJwt(cfg, now), at: now };
    return this.jwt.value;
  }

  async notify(payload: PushPayload): Promise<void> {
    this.dropDead();
    if ("off" in this.read || !this.subs.length) return;
    const cfg = this.read.config;
    const targets = this.subs.filter((s) => !this.refusal(s));
    if (!targets.length) return;
    const dead: string[] = [];
    // `pull` is not a reason for priority 10 here: iOS starts no download from a push.
    const priority = payload.level === "attention" ? "10" : "5";
    const collapse = apnsCollapseId(payload.tag);
    const bodies = new Map<string, string | null>();
    await Promise.all(targets.map(async (sub) => {
      const k = sub.hostId ?? "";
      if (!bodies.has(k)) {
        const { text, dropped } = apnsBody(payload, sub.hostId);
        if (text === null) console.warn(`[push] "${payload.title}" cannot fit APNs' ${APNS_LIMIT} bytes; not sent to iPhones — the item is in the app's feed`);
        else if (dropped.length) console.warn(`[push] "${payload.title}" is over APNs' ${APNS_LIMIT} bytes; sent to iPhones without its ${dropped.join(", ")}`);
        bodies.set(k, text);
      }
      const body = bodies.get(k);
      if (!body) return;
      const headers: OutgoingHttpHeaders = {
        authorization: `bearer ${this.providerToken(cfg)}`,
        "apns-topic": cfg.topic,
        "apns-push-type": "alert",
        "apns-priority": priority,
        "apns-expiration": String(Math.floor(this.now() / 1000) + APNS_EXPIRY_S),
      };
      if (collapse) headers["apns-collapse-id"] = collapse;
      try {
        await apnsTransport.send(this.pool, APNS_ORIGIN[sub.env], sub.token, headers, body);
      } catch (err) {
        const e = err as { statusCode?: number; reason?: string; code?: string };
        const kind = apnsRefusal(e.statusCode, e.reason);
        const who = `iPhone ${tokenTail(sub.token)}`;
        if (kind === "gone") {
          dead.push(sub.token);
          console.warn(`[push] APNs says ${who} is no longer registered (${e.reason ?? e.statusCode}); removed — it re-registers when notifications are switched on again`);
          return;
        }
        if (kind === "provider-token") {
          // A fresh JWT next time, but never sooner than APNs allows (TooManyProviderTokenUpdates).
          if (this.jwt && this.now() - this.jwt.at >= APNS_JWT_MIN_REFRESH_MS) this.jwt = null;
        }
        const why = e.reason ?? e.statusCode ?? e.code ?? "network error";
        if (!this.logOnce(`${sub.token}\0${why}`)) return;
        const hint = kind === "config" || kind === "provider-token"
          ? ` — check ${envName("APNS_KEY_ID")}, _TEAM_ID, _TOPIC and the key file; the subscription is kept`
          : "; the item is in the app's feed";
        console.warn(`[push] APNs refused "${payload.title}" for ${who} (${why})${hint}`);
      }
    }));
    if (dead.length) { this.subs = this.subs.filter((s) => !dead.includes(s.token)); this.save(); }
  }

  private logOnce(key: string): boolean {
    const now = this.now();
    for (const [k, t] of this.lastLogged) if (now - t >= REPEAT_LOG_MS) this.lastLogged.delete(k);
    const at = this.lastLogged.get(key);
    if (at !== undefined && now - at < REPEAT_LOG_MS) return false;
    this.lastLogged.set(key, now);
    return true;
  }

  close(): void { this.pool.close(); }

  private save(): void {
    try { writeJsonAtomic(this.path, this.subs, { mode: 0o600, space: 2 }); } catch { /* non-fatal */ }
  }
}
