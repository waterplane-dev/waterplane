/**
 * Is this socket the person's own paired device, and not a process on this machine? Asked for one thing:
 * whether a prompt that came in on it may be quoted as the person's words (`promptby.ts`). It gates nothing.
 *
 * Loopback is trusted everywhere else, so an agent's script can open `/ws`, mint itself a device token and
 * send `session.input` exactly as the phone does. A token alone therefore proves nothing. Both must hold:
 *  1. the socket presented a full device token, and
 *  2. the connection comes from ANOTHER machine: a remote address that is not one of ours, or a loopback
 *     connection whose other end is held by Tailscale itself (`tailscale serve`), naming a source that is not
 *     us. The headers alone are not believed, since any local client can send them: the KERNEL is asked who
 *     owns the other end (`lsof` on a Mac, the uid in `/proc/net/tcp` on Linux).
 * Anything unreadable is "no", so the prompt stays unknown. Not covered, because the same user can do it
 * anyway: typing into the tmux pane, driving Tailscale's own client, or changing this program.
 */
import { readFileSync, statSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";
import { networkInterfaces } from "node:os";
import type { WebSocket } from "ws";
import { RUNNING_IN_WSL } from "./branddirs.js";
import { isProxied, peerKind } from "./net.js";
import { execFileP } from "./proc.js";
import type { AuthorRef } from "./promptby.js";

/** What is read off the request once, at the upgrade. */
export interface LinkFacts {
  /** It presented a valid, full device token. */
  device: boolean;
  remote?: string;
  remotePort?: number;
  local?: string;
  proxied: boolean;
  funnel: boolean;
  forwardedFor?: string;
}

export interface LinkProbes {
  ownAddresses(): ReadonlySet<string>;
  /** Does Tailscale hold the client end of the loopback connection from `port`? Throws or false = not proven. */
  heldByTailscale(port: number): Promise<boolean>;
}

/** An address as the sets hold it: no IPv4-mapped prefix, no `%zone`. */
const plain = (a: string): string => (a.trim().split("%")[0] ?? "").toLowerCase().replace(/^::ffff:/, "");

export function linkFactsOf(req: Pick<IncomingMessage, "headers" | "socket">, device: boolean): LinkFacts {
  const xff = req.headers["x-forwarded-for"];
  return {
    device, remote: req.socket.remoteAddress, remotePort: req.socket.remotePort, local: req.socket.localAddress,
    proxied: isProxied(req.headers), funnel: req.headers["tailscale-funnel-request"] !== undefined,
    forwardedFor: Array.isArray(xff) ? xff.join(",") : xff,
  };
}

/** The rule (see the head of this file). */
export async function fromPersonsDevice(f: LinkFacts, p: LinkProbes): Promise<boolean> {
  if (!f.device || !f.remote) return false;
  const own = p.ownAddresses();
  const elsewhere = (a: string): boolean => isIP(a) !== 0 && peerKind(a) !== "loopback" && a !== "::1" && !own.has(a);
  const remote = plain(f.remote);
  if (peerKind(remote) !== "loopback") return !f.proxied && elsewhere(remote) && remote !== plain(f.local ?? "");
  // `tailscale serve` writes exactly one source address; a list is somebody else's header.
  if (!f.proxied || f.funnel || !f.remotePort || !elsewhere(plain(f.forwardedFor ?? ""))) return false;
  try { return await p.heldByTailscale(f.remotePort); } catch { return false; }
}

// ── The real probes ─────────────────────────────────────────────────────────

const LSOF = "/usr/sbin/lsof";
const TAILSCALE_APP = "/Applications/Tailscale.app/Contents/";

/** The pids holding a connection's CLIENT end, off `lsof -Fpn` (`p<pid>`, then `n<from>-><to>` lines). */
export function clientPids(out: string, port: number): number[] {
  const pids = new Set<number>();
  let pid = 0;
  for (const line of out.split("\n")) {
    if (line[0] === "p") pid = Number(line.slice(1));
    else if (line[0] === "n" && line.slice(1).split("->")[0]?.endsWith(`:${port}`) && line.includes("->") && pid > 0) pids.add(pid);
  }
  return [...pids];
}

/** The uid owning the client end (local port = `port`, ESTABLISHED) in a `/proc/net/tcp{,6}` table, or null. */
export function clientUid(table: string, port: number): number | null {
  const want = port.toString(16).toUpperCase().padStart(4, "0");
  const uids = new Set<number>();
  for (const line of table.split("\n").slice(1)) {
    const c = line.trim().split(/\s+/);
    if (c[1]?.endsWith(`:${want}`) && c[3] === "01") uids.add(Number(c[7]));
  }
  const [uid] = uids;
  return uids.size === 1 && uid !== undefined && Number.isInteger(uid) ? uid : null;
}

async function heldByTailscale(port: number): Promise<boolean> {
  if (process.platform === "linux") {
    // Under WSL, Windows programs reach us the way a proxy does, and this table cannot name them.
    if (RUNNING_IN_WSL) return false;
    const read = (f: string): string => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
    const uid = clientUid(read("/proc/net/tcp"), port) ?? clientUid(read("/proc/net/tcp6"), port);
    return uid === 0 && process.getuid?.() !== 0; // tailscaled runs as root
  }
  if (process.platform !== "darwin") return false;
  const opts = { timeout: 5000, maxBuffer: 1 << 20 };
  const pids = clientPids((await execFileP(LSOF, ["-nP", `-iTCP:${port}`, "-sTCP:ESTABLISHED", "-Fpn"], opts)).stdout, port);
  const pid = pids[0];
  if (pids.length !== 1 || pid === undefined) return false;
  // The program's own image, as the kernel has it mapped; a process can write any name into `ps`.
  const txt = (await execFileP(LSOF, ["-a", "-p", String(pid), "-d", "txt", "-Fn"], opts)).stdout;
  const image = txt.split("\n").find((l) => l[0] === "n")?.slice(1) ?? "";
  return image.startsWith(TAILSCALE_APP) && statSync(image).uid === 0;
}

const realProbes: LinkProbes = {
  ownAddresses: () => new Set(Object.values(networkInterfaces()).flatMap((l) => l ?? []).map((a) => plain(a.address))),
  heldByTailscale,
};

// ── Per socket ──────────────────────────────────────────────────────────────

const links = new WeakMap<WebSocket, { facts: LinkFacts; probes: LinkProbes; proven?: boolean }>();

/** Keep what the upgrade (or the relay's request) said about itself. */
export function noteLink(ws: WebSocket, facts: LinkFacts, probes: LinkProbes = realProbes): void {
  links.set(ws, { facts, probes });
}

/**
 * The author of words arriving on this socket now: undefined when it cannot be the person's device, else a
 * ref that says "person" once the proof is in. Never awaited by a delivery. Only a yes is remembered: a
 * failed look is tried again at the next prompt.
 */
export function personOn(ws: WebSocket): AuthorRef | undefined {
  const l = links.get(ws);
  if (!l?.facts.device) return undefined;
  const ref: { by: "person" | undefined } = { by: l.proven ? "person" : undefined };
  if (!l.proven) void fromPersonsDevice(l.facts, l.probes).then((yes) => { if (yes) { l.proven = true; ref.by = "person"; } }, () => {});
  return ref;
}

/** Is this socket the person's own device, now? Awaits the look `personOn` starts without waiting for; a yes is remembered like there. */
export async function personProof(ws: WebSocket): Promise<boolean> {
  const l = links.get(ws);
  if (!l?.facts.device) return false;
  if (l.proven) return true;
  const yes = await fromPersonsDevice(l.facts, l.probes).catch(() => false);
  if (yes) l.proven = true;
  return yes;
}
