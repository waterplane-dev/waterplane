import { api } from "./api";
import { isNativeShell } from "./hostUrl";
import { isDemo } from "./demo/mode";
import { nativePlugin } from "./shellBridge";
import { activeHost } from "./hosts";
import { apnsAnswer } from "./webapi/apnsAnswer";
/** Web Push subscription from the browser side. */

function urlB64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const buf = new ArrayBuffer(raw.length);
  const arr = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

/**
 * The APK has no Web Push, and `"serviceWorker" in navigator` does not know it.
 *
 * `main.tsx` registers no service worker in the native shell — on purpose: the
 * shell ships inside the APK, so a worker caching it buys nothing and would put
 * a second, stale copy in front of the one the APK serves. But the WebView
 * still EXPOSES `navigator.serviceWorker`, so every feature test below passed
 * and `await navigator.serviceWorker.ready` then waited on a registration that
 * is never coming. Not a rejection — a promise that never settles.
 *
 * What that looked like: the settings row sat at its initial `off`, which reads
 * as an invitation, and tapping it called `enablePush()` — which hung in the
 * same place, so there was no toast, no change and no error. A dead control
 * claiming a feature the build does not have.
 *
 * So the shell is its own status. Alerts there come from `ShellLinkService`
 * (`shellLink.ts`), which is a different channel with a different failure mode,
 * and the settings row says so instead of offering a switch — unless the shell
 * has an OS push of its own (`ShellPush`, the iOS shell's APNs): then the same
 * switch drives it, through the plugin rather than a service worker.
 */
export function nativeNoPush(): boolean {
  return isNativeShell() && !shellPush();
}

/** What the iOS shell's `ShellPush` plugin answers (`ShellPushPlugin.swift`). */
interface ShellPushStatus { permission: string; enabled: boolean; token?: string; bundleId: string; env: string }
interface ShellPushPlugin {
  status(): Promise<ShellPushStatus>;
  requestPermission(): Promise<{ granted: boolean }>;
  register(): Promise<{ token: string; bundleId: string; env: string }>;
  enable(): Promise<unknown>;
  disable(): Promise<unknown>;
  openSettings?(): Promise<unknown>;
}

/**
 * A shell with its own OS push (the iOS shell's APNs), or null. The plugin's presence IS the
 * feature (an older shell's empty stub has no `register`, so it stays absent); the demo never
 * registers — a token handed to a desktop that is not there.
 */
function shellPush(): ShellPushPlugin | null {
  if (!isNativeShell() || isDemo()) return null;
  const p = nativePlugin<ShellPushPlugin>("Push");
  return p && typeof p.status === "function" && typeof p.register === "function" && typeof p.enable === "function" ? p : null;
}

/** True where the push switch is the shell's own (a refusal is changed in the system Settings, not a browser). */
export function shellPushPresent(): boolean {
  return shellPush() !== null;
}

const GRANTED = new Set(["granted", "provisional", "ephemeral"]);

/** Hand this phone's APNs token to the desktop in use; its answer says whether it will send. */
async function registerShellPush(p: ShellPushPlugin): Promise<{ sending: boolean; why?: string; token: string }> {
  const r = await p.register();
  const hostId = activeHost()?.id;
  const res = await api.push.apns({ kind: "apns", token: r.token, bundleId: r.bundleId, env: r.env, ...(hostId ? { hostId } : {}) });
  // `jpostOk` throws on a refusal status; `apnsAnswer` on an answer that does not say `ok`.
  return { ...apnsAnswer(res), token: r.token };
}

/** The sentence for a desktop that answered `sending: false`. */
export function silentDesktopWords(why?: string): string {
  return `This desktop sends no iPhone alerts yet: ${why ?? "it did not say why"}`;
}

/**
 * Re-register with the desktop in use when this phone's push is on — once per page boot, so every
 * desktop the person opens (a switch is a reload) learns the token, and a rotated token reaches
 * them. Quiet: a failure here leaves the switch as it is, and the next boot tries again.
 * Resolves to the sentence to show when that desktop will not send (no APNs key, another bundle
 * id, an unreadable key file), else null: the switch is phone-wide, so it cannot say this alone.
 */
export async function resyncShellPush(): Promise<string | null> {
  const p = shellPush();
  if (!p) return null;
  try {
    const st = await p.status();
    if (st.enabled && GRANTED.has(st.permission)) {
      const r = await registerShellPush(p);
      return r.sending ? null : silentDesktopWords(r.why);
    }
  } catch { /* the next boot tries again */ }
  return null;
}

/**
 * Hand this browser's subscription to the desktop again, once per page boot: the desktop keeps it under the device that sent it and drops it with
 * that device (a removal, a sign-out, a new host password), so a phone signed in again has to say it is there. Only a subscription made for THIS
 * desktop's key: another desktop's would be refused at every send. Quiet: the next boot tries again.
 */
export async function resyncWebPush(): Promise<void> {
  if (shellPush() || !pushSupported() || Notification.permission !== "granted") return;
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (!sub) return;
    const mine = new Uint8Array(sub.options.applicationServerKey ?? new ArrayBuffer(0)), key = urlB64ToUint8Array((await api.push.key()).key);
    if (mine.length === key.length && mine.every((b, i) => b === key[i])) await api.push.subscribe(sub);
  } catch { /* the next boot tries again */ }
}

export function pushSupported(): boolean {
  if (shellPush()) return true;
  if (nativeNoPush()) return false;
  // The demo never subscribes: a subscription is a request to the browser's
  // push service (FCM), off this device, for a desktop that is not there.
  if (isDemo()) return false;
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** Web Push requires a secure context (https or localhost). Plain http over
 *  Tailscale is NOT secure, so serviceWorker/PushManager are absent there. */
export function secureContext(): boolean {
  return typeof window !== "undefined" && window.isSecureContext;
}

export type PushStatus = "on" | "off" | "denied" | "insecure" | "unsupported" | "native" | "demo";

export async function pushStatus(): Promise<PushStatus> {
  // Before the secure-context test, which the shell PASSES (capacitor:// and
  // http://localhost are both secure) — so "insecure" would be a wrong reason
  // for a right refusal, and the fix it offers (front it with TLS) does nothing.
  // Before "native" too: in the shell's demo the background link is not running
  // either, so neither sentence about real alerts would be true.
  if (isDemo()) return "demo";
  const sp = shellPush();
  if (sp) {
    try {
      const st = await sp.status();
      if (st.permission === "denied") return "denied";
      return st.enabled && GRANTED.has(st.permission) ? "on" : "off";
    } catch {
      return "off";
    }
  }
  if (nativeNoPush()) return "native";
  if (!secureContext()) return "insecure"; // root cause #1: http over Tailscale
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    const reg = await navigator.serviceWorker.ready;
    return (await reg.pushManager.getSubscription()) ? "on" : "off";
  } catch {
    return "off";
  }
}

/** How a switch-on went: `denied` is the permission refused; `why` a sentence for anything else
 *  worth saying (on but this desktop will not send yet, or the registration failed). */
export interface PushEnabled { ok: boolean; denied?: boolean; why?: string }

export async function enablePush(): Promise<PushEnabled> {
  const sp = shellPush();
  if (sp) {
    try {
      const st = await sp.status();
      // Asked once already and refused: iOS will not ask again, so the tap opens where it is changed.
      if (st.permission === "denied") { void sp.openSettings?.(); return { ok: false, denied: true, why: "Notifications are off for this app in Settings" }; }
      if (!(await sp.requestPermission()).granted) return { ok: false, denied: true };
      const r = await registerShellPush(sp);
      await sp.enable();
      return r.sending ? { ok: true } : { ok: true, why: silentDesktopWords(r.why) };
    } catch (e) {
      return { ok: false, why: `Could not register for notifications: ${(e as Error)?.message || "no answer"}` };
    }
  }
  if (!pushSupported()) return { ok: false };
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return { ok: false, denied: true };
  const reg = await navigator.serviceWorker.ready;
  const { key } = await api.push.key();
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlB64ToUint8Array(key),
  });
  await api.push.subscribe(sub);
  return { ok: true };
}

export async function disablePush(): Promise<void> {
  const sp = shellPush();
  if (sp) {
    // The token goes back to APNs (`disable`), so a desktop not in use here drops it on its next
    // send (`Unregistered`); this one is told now.
    const st = await sp.status().catch(() => null);
    if (st?.token) await api.push.apnsUnsubscribe(st.token).catch(() => undefined);
    await sp.disable();
    return;
  }
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  await api.push.unsubscribe(sub.endpoint);
  await sub.unsubscribe();
}
