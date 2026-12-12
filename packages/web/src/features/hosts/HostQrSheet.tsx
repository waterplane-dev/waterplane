/**
 * The `pairqr` overlay: "pair another phone". Mints a single-use code on the
 * host this page talks to (`POST /api/pair/mint`) and shows it three ways — a
 * QR of the landing URL (`host/pair.ts` renders that page: web version or
 * the APK), the code as text for typing into another phone's "pair with code",
 * and the landing address. A desktop with no tailnet shows the deep link
 * instead (`pairLinkOf`): its landing URL is a plain address, and opening that burns the code.
 *
 * Which QR is drawn is a question asked FIRST — "what is on the other phone?" — one radio row per QR
 * this mint can draw (`pairModes`), each saying what the camera will open. It used to be a QR with
 * switches under it ("no Tailscale on it? …"), and a person with the app on an iPhone found the QR
 * that opens the app only after a while (owner, 2026-12-11): the default landing page opens in the
 * browser, because no app can claim a person's own `*.ts.net` name.
 * The plain Wi-Fi QR (`lanWeb`) holds no code (a plain socket burns one); the browser signs in with
 * the LAN password, and the card says what plain http costs.
 *
 * Works in the browser PWA too (D10): minting needs a trusted, signed-in
 * caller, which this page already is. The countdown runs from when THIS phone
 * got the answer, not from the host's `expiresAt` — the two clocks need not
 * agree, and a code that reads "expired" a few seconds early costs one tap on
 * "new code", while one that reads valid after it died costs a failed pairing.
 */
import { useEffect, useMemo, useState } from "react";
import qrcode from "qrcode-generator";
import { PASSIVE_PAIR_NOTE, PAIR_TTL_MS, formatPairCode, type PairMintResponse } from "@waterplane/shared";
import { Baby, Check, Clock, Copy, ExternalLink, Loader2, QrCode, RotateCw, Smartphone } from "lucide-react";
import { Sheet } from "../../Sheet";
import { api, copyText } from "../../api";
import { isNativeShell } from "../../hostUrl";
import { openExternal } from "../../openExternal";
import { PairCopyRows } from "./PairCopyRows";
import { pairLanOnly, pairLinkOf, pairModes, pairTypedBase, pairWebUrl, type PairQrMode } from "./pairShare";
import { useCore } from "../../sdk";
import { codeLeftText, qrPath } from "./logic";
import { Button, RadioRows, type RadioOption } from "../../kit";
import { SetNote, SetWarn } from "../../SettingsKit";

const ICON = 16;
const QUIET = 4;
/** Tailscale's download page: it sends each phone to its own store. */
const TAILSCALE_GET = "https://tailscale.com/download";

/**
 * One row per QR, worded by what the new phone has and what its camera will then open. `lanOnly`: the
 * desktop has no tailnet, so Tailscale is no part of the question.
 */
function modeOption(mode: PairQrMode, lanOnly: boolean): RadioOption<PairQrMode> {
  switch (mode) {
    case "tailnetApp": return { key: mode, label: "The app and Tailscale", note: "The camera opens the app with this desktop and the code filled in." };
    case "lanApp": return lanOnly
      ? { key: mode, label: "The app", note: "The camera opens the app with this desktop and the code filled in." }
      : { key: mode, label: "The app, but no Tailscale", note: "The camera opens the app, which connects over this Wi-Fi." };
    case "tailnet": return { key: mode, label: "Tailscale, but no app yet", note: "The camera opens a page in the browser: the web version, and the app to download." };
    case "lanWeb": return lanOnly
      ? { key: mode, label: "No app", note: "The camera opens this desktop in the browser, signed in with the LAN password." }
      : { key: mode, label: "Neither", note: "The camera opens this desktop in the browser over the Wi-Fi, signed in with the LAN password." };
  }
}

/**
 * The browser QR: the plain Wi-Fi address and nothing else. It holds no code, so it neither expires
 * nor takes the passive scope, and the sheet shows neither for it.
 */
function WebQrCard({ url, passwordSet }: { url: string; passwordSet: boolean }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const shown = url.replace(/^https?:\/\/|\/$/g, "");
  return (
    <section className="pair-card pair-card-qr">
      <Qr text={url} />
      <SetNote className="pair-centre">
        The camera opens <code style={{ userSelect: "text", WebkitUserSelect: "text" }}>{shown}</code> in
        the browser. Sign in there with the LAN password; no code is needed. A browser cannot add this page to the
        Home Screen or open it offline.
      </SetNote>
      {!passwordSet && (
        <SetWarn>
          No LAN password is set yet, so this desktop refuses every sign-in from the Wi-Fi. Set one in
          Settings › Desktops and connection › LAN password.
        </SetWarn>
      )}
      <SetWarn tone="plain">
        This is plain http, not encrypted: another device on the same Wi-Fi could read the password or pose as
        this desktop. On your own home Wi-Fi that is usually fine; on shared Wi-Fi use the app or Tailscale.
      </SetWarn>
      <Button onClick={() => void copyText(url).then((ok) => setCopied(ok))}>
        {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "copied" : "copy address"}
      </Button>
      {copied === false && <SetNote>Copy did not work here — press and hold the address to select it.</SetNote>}
    </section>
  );
}

/**
 * This page is the browser on an Android phone, so the app being paired may be
 * on THIS phone: a QR it cannot scan and a code to retype are the long way round.
 * The shell itself never draws the button — it would only re-open itself.
 */
function appMayBeHere(): boolean {
  return !isNativeShell() && typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

type Minted = { s: "busy" } | { s: "bad"; why: string } | { s: "ok"; m: PairMintResponse; until: number };

function Qr({ text }: { text: string }) {
  const drawn = useMemo(() => {
    try {
      const qr = qrcode(0, "M");
      qr.addData(text);
      qr.make();
      const n = qr.getModuleCount();
      return { n, d: qrPath(n, (r, c) => qr.isDark(r, c)) };
    } catch { return null; }
  }, [text]);
  if (!drawn) return <SetNote>This address is too long to draw as a QR — use the code below.</SetNote>;
  const side = drawn.n + QUIET * 2;
  // Dark on paper in BOTH themes: an inverted code does not scan everywhere.
  return (
    <svg className="pair-qr" viewBox={`${-QUIET} ${-QUIET} ${side} ${side}`} role="img" aria-label="pairing QR code" shapeRendering="crispEdges">
      <rect x={-QUIET} y={-QUIET} width={side} height={side} style={{ fill: "var(--paper)" }} />
      <path d={drawn.d} style={{ fill: "var(--media-bg)" }} />
    </svg>
  );
}

export function HostQrSheet() {
  const c = useCore();
  const [minted, setMinted] = useState<Minted>({ s: "busy" });
  const [now, setNow] = useState(() => Date.now());
  // "Passive device": the phone this code pairs gets app updates and nothing
  // else until the PIN unlocks it (`shared/passive.ts`). A new code per flip —
  // the scope is the code's, decided when it is minted.
  const [passive, setPassive] = useState(false);
  // Which QR: the tailnet landing page, the Wi-Fi deep link (`lanDeepLink`), or the Wi-Fi address
  // for a browser. Null = the first this mint offers (`pairModes`).
  const [want, setWant] = useState<PairQrMode | null>(null);

  async function mint(asPassive = passive): Promise<void> {
    setMinted({ s: "busy" });
    try {
      const m = await api.pair.mint(asPassive);
      setMinted({ s: "ok", m, until: Date.now() + PAIR_TTL_MS });
    } catch (e) {
      setMinted({ s: "bad", why: (e as Error)?.message || "no answer" });
    }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps -- one code on opening; a later flip of `passive` mints its own through `mint(next)`, and `passive` is false at mount
  useEffect(() => { void mint(); }, []);
  useEffect(() => {
    if (minted.s !== "ok") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [minted.s]);

  const left = minted.s === "ok" ? codeLeftText(minted.until - now) : null;

  const here = appMayBeHere();
  const modes = minted.s === "ok" ? pairModes(minted.m) : [];
  const mode: PairQrMode = want && modes.includes(want) ? want : modes[0] ?? "tailnetApp";
  const lanOnly = minted.s === "ok" && pairLanOnly(minted.m);
  const forApp = mode === "tailnetApp" || mode === "lanApp";
  const overWifi = mode === "lanApp" || mode === "lanWeb" || lanOnly;

  return (
    <Sheet title="Pair another phone" icon={<QrCode size={ICON} />} onClose={() => c.nav.close("pairqr")}>
      <div className="sheet-body pair-sheet">
        {minted.s === "ok" && left && here && mode !== "lanWeb" && (
          <>
            <section className="pair-card">
              <div className="pair-card-head"><Smartphone size={15} /> The app is on this phone</div>
              <Button variant="primary" className="pair-wide" onClick={() => { c.say.track("action:hosts.pairThisPhone"); window.location.href = minted.m.deepLink; }}>
                <Smartphone size={15} /> open the app on this phone
              </Button>
              <SetNote>
                It opens with this desktop and code filled in — tap pair there. If nothing opens, the app is not installed.
              </SetNote>
            </section>
            <div className="pair-or">or on another phone</div>
          </>
        )}
        {minted.s === "ok" && (
          <section className="pair-card">
            <div className="pair-card-head">What is on the other phone?</div>
            <RadioRows label="What is on the other phone?" options={modes.map((x) => { const o = modeOption(x, lanOnly); return x === mode ? o : { ...o, note: undefined }; })} value={mode}
              onChange={(x) => { c.say.track(`action:hosts.pairQr.${x}`); setWant(x); }} />
          </section>
        )}
        {minted.s === "busy" && (
          <div className="pair-state"><Loader2 size={18} className="spin" /> asking the desktop for a code…</div>
        )}
        {minted.s === "bad" && (
          <div className="pair-state">
            <div style={{ color: "var(--dead)" }}>The desktop did not give a code: {minted.why}</div>
            <Button onClick={() => void mint()}><RotateCw size={14} /> try again</Button>
          </div>
        )}
        {minted.s === "ok" && !left && mode !== "lanWeb" && (
          <div className="pair-state">
            <div>That code has expired — they last 10 minutes and work once.</div>
            <Button variant="primary" onClick={() => void mint()}><RotateCw size={14} /> new code</Button>
          </div>
        )}
        {minted.s === "ok" && left && mode !== "lanWeb" && (
          <>
            <section className="pair-card pair-card-qr">
              <Qr text={pairLinkOf(minted.m, mode)} />
              <div className="pair-code">{formatPairCode(minted.m.code)}</div>
              <div className="pair-ttl"><Clock size={12} /> {left} · works once</div>
              {forApp || lanOnly ? (
                <SetNote className="pair-centre">
                  Scan with the other phone's camera. If the app does not open, choose "Pair with code" in it and type
                  this code with the address <code>{pairTypedBase(minted.m, mode)}</code>.
                </SetNote>
              ) : (
                <SetNote className="pair-centre">
                  Scan with the other phone's camera. The web version needs no code on your tailnet; the code is for
                  the app's "Pair with code" once it is installed, with the address <code>{pairTypedBase(minted.m, mode)}</code>.
                </SetNote>
              )}
              {minted.m.updateKeyFingerprint && (
                <SetNote className="pair-centre">
                  Update key, for the question the app asks after pairing: <code style={{ overflowWrap: "anywhere" }}>{minted.m.updateKeyFingerprint}</code>
                </SetNote>
              )}
            </section>
            <section className="pair-card">
              <label className="pair-passive" title="the new phone gets app updates only; a PIN unlocks the rest for 30 minutes">
                <input type="checkbox" checked={passive} onChange={(e) => { const on = e.target.checked; setPassive(on); c.say.track("action:hosts.pairPassive"); void mint(on); }} />
                <Baby size={15} /> Passive device — app updates only
              </label>
              {passive && <SetNote>{PASSIVE_PAIR_NOTE} Nothing else works on it until it is unlocked with the PIN (Settings › Connection › Paired devices sets the PIN).</SetNote>}
            </section>
            <section className="pair-card">
              <PairCopyRows m={minted.m} hostName={null} mode={mode} />
            </section>
          </>
        )}
        {minted.s === "ok" && mode === "lanWeb" && minted.m.lanBase && (
          <WebQrCard url={pairWebUrl(minted.m) ?? minted.m.lanBase} passwordSet={!!minted.m.secure} />
        )}
        {minted.s === "ok" && overWifi && mode !== "lanWeb" && (
          <div className="pair-foot">
            <SetNote>
              {lanOnly ? "This desktop has no Tailscale address, so the" : "The"} other phone must be on the same Wi-Fi as the desktop.
            </SetNote>
          </div>
        )}
        {minted.s === "ok" && mode === "tailnet" && (
          <div className="pair-foot">
            <SetNote>The other phone needs Tailscale signed in to the same tailnet as this desktop.</SetNote>
            <Button onClick={() => { if (!openExternal(TAILSCALE_GET)) c.say.toast("could not open the link"); }}>
              <ExternalLink size={13} /> get Tailscale
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
