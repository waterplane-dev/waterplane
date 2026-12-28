import { HardDrive } from "lucide-react";
import { SetStepper } from "../../SettingsKit.tsx";
import { DISK_MARK_DEFAULT_GB, DISK_MARK_STEPS, saveDiskMark, useDiskMark } from "../../localRt.ts";
import { track } from "../../usage.ts";

/** Under how much free space the desktop strip shows the disk (`localRt.ts`), with "off" (0) past the top. Synced. */
export function DiskMarkRow() {
  const mark = useDiskMark();
  const steps: readonly number[] = [...DISK_MARK_STEPS, 0];
  // A value between two steps (another build's ladder) sits at the next one up.
  let i = steps.indexOf(mark);
  if (i < 0) i = steps.findIndex((s) => s > mark);
  if (i < 0) i = steps.length - 2;
  const less = i > 0 ? steps[i - 1] : undefined;
  const more = i < steps.length - 1 ? steps[i + 1] : undefined;
  const set = (gb: number) => { track("action:diskMark"); saveDiskMark(gb); };
  return (
    <SetStepper
      id="disk-mark" label="show free disk space under" icon={HardDrive}
      readout={mark === 0 ? "off" : `${mark} GB`}
      onLess={less !== undefined ? () => set(less) : null}
      onMore={more !== undefined ? () => set(more) : null}
      lessLabel="less" moreLabel={more === 0 ? "off" : "more"}
      note={`The desktop strip shows how much disk space is free once it is under this. ${DISK_MARK_DEFAULT_GB} GB unless you change it.`}
      more={<>
        <p><b>Which disk.</b> The one your home folder, repos and state folder are on. With several, the one with the least room. Other drives never show here; tap the number for all of them.</p>
        <p><b>With the desktop strip set to “while a model is loaded”</b> a disk under this limit brings the strip up too. With the strip off nothing is measured, so nothing shows. The low-disk notification is separate: the desktop sends it at 10 GB unless its own configuration says otherwise.</p>
      </>}
    />
  );
}
