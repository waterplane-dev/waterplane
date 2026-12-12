/**
 * What "copy" and "share" put in another app for a pairing: the link and the
 * code as text, never only the QR. Pure; `PairCopyRows.tsx` is the screen.
 * Node-tested (`pairShare.test.mjs`).
 */
import { formatPairCode, type PairMintResponse } from "@waterplane/shared";

/** A desktop with no tailnet: its one address is plain, so `landingUrl` would put the code in a
 *  request line, and the host burns a code that arrives that way. */
export function pairLanOnly(m: Pick<PairMintResponse, "base" | "lanBase">): boolean {
  return !!m.lanBase && m.lanBase === m.base;
}

/** Which QR the sheet shows, named by what is on the new phone:
 *  - `tailnetApp`: the app and Tailscale — the deep link, so the camera opens the app straight away
 *    (Android and iPhone alike: an https link never opens the app, a `*.ts.net` name cannot be claimed).
 *  - `lanApp`: the app, no Tailscale — the LAN deep link (`lanDeepLink`).
 *  - `tailnet`: Tailscale, no app — the landing page: web version or the APK, and "Open in app".
 *  - `lanWeb`: neither — the plain Wi-Fi address itself: no code in it (a plain socket burns one), the
 *    browser signs in with the LAN password. */
export type PairQrMode = "tailnetApp" | "lanApp" | "tailnet" | "lanWeb";

/** What the QR and the copy row hold for `mode`. The deep links go camera to app and never touch the
 *  network. There is no landing URL for the LAN on purpose: a plain socket burns the code, so a
 *  desktop with no tailnet draws its deep link in every app-less mode too. */
export function pairLinkOf(m: Pick<PairMintResponse, "base" | "lanBase" | "landingUrl" | "deepLink" | "lanDeepLink">, mode: PairQrMode = "tailnet"): string {
  if (mode === "tailnetApp") return m.deepLink;
  if (mode === "lanApp" && m.lanDeepLink) return m.lanDeepLink;
  return pairLanOnly(m) ? m.deepLink : m.landingUrl;
}

/** The QRs this mint can show, in the order the sheet asks about them; the first is where it opens.
 *  The app ones lead: a code is only ever typed into the app, and the tailnet's web version needs none. */
export function pairModes(m: Pick<PairMintResponse, "base" | "lanBase" | "lanDeepLink">): PairQrMode[] {
  const lanOnly = pairLanOnly(m);
  const out: PairQrMode[] = [];
  if (!lanOnly) out.push("tailnetApp");
  if (lanOnly || m.lanDeepLink) out.push("lanApp");
  if (!lanOnly) out.push("tailnet");
  if (m.lanBase) out.push("lanWeb");
  return out;
}

/** The address typed with the code into the app's "pair with code": the one the mode's link carries. */
export function pairTypedBase(m: Pick<PairMintResponse, "base" | "lanBase">, mode: PairQrMode): string {
  return (mode === "lanApp" ? m.lanBase ?? m.base : m.base).replace(/^https?:\/\//, "");
}

/** What the browser QR holds: the plain LAN address, never a code. */
export function pairWebUrl(m: Pick<PairMintResponse, "lanBase">): string | null {
  return m.lanBase ? `${m.lanBase}/` : null; // the host builds it as http://<ip>:<port>, no slash
}

/** The share sheet's text: the link first (it carries the code), then the code. */
export function pairShareText(m: Pick<PairMintResponse, "base" | "lanBase" | "landingUrl" | "deepLink" | "lanDeepLink" | "code">, hostName: string | null, mode: PairQrMode = "tailnet"): string {
  const who = hostName ? ` with ${hostName}` : "";
  return `Pair${who}: ${pairLinkOf(m, mode)}\nCode: ${formatPairCode(m.code)} (works once, 10 minutes)`;
}

/** Said under the copy buttons when the clipboard API is not there. */
export const CLIPBOARD_NEEDS_HTTPS =
  "Copy only works over https here — this page is plain http. Press and hold the link or the code to select it, or use Share.";

/** True when the page may use the async clipboard (a secure context). */
export function canCopyDirectly(secure: boolean, hasClipboard: boolean): boolean {
  return secure && hasClipboard;
}
