import { PanelRight } from "lucide-react";
import { SetChoice } from "../../SettingsKit.tsx";
import { setPref, usePref } from "../prefs.ts";
import { showToast } from "../../toast.ts";
import { track } from "../../usage.ts";
import { SIDE_COL_MIN_PANE_PX, TERM_MIN_PX, type SideColumnMode } from "../layout/sideColumn.ts";

// closed: the keys are this build's own SideColumnMode, read back through sideColumnMode; nothing off the wire.
const DONE: Record<SideColumnMode, string> = {
  off: "header above the terminal and compose box under it — the ☰ line is gone too",
  auto: `header and compose box go beside the terminal when the session area is ${SIDE_COL_MIN_PANE_PX}px or wider`,
  on: "header and compose box beside the terminal on every computer-sized window",
  stacked: "header above the terminal for now — the session's ☰ menu brings the column back",
};

/**
 * The experimental side column (`core/layout/sideColumn.ts`, R-layout-041):
 * off by default, opted into here. Four chips: `stacked` is what the ☰ line
 * stores when it hides the column, and it must be visible here as itself, or
 * the row would claim an answer nobody gave.
 */
export function SideColumnRow() {
  const mode = usePref("sideColumn");
  return (
    <SetChoice
      id="side-column" radio label="header beside the terminal · experimental" icon={PanelRight}
      value={mode}
      options={[
        { value: "off", label: "off" },
        { value: "auto", label: "when there is room" },
        { value: "on", label: "always" },
        { value: "stacked", label: "not now" },
      ]}
      onChange={(v) => {
        const m = v as SideColumnMode;
        setPref("sideColumn", m);
        track(`action:sidecolumn.${m}`);
        showToast(DONE[m]);
      }}
      note="Experimental, off unless you turn it on. On a computer-sized window the session's header and compose box move into a column on the right, so the terminal and the reader get the whole height. Never on a phone."
      more={<p><b>When there is room</b> starts once the session area (the window minus the list) is {SIDE_COL_MIN_PANE_PX}px wide, which leaves the terminal {TERM_MIN_PX}px — about 95 columns, more than the 80 the CLI draws for; with the list at its default width that is a window of about 1500px. <b>Always</b> keeps it on narrower computer windows too, however narrow the terminal gets. Drag the column's left edge to make it wider or narrower (double-click it for the default); <b>when there is room</b> then counts from your width. Once it is on, the session's ☰ menu has a line that shows or hides the column; hiding it there is <b>not now</b>. Follows you to every device.</p>}
    />
  );
}
