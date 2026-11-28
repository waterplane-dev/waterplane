/**
 * A token bucket per key (normally the remote IP), for the few endpoints that
 * answer BEFORE the auth gate: `POST /api/lan/verify` today, pairing redeem
 * next. Those are reachable by anything on the Wi-Fi, so each one is a place a
 * peer can spend the host's CPU (an HMAC, a hash compare) or guess at a secret
 * as fast as it can send; a bucket turns "as fast as it can send" into a small
 * fixed rate.
 *
 * Memory only, on purpose: a restart forgets the buckets, which lets a
 * throttled peer have one fresh burst — cheaper than a file written on every
 * probe. The map is pruned of full buckets so a scan across many source
 * addresses cannot grow it for ever.
 */
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";
import { isProxied, peerKind } from "./net.js";
import { unverifiedName } from "./origin.js";

export interface RateLimitOpts {
  /** Most requests one key may make in a burst. */
  burst: number;
  /** Requests per second refilled. */
  perSec: number;
  /** Past this many keys the map is pruned of full buckets. Default 1000. */
  maxKeys?: number;
}

interface Bucket { tokens: number; at: number }

export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private readonly maxKeys: number;
  constructor(private readonly opts: RateLimitOpts) {
    this.maxKeys = opts.maxKeys ?? 1000;
  }

  private fill(key: string, now: number): Bucket {
    const b = this.buckets.get(key) ?? { tokens: this.opts.burst, at: now };
    b.tokens = Math.min(this.opts.burst, b.tokens + Math.max(0, now - b.at) / 1000 * this.opts.perSec);
    b.at = now;
    return b;
  }

  /** Spend one token for `key`. `false` ⇒ refuse the request (429). */
  take(key: string, now = Date.now()): boolean {
    const b = this.fill(key, now);
    if (!this.buckets.has(key)) {
      if (this.buckets.size >= this.maxKeys) this.prune(now);
      this.buckets.set(key, b);
    }
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  /** How long until `key` may try again, in ms (0 = now). For `retry-after`. */
  retryAfterMs(key: string, now = Date.now()): number {
    const b = this.buckets.get(key);
    if (!b) return 0;
    const t = this.fill(key, now).tokens;
    return t >= 1 ? 0 : Math.ceil((1 - t) / this.opts.perSec * 1000);
  }

  /** Drop every bucket that has refilled completely (it carries no memory). */
  prune(now = Date.now()): void {
    for (const [k] of this.buckets) if (this.fill(k, now).tokens >= this.opts.burst) this.buckets.delete(k);
    // Everyone is mid-burst (a real flood): forget the oldest rather than grow.
    while (this.buckets.size >= this.maxKeys) {
      const first = this.buckets.keys().next().value;
      if (first === undefined) break;
      this.buckets.delete(first);
    }
  }

  get size(): number { return this.buckets.size; }
}

/** The key a request is limited by: its remote address, IPv4-mapped prefix
 *  stripped so one peer is one key whichever family the socket reports.
 *  Behind `tailscale serve` every caller's socket is 127.0.0.1, which would put
 *  everyone in ONE bucket (one attacker starves the rest). serve SETS (never
 *  appends) a single `X-Forwarded-For` to the real source, so when the socket is
 *  loopback AND a proxy header is present, key on that value, if it is an IP and not a loopback one.
 *  A header on a non-loopback socket is client-supplied and never trusted, nor is one on a request
 *  under a name the network can fake (a page there sets any header): those share one bucket of their
 *  own per socket address, so they neither pick their key nor spend the desktop's. */
export function rateKey(req: IncomingMessage): string {
  const sock = (req.socket.remoteAddress ?? "unknown").replace(/^::ffff:/, "");
  const kind = peerKind(sock);
  // Asked directly, not through `requestPeerKind`: that answers `public` first for a loopback socket carrying
  // `Tailscale-Funnel-Request`, which a page under the name can add to pick its own key.
  // With a proxy header only `Host` counts: a page under the name that rebinds it shows there, one that calls an
  // address cannot add the header cross-origin, and a Funnel stranger must not pick this bucket with an Origin.
  // A proxied request on loopback never shares a key with an unproxied one (`proxied:`): a Funnel stranger naming this desktop in `Host`, or
  // sending no usable source, spends neither the desktop's own bucket nor the one of a page opened here under its name.
  const proxied = isProxied(req.headers ?? {});
  const named = proxied ? { host: req.headers.host } : req.headers ?? {};
  if ((kind === "loopback" || kind === "tailscale") && unverifiedName(named, kind) !== null) return `${proxied && kind === "loopback" ? "proxied:" : ""}name:${sock}`;
  if (kind !== "loopback" || !proxied) return sock;
  const raw = req.headers["x-forwarded-for"];
  const last = (Array.isArray(raw) ? raw.join(",") : raw ?? "").split(",").pop()?.trim().replace(/^::ffff:/, "") ?? "";
  return last && isIP(last) && peerKind(last) !== "loopback" ? last : `proxied:${sock}`;
}
