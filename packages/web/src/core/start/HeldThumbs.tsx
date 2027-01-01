/** The pictures and files that wait in the start page's box: a picture opens in the annotator again, × takes one out. */
import { useEffect, useState } from "react";
import { FileText, ImageOff, Loader2, X } from "lucide-react";
import { ConfirmButton } from "../../Confirm";
import { markHeld } from "../../features/images";
import { fmtBytes } from "@waterplane/shared";
import { Hint } from "../../kit/Hint";
import { core, useStore } from "../../sdk";
import { showToast } from "../../toast";
import { track } from "../../usage";
import type { HeldFile } from "./heldFiles.ts";
import { held } from "./startStore.ts";

/** One object URL per picture on screen, let go with it. */
function useBlobUrl(blob: Blob): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [blob]);
  return url;
}

function Thumb({ f }: { f: HeldFile }) {
  const picture = f.blob.type.startsWith("image/"), url = useBlobUrl(f.blob);
  const [broken, setBroken] = useState<Blob | null>(null);
  return (
    <div className={`start-held${f.note ? " noted" : ""}`}>
      {picture
        ? <button className="start-thumb" aria-label={`Open ${f.name}`} title={f.note ? `${f.name}: ${f.note}` : `${f.name}. Tap to mark it`}
            onClick={() => broken === f.blob ? showToast(`This phone can no longer read ${f.name}. Take it out and add it again.`) : markHeld(f.id, new File([f.blob], f.name, { type: f.blob.type }), f.note)}>
            {broken === f.blob ? <ImageOff size={18} aria-hidden /> : url && <img src={url} alt="" onError={() => setBroken(f.blob)} />}</button>
        : <button className="start-thumb file" title={f.name} onClick={() => showToast(`${f.name}, ${fmtBytes(f.blob.size)}. It goes along when you start.`)}>
            <FileText size={18} aria-hidden /><span>{f.name}</span></button>}
      <ConfirmButton className="start-out" aria-label={`Take out ${f.name}`} title={`Take out ${f.name}`} confirmTitle="Tap again: it is kept nowhere else"
        confirm="take out?" onConfirm={() => void held.drop([f.id])}><X size={14} /></ConfirmButton>
      {broken === f.blob && <Hint as="span" tone="warn" className="start-held-note">cannot be read: take it out and add it again</Hint>}
      {/* The words that go along beside its path, as the message box shows them. */}
      {f.note && <Hint as="span" className="start-held-note">{f.note}</Hint>}
    </div>
  );
}

export function HeldThumbs() {
  const files = useStore(held.files), busy = useStore(held.busy);
  // Back from freeing space, or any return to this page: a file held in memory only is tried again.
  useEffect(() => { void held.keep(); }, []);
  if (!files.length && !busy) return null;
  return (
    <>
      <div className="start-files">
        {files.map((f) => <Thumb key={f.id} f={f} />)}
        {busy > 0 && <span className="start-held wait" role="status" aria-label="reading a file"><Loader2 size={16} className="spin" /></span>}
      </div>
      {files.some((f) => !f.kept) && <Hint tone="warn" className="start-note full">
        This phone's storage is full. Start while the desktop is connected and {files.length === 1 ? "this file goes" : "these files go"} along; an app reload loses {files.length === 1 ? "it" : "some"}.{" "}
        <button className="link-btn" onClick={() => { track("overlay:storage"); core().nav.open("storage"); }}>free some space</button>
      </Hint>}
    </>
  );
}
