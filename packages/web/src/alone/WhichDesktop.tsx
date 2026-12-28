/**
 * The first screen of a page of one extension: which desktop. An address typed in, as the main app's own form takes it
 * (`hosts.ts` normalises and refuses), or that address with a pairing code (`PairForm.tsx`, the main app's) for a desktop that
 * asks who is calling: a password cannot sign a shell in (`features/authGate/logic.ts`, `shellCase`), a code can.
 */
import { useEffect, useRef, useState } from "react";
import { PLAIN_ROUTE_WARNING, normalizeHostBase } from "@waterplane/shared";
import { activeHost, addAndActivate, browserKV, reloadToLauncher, updateHost } from "../hosts.ts";
import { savedRowPlain } from "../hostUrl.ts";
import { hasShellTls } from "../sdk/shellTls.ts";
import { useStore } from "../sdk/store.ts";
import { NONE, OFFERED_NOTE, offerCase, type Offered } from "./offered.ts";
import { PairForm, type PairNoRoute } from "../PairForm.tsx";
import { SetLine, SetNote, SetWarn } from "../SettingsKit.tsx";
import { Button } from "../kit/Button.tsx";

/** Save `text` as this page's desktop and start again on it; a sentence when it cannot be one. An address that is
 *  CHANGED stays the same row, so what the page keeps for that desktop is still there after a typing mistake. */
function connectTo(text: string): string | null {
  if (!text.trim()) return "Type the address first.";
  if (/\s/.test(text.trim())) return "An address has no spaces in it."; // Chromium's URL takes them, as %20
  const now = activeHost(), kv = browserKV();
  if (!now || !kv) { const r = addAndActivate({ base: text }); return r.ok ? null : r.why; }
  const r = updateHost(kv, now.id, { base: text, opened: now.base });
  if (!r.ok) return r.why;
  reloadToLauncher();
  return null;
}

/** An address another app offers. It can come at any moment, so all it brings stands under the buttons: nothing above moves them from under a finger. */
export function OfferLine({ offer, at, plain, use }: { offer: ReturnType<typeof offerCase>; at: string | null; plain: boolean; use(): void }) {
  if (offer === "there") return <><SetNote as="p" style={{ marginTop: 12 }}>{OFFERED_NOTE}</SetNote>{plain && <SetWarn>{PLAIN_ROUTE_WARNING}</SetWarn>}</>;
  if (offer !== "beside") return null;
  return (
    <>
      <SetNote as="p" style={{ marginTop: 12 }}>Another app on this phone offers <span style={{ overflowWrap: "anywhere" }}>{at}</span>.</SetNote>
      <SetLine style={{ marginTop: 8 }}><Button onClick={use}>Use that address</Button></SetLine>
    </>
  );
}

export function WhichDesktop({ note, offered = NONE, asksCode = false, onCancel }: {
  /** The extension's own sentence about what this page can and cannot vouch for. */
  note?: string;
  offered?: Offered;
  /** The desktop refused this phone: open on the code. */
  asksCode?: boolean;
  onCancel?: () => void;
}) {
  const [text, setText] = useState(() => activeHost()?.base ?? "");
  const [why, setWhy] = useState<string | null>(null);
  const [code, setCode] = useState(asksCode);
  const [receipt, setReceipt] = useState<PairNoRoute | null>(null);
  const at = useStore(offered), filled = useRef<string | null>(null), offer = offerCase(at, text, !!activeHost());
  // Once each: a field the person empties again stays empty.
  useEffect(() => { if (offer === "fill" && !code && filled.current !== at) { filled.current = at; setText(at!); } }, [offer, at, code]);
  const base = normalizeHostBase(text);
  const plain = !!base && savedRowPlain({ base }, hasShellTls()), theirs = offer === "there";
  const back = onCancel && <Button onClick={onCancel}>Cancel</Button>;

  if (receipt) return (
    <div className="auth-gate"><div className="auth-card">
      <SetWarn>{receipt.sentence}</SetWarn>
      <SetLine style={{ marginTop: 10 }}><Button onClick={receipt.go}>Done</Button></SetLine>
    </div></div>
  );
  // From the top, not in the middle as elsewhere: there a line that comes in below moves the buttons up.
  return (
    <div className="auth-gate"><div className="auth-card" style={{ margin: "0 auto" }}>
      <div className="auth-title">Which desktop?</div>
      {code ? (
        <>
          <PairForm typedOnly mode="first" initial={base ? { base, code: "" } : null} onDone={reloadToLauncher} onNoRoute={setReceipt} />
          <SetLine style={{ marginTop: 10, flexWrap: "wrap", gap: 8 }}><Button onClick={() => setCode(false)}>Address only</Button>{back}</SetLine>
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); setWhy(connectTo(text)); }}>
          <SetNote as="p">The address your phone reaches it by, best over Tailscale.</SetNote>
          <input className="auth-input" aria-label="Address of the desktop" value={text} autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url"
            placeholder="100.64.0.5 or mac.tailnet.ts.net" onChange={(e) => { setText(e.target.value); setWhy(null); }} />
          {plain && !theirs && <SetWarn>{PLAIN_ROUTE_WARNING}</SetWarn>}
          {why && <SetWarn>{why}</SetWarn>}
          <SetLine style={{ marginTop: 12, flexWrap: "wrap", gap: 8 }}>
            <Button variant="primary" type="submit">Connect</Button>
            <Button onClick={() => setCode(true)}>I have a pairing code</Button>
            {back}
          </SetLine>
          <OfferLine offer={offer} at={at} plain={plain} use={() => { setText(at!); setWhy(null); }} />
        </form>
      )}
      {note && <SetNote as="p" style={{ marginTop: 16 }}>{note}</SetNote>}
    </div></div>
  );
}
