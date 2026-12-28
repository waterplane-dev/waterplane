/**
 * What an app with no desktop offers beside connecting one (`FirstScreenDef`, `extensionPoints.ts` `firstScreens`): a button and its
 * line on Welcome, and the screen behind it. `App` is not mounted under either.
 */
import { Button } from "../kit/Button";
import { useBackStep } from "../backStep";
import { SetLine, SetNote } from "../SettingsKit";
import { Sheet } from "../Sheet";
import { ExtBoundary } from "./ExtBoundary";
import type { FirstScreenEntry } from "./featureRun.ts";

export function FirstScreenRows({ entries, onOpen }: { entries: readonly FirstScreenEntry[]; onOpen: (e: FirstScreenEntry) => void }) {
  return (
    <>
      {entries.map((e) => (
        <div key={e.key} className="pair-first">
          <SetLine><Button onClick={() => onOpen(e)}><e.d.icon size={13} /> {e.d.label}</Button></SetLine>
          {e.d.line && <SetNote>{e.d.line}</SetNote>}
        </div>
      ))}
    </>
  );
}

/** Full height, with its own Back; the gesture closes it too (`useBootBack`, held by the screen under it). */
export function FirstScreenView({ entry: { feature, d }, onClose }: { entry: FirstScreenEntry; onClose: () => void }) {
  useBackStep(true, onClose);
  return (
    <Sheet title={d.title} icon={<d.icon size={18} />} onClose={onClose}>
      <div className="sheet-scroll"><ExtBoundary feature={feature} what={d.label}>{d.render(onClose)}</ExtBoundary></div>
    </Sheet>
  );
}
