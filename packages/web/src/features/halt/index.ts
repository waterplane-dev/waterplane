/**
 * The emergency halt's phone half: the latch's state, the banner while it
 * holds, and the two places it is started from. README.md says what this owns
 * and which rules apply.
 */
import { createElement } from "react";
import { OctagonX } from "lucide-react";
import type { FeatureManifest } from "../../sdk";
import { askHalt, onHaltPreview, onHaltState } from "./actions";
import { HaltSheet } from "./HaltSheet";

export { useHalt } from "./store";
export { askHalt, liftHalt } from "./actions";
export { haltBannerWords } from "./logic";

export const manifest: FeatureManifest = {
  id: "halt",
  sheets: [{ id: "halt", persisted: false, render: () => createElement(HaltSheet) }],
  messages: {
    "halt.state": (msg) => onHaltState(msg.halt),
    "halt.preview": (msg) => onHaltPreview(msg.preview),
  },
  // One tap from home and one from any session, each opening the list of what would stop.
  launcherItems: [{ id: "halt", label: "Halt", icon: OctagonX, order: 90, open: () => askHalt() }],
  menuItems: [{ id: "halt", label: "halt all AI", icon: OctagonX, order: 90, open: () => askHalt() }],
};
