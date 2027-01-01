import { phoneDownloads, shellInstall } from "@waterplane/sdk";
import { Button, useFlash, type OfflineGate } from "@waterplane/kit";
import type { PhoneStop } from "./appList.ts";
import { stopWords } from "./appWords.ts";

/** A thin progress bar. No number known = it moves without claiming one; stopped with no number = no bar. */
export function Bar({ pct, still }: { pct?: number; still?: boolean }) {
  if (still && pct === undefined) return null;
  return (
    <span className="aa-bar" role="progressbar" aria-valuenow={pct === undefined ? undefined : Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <i className={pct === undefined ? "run" : undefined} style={pct === undefined ? undefined : { width: `${pct}%` }} />
    </span>
  );
}

/** Off the link: a tapped update or build waits by itself, a switch that needs the desktop was not turned (the gate's own sentence). */
export function Offline({ gate }: { gate: OfflineGate }) {
  if (gate.online) return null;
  return gate.note ? <>{gate.note}</> : <p className="aa-text">No connection to the desktop. What needs it starts when it is back.</p>;
}

/** The one thing about this PHONE that stops every app, with the button that ends it. */
export function StopCard({ stop }: { stop: PhoneStop }) {
  const [failed, flash] = useFlash(8000);
  const w = stopWords(stop);
  if (!w) return null;
  const go = () => {
    if (stop === "downloads") phoneDownloads.set(true);
    else void shellInstall.openSettings().catch(flash);
  };
  return (
    <div className="aa-ask warn">
      <p>{failed ? "This phone has no screen for that switch. Look for \"Install unknown apps\" in its settings." : w.text}</p>
      {w.button && <div className="aa-btns"><Button className="aa-pill" onClick={go}>{w.button}</Button></div>}
    </div>
  );
}

/** The house's own switch (`SetSwitch`'s markup: the kit lends none), with one line under it. */
export function Toggle({ label, note, on, onChange }: { label: string; note: string; on: boolean; onChange: () => void }) {
  return (
    <div className="set-item aa-sw">
      <button className={`set-sw${on ? " on" : ""}`} role="switch" aria-checked={on} onClick={onChange}>
        <span className="set-lbl">{label}</span>
        <span className="set-state">{on ? "on" : "off"}</span>
      </button>
      <span className="aa-sub">{note}</span>
    </div>
  );
}
