/**
 * Host tools: the desktop's load, the sign-in code paste,
 * how this phone gets alerts, and the ways to reach this host — see README.md.
 */
import { createElement } from "react";
import type { FeatureManifest } from "../../sdk";
import { HostConnectionSettings, HostNotifySettings } from "./HostSettings";
import { bootHostTools, showHostStat } from "./actions";
import { PhoneSetupSheet } from "./PhoneSetupSheet";
import { DesktopSetupChecklist } from "./DesktopSetupSettings";

export {
  pasteLoginCode, refreshShellLink, showHostStat, togglePush, toggleShellLink, useShellLinkPoll,
} from "./actions";
export { useHostPush, useHostPushSilent, useShellLink } from "./store";
export { endpoints, serveCmd, type Endpoint } from "./logic";

export const manifest: FeatureManifest = {
  id: "hostTools",
  commands: [
    { id: "cpu", run: () => { void showHostStat(); } },
  ],
  // The launcher banner's tap: only the setup steps still missing.
  sheets: [{ id: "phonesetup", persisted: false, render: () => createElement(PhoneSetupSheet) }],
  settings: [
    // First in Notifications: the switch for this phone, before the feed and the mutes.
    { group: "notifications", order: -20, render: () => createElement(HostNotifySettings) },
    // The head of Connection, before the password rows.
    { group: "connection", order: -10, render: () => createElement(HostConnectionSettings) },
    // The head of Tools & diagnostics: what this desktop needs, whichever repo is open.
    { group: "tools", order: -30, render: () => createElement(DesktopSetupChecklist) },
  ],
  boot: bootHostTools,
};
