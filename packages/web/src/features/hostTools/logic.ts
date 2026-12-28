/**
 * The host tools' pure half — node-tested by `logic.test.mjs`: the one-line
 * host load, the `tailscale serve` command, and the list of ways to reach this
 * host. Each takes the welcome frame's facts (`ConnInfo`) and nothing else.
 */
import { type HostStat, type SavedHost } from "@waterplane/shared";
import type { ConnInfo } from "../../sdk";
import { allowedHere, type NativePin } from "../../updateTrust.ts";

/** The desktop's CPU/memory load, as the toast says it. */
/** What the notifications screen says on a native shell with no background
 *  link and no push of its own (an iOS shell older than its `ShellPush` plugin):
 *  the truth, not a switch. A shell with `ShellPush` gets the switch instead
 *  (`push.ts`), so this is never shown there. */
export const NO_BACKGROUND_ALERTS =
  "This app has no OS push and no background link — alerts show in the in-app feed while it is open.";

export function hostStatText(s: Pick<HostStat, "cpuPct" | "loadavg" | "cores" | "memTotal" | "memFree">): string {
  const gb = (b: number) => (b / 1e9).toFixed(1);
  const load = s.loadavg.map((n) => n.toFixed(2)).join("/");
  return `CPU ${s.cpuPct}% · load ${load} · ${s.cores} cores · mem ${gb(s.memTotal - s.memFree)}/${gb(s.memTotal)}G`;
}

/**
 * The HTTPS-enable command, shown as a copyable block when the context is
 * insecure. On a Mac GUI Tailscale install the CLI isn't on PATH, so the host
 * resolves the real binary path (bundle-internal) and it is spliced in — the
 * copied command then runs as-is instead of failing with `command not found:
 * tailscale`. 443 is the nice URL, but it is one slot on the whole machine — if
 * something else already serves there, `tailscale serve status` shows it and
 * any other free port works just as well (a secure context is about the scheme,
 * not the port).
 */
export function serveCmd(info: Pick<ConnInfo, "tailscaleBin" | "hostPort">): string {
  return `${info.tailscaleBin ?? "tailscale"} serve --bg --https=443 http://127.0.0.1:${info.hostPort}`;
}

export interface Endpoint { label: string; url: string; note: string }

/**
 * Reachable base URLs for this host — a one-tap way to hop the whole PWA to a
 * different path to the daemon: the HTTPS tailnet name (secure context → push
 * and install work), the raw Tailscale IP, or a LAN IP to bypass the tunnel on
 * the same WiFi. Tapping navigates the browser (new origin ⇒ full reload).
 */
export function endpoints(info: Pick<ConnInfo, "httpsUrl" | "tailscaleIp" | "lanIps" | "hostPort">): Endpoint[] {
  return [
    info.httpsUrl && { label: "Tailscale HTTPS", url: info.httpsUrl, note: "secure context — OS push, install & offline shell work" },
    info.tailscaleIp && { label: "Tailscale IP", url: `http://${info.tailscaleIp}:${info.hostPort}`, note: "over the tunnel, anywhere" },
    ...info.lanIps.map((ip) => ({ label: "LAN", url: `http://${ip}:${info.hostPort}`, note: "same WiFi — bypasses the tunnel" })),
  ].filter(Boolean) as Endpoint[];
}

/** A sign-in code as the clipboard gave it: the refusal to say, or null when it
 *  looks like a code. A code has no whitespace. */
export function loginCodeProblem(code: string): string | null {
  if (!code) return "phone clipboard is empty — copy the code from the sign-in page first";
  if (/\s/.test(code)) return "that does not look like a code — copy just the code and try again";
  return null;
}

type Pin = Pick<NativePin, "hostId" | "key">;

/**
 * Settings › app version, on a shell that takes an update only from a desktop a person allowed
 * (`ShellUpdate.info().requiresPin`): may the desktop in use update the app, and the tap that
 * changes it. Null where there is nothing to say: no desktop, or a shell that needs no key.
 * `pins` are the keys the shell holds; `active` is the desktop in use. No tap for a desktop that says
 * it is another one saved here: it was never allowed, and the Allow it leans on is the other one's.
 * That line is a warning, and says the way out. `stop`: the button's words where "it" would not say which.
 */
export function updatePinLine(requiresPin: boolean, pins: readonly Pin[] | null, hosts: readonly SavedHost[], active: SavedHost | null): { line: string; tap: "allow" | "stop" | null; stop?: string; warn?: true } | null {
  if (!requiresPin || pins === null || !active) return null;
  if (allowedHere(active, pins)) return { line: `Updates come from ${active.name}, which you allowed.`, tap: "stop" };
  const others = hosts.filter((h) => allowedHere(h, pins));
  if (pins.some((p) => p.hostId === active.hostId)) {
    const real = others.find((h) => h.hostId === active.hostId)?.name;
    return real
      ? { line: `${active.name} says it is ${real}, but you have not allowed ${active.name}. It can only pass on updates that ${real} signed. If you did not expect this, remove ${active.name} under Desktops.`, tap: null, warn: true }
      : { line: `${active.name} says it is a desktop you allowed before. The app takes only updates signed with that one's key.`, tap: "stop", stop: "stop allowing that one" };
  }
  const from = others.length ? `Updates come only from ${others.map((h) => h.name).join(", ")}.` : "The app keeps the build it has.";
  const may = active.updateNo ? `You chose not to let ${active.name} update the app.` : `${active.name} may not update the app until you allow it.`;
  return { line: `${may} ${from}`, tap: "allow" };
}

/** Desktops the shell still allows and no row here is known to be: removed or replaced with the key kept, or added again. */
export function strayPins(pins: readonly Pin[] | null, hosts: readonly SavedHost[]): string[] {
  return (pins ?? []).filter((p) => !hosts.some((h) => h.hostId === p.hostId && allowedHere(h, [p]))).map((p) => p.hostId);
}
