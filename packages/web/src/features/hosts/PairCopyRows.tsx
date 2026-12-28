import { formatPairCode, type PairMintResponse } from "@waterplane/shared";
import { Share2 } from "lucide-react";
import { CLIPBOARD_NEEDS_HTTPS, canCopyDirectly, pairLinkOf, pairShareText, type PairQrMode } from "./pairShare";
import { showToast } from "../../toast";
import { Button, CopyButton } from "../../kit";
import { SetNote } from "../../SettingsKit";

/**
 * The pairing as TEXT, under the QR: the link and the code, each selectable and
 * each with a Copy button, plus a Share button where Android's share sheet is
 * there. A QR can only be scanned by a camera, and the phone being added is
 * often the one holding this screen — or the desktop is a headless box and
 * the link has to travel by message.
 *
 * Nothing is greyed: Share is simply not drawn without `navigator.share`, and a
 * page that cannot use the clipboard says so in a sentence (`copyText` still
 * tries the old path, which often works over plain http).
 */
const ICON = 14;
const REFUSED = `The phone refused to copy. ${CLIPBOARD_NEEDS_HTTPS}`;
const SELECTABLE = { userSelect: "text", WebkitUserSelect: "text", overflowWrap: "anywhere" } as const;

export function PairCopyRows({ m, hostName, mode = "tailnet" }: { m: PairMintResponse; hostName: string | null; mode?: PairQrMode }) {
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const direct = canCopyDirectly(typeof window !== "undefined" && window.isSecureContext, typeof navigator !== "undefined" && !!navigator.clipboard);

  async function share(): Promise<void> {
    try { await navigator.share({ title: "Pair a phone", text: pairShareText(m, hostName, mode) }); }
    catch (e) { if ((e as Error)?.name !== "AbortError") showToast("could not open the share sheet"); }
  }

  return (
    <div className="pair-copy">
      <div className="pair-copy-label">Link</div>
      <div className="pair-copy-row">
        <code style={SELECTABLE}>{pairLinkOf(m, mode)}</code>
        <CopyButton text={pairLinkOf(m, mode)} label="copy link" icon={ICON} refused={REFUSED} />
      </div>
      <div className="pair-copy-label">Code</div>
      <div className="pair-copy-row">
        <code style={SELECTABLE}>{formatPairCode(m.code)}</code>
        <CopyButton text={formatPairCode(m.code)} label="copy code" icon={ICON} refused={REFUSED} />
      </div>
      {canShare && (
        <Button className="pair-wide" style={{ marginTop: 12 }} onClick={() => void share()}><Share2 size={ICON} /> share link and code</Button>
      )}
      {!direct && <SetNote style={{ marginTop: 6 }}>{CLIPBOARD_NEEDS_HTTPS}</SetNote>}
    </div>
  );
}
