/**
 * Where this daemon listens, and which origins it answers to — the two boot
 * steps `main()` used to carry inline. A factory file: nothing runs at import.
 *
 * SAFETY lives here and is moved verbatim: the daemon spawns `claude` (arbitrary
 * code) and has no app-level auth, so by default it binds loopback and the
 * Tailscale IP only. `origin.ts` / `bindguard.ts` are called exactly as before;
 * ORDER is behaviour (the origin guard is armed before any listen, and the
 * MagicDNS re-arm timer is started right after).
 */
import { env } from "../env.js";
import { logTag, envName } from "@waterplane/shared";
import { planBinds } from "../bindguard.js";
import { tailscaleDnsName, tailscaleBin, serveHttpsUrl, readDoorPorts, lanIps, rawTcpForwardWarnings, untrustedCgnatInterface } from "../net.js";
import { prepareLanTls, type LanTlsServer } from "../lantls.js";
import { configureOrigins, knownFrontDoors } from "../origin.js";
import { setPeerSelfAddr } from "../peers/routes.js";

type LanTls = ReturnType<typeof prepareLanTls>;
export interface BindResolution {
  allowPublic: boolean; hostEnv: string | undefined; boundLan: string[]; binds: string[]; lanTls: LanTls;
}
export type { LanTlsServer };

/** The addresses to bind (an explicit HOST knob wins; else Tailscale IP + loopback + under the opt-in the LAN), refusals printed. */
export async function resolveBinds(ip: string | null, root: string, port: number): Promise<BindResolution> {
  // Binding LAN/0.0.0.0/public is refused unless you knowingly opt in with WATERPLANE_ALLOW_PUBLIC=1.
  const allowPublic = env("ALLOW_PUBLIC") === "1";
  // The LAN IPs we actually bound (only under the opt-in) — the "hop off the
  // tunnel on the same WiFi" endpoints the phone advertises. Empty otherwise, so
  // the Connection shortcut never offers a LAN link nothing is listening on.
  const boundLan = allowPublic ? lanIps() : [];
  const hostEnv = env("HOST");
  const plan = planBinds({ hostEnv, ip, allowPublic, lanIps: boundLan });
  const binds = plan.binds;
  const refused = plan.refused;
  if (!ip) console.warn(`${logTag} No Tailscale IP found — binding 127.0.0.1 (local only).${untrustedCgnatInterface() ? ` ${untrustedCgnatInterface()} is in 100.64/10 but tailscaled did not vouch for it, so it is not trusted as a tailnet address.` : ""}`);
  for (const w of await rawTcpForwardWarnings(port)) console.warn(`${logTag} ${w}`);

  if (refused.length) {
    console.warn(
      `${logTag} REFUSING to bind ${refused.join(", ")} — no app auth and the daemon runs code.\n` +
      `${logTag} Use Tailscale, or set ${envName("ALLOW_PUBLIC")}=1 to override (DANGEROUS: exposes code execution to that network).`,
    );
  }
  setPeerSelfAddr(ip && binds.includes(ip) ? `${ip}:${port}` : null); // a peer dials the tailnet IP, only when bound
  if (allowPublic) console.warn(`${logTag} ${envName("ALLOW_PUBLIC")}=1 — binding without the safe-address guard. Make sure the network is trusted.`);
  const lanTls = prepareLanTls({ root, allowPublic, plainPort: port, boundLan, binds }); // null without the opt-in: only ever `boundLan` ∩ `binds`
  return { allowPublic, hostEnv, boundLan, binds, lanTls };
}

/** The ONE welcome object every server shares; a late IP or name is written here. */
export interface WelcomeNet { ip: string | null; tsBin: string | null; tsDns: string | null; httpsUrl: string | null; boundLan: string[] }

export interface OriginArming {
  welcomeNet: WelcomeNet;
  learnNames(): Promise<string | null>;
  watchMagicDns(): void;
  /** A tailnet IP that arrived after boot: the guard's `ours` follows it. */
  setIp(ip: string): void;
}

/**
 * Arm the same-origin guard for /api and /ws now that we know which addresses/names we answer to.
 * `serveUrl` is our OWN discovered front door: `tailscale serve` may well be fronting us on a port
 * that is neither 443 nor ours, and a guard that refuses it turns the advertised HTTPS address into
 * a 403 — which is how someone ends up stuck on plain http://100.x with no service worker.
 */
export async function armOrigins(a: {
  port: number; ip: string | null; tsBin: string | null; tsDns: string | null; httpsUrl: string | null; boundLan: string[]; lanTls: LanTls;
}): Promise<OriginArming> {
  const { port } = a;
  let ours = { port, tlsPort: a.lanTls?.port, tlsName: a.lanTls?.browser?.name, tailscaleIp: a.ip, lanIps: a.boundLan };
  configureOrigins({ ...ours, tailscaleDns: a.tsDns, serveUrl: a.httpsUrl, doorPorts: await readDoorPorts(port) });
  const welcomeNet: WelcomeNet = { ip: a.ip, tsBin: a.tsBin, tsDns: a.tsDns, httpsUrl: a.httpsUrl, boundLan: a.boundLan };
  // Re-reads the names, writes them into the welcome every server shares, re-arms the guard; also run by the late-bind adoption.
  const learnNames = async (): Promise<string | null> => {
    const dns = await tailscaleDnsName(); const serveUrl = await serveHttpsUrl(port); Object.assign(welcomeNet, { tsBin: await tailscaleBin(), tsDns: dns, httpsUrl: serveUrl });
    configureOrigins({ ...ours, tailscaleDns: dns, serveUrl, doorPorts: (await readDoorPorts(port)) ?? knownFrontDoors() });
    return dns;
  };
  // On a tailnet whose MagicDNS name could not be read (tailscaled still starting, CLI hiccup) the
  // guard has no exact name to trust; keep asking once a minute, up to 30 times, and re-arm it with the name when it comes.
  const watchMagicDns = (): void => {
    let tries = 0;
    const timer = setInterval(() => void (async () => { if (await tailscaleDnsName()) { clearInterval(timer); await learnNames(); } else if (++tries >= 30) clearInterval(timer); })(), 60_000).unref();
  };
  return { welcomeNet, learnNames, watchMagicDns, setIp: (f) => { ours = { ...ours, tailscaleIp: f }; } };
}
